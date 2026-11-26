<?php

namespace App\Services;

use App\Exceptions\MobileAlreadyRegistered;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

/** Server-only client. Phase 7 accepts explicitly labelled mock authority responses only. */
class CentralClient
{
    public function request(string $device, string $path, ?array $body = null, ?string $key = null): array
    {
        $registration = (bool) preg_match('~^/registration/otp/(request|verify)$~', $path);
        if ((! config('central.enabled') && ! ($registration && config('central.registration_enabled'))) || ! app()->environment(['local', 'testing'])) {
            throw new CentralFailure('central_disabled', false);
        }
        if ($device !== config('central.device_id')) {
            throw new CentralFailure('device_unauthorized', false, 403);
        }
        $file = config('central.token_file');
        $token = is_file($file) ? trim(file_get_contents($file)) : '';
        if (strlen($token) < 32) {
            throw new CentralFailure('credential_missing', false, 401);
        }
        if (config('central.driver') === 'resident-mock') {
            try {
                $authority = app(ResidentAuthority::class);
                $authority->authorizeDevice($device, $token);
                if (preg_match('~^/registration/otp/(request|verify)$~', $path, $registration)) {
                    return app(KioskRegistration::class)->handle($device, $registration[1], $body ?? []);
                }
                if (preg_match('~^/sessions/([a-f0-9-]{36})/link$~', $path, $m)) {
                    return $authority->sessionLink($device, $m[1]);
                }
                if ($path === '/readiness') {
                    $authority->linkOrigin();

                    return ['schemaVersion' => 'central-proposal-1', 'source' => 'mock-central', 'deviceId' => $device, 'ready' => true];
                }
                if ($path === '/transactions') {
                    return $authority->submit($device, $body, $key);
                }
                if ($path === '/links' && ($body === [] || array_keys($body ?? []) === ['sessionId'])) {
                    return $authority->createLink($device, $key, $body['sessionId'] ?? null);
                }
                if (preg_match('~^/links/([a-f0-9-]{36})(/activate|/cancel)?$~', $path, $m)) {
                    if (($m[2] ?? '') === '/cancel') {
                        $authority->cancelLink($device, $m[1]);

                        return ['cancelled' => true];
                    }

                    return $authority->link($device, $m[1], ($m[2] ?? '') === '/activate');
                }
                throw new CentralFailure('unsupported_resident_operation', false, 404);
            } catch (MobileAlreadyRegistered $e) {
                throw new CentralFailure('mobile_already_registered', false, 409);
            } catch (ValidationException $e) {
                throw new CentralFailure('invalid_registration', false, 422);
            } catch (HttpExceptionInterface $e) {
                throw new CentralFailure('resident_authority_rejected', false, $e->getStatusCode(), isset($e->getHeaders()['Retry-After']) ? (int) $e->getHeaders()['Retry-After'] : null);
            }
        }
        if (config('central.driver') === 'mock') {
            return app(MockCentralAuthority::class)->request($path, $device, $token, $body, $key);
        }
        $url = config('central.url');
        $devicePath = (bool) preg_match('~\A(?:/readiness|/links|/links/[a-f0-9-]{36}(?:/activate|/cancel)?|/sessions/[a-f0-9-]{36}/link|/transactions)\z~', $path);
        $localRegistration = config('central.driver') === 'resident-loopback' && app()->environment(['local', 'testing']) && ($registration || (config('central.resident_loopback_enabled') && $devicePath)) && preg_match('~\Ahttp://127\.0\.0\.1:[0-9]{4,5}/device-api\z~', $url);
        $secureRemote = in_array(config('central.driver'), ['https-mock', 'resident-https-mock'], true) && filter_var($url, FILTER_VALIDATE_URL) && parse_url($url, PHP_URL_SCHEME) === 'https' && ! parse_url($url, PHP_URL_USER) && ! parse_url($url, PHP_URL_QUERY) && ! parse_url($url, PHP_URL_FRAGMENT);
        if (! $localRegistration && ! $secureRemote) {
            throw new CentralFailure('invalid_central_configuration', false);
        }
        try {
            $client = Http::withToken($token)->withHeaders(['X-Device-Id' => $device, 'Idempotency-Key' => $key ?? ''])->acceptJson()->connectTimeout(2)->timeout(str_starts_with($path, '/registration/otp/') ? 15 : 5)->withoutRedirecting();
            $response = $body === null ? $client->get(rtrim($url, '/').$path) : $client->post(rtrim($url, '/').$path, $body);
        } catch (ConnectionException) {
            throw new CentralFailure('central_offline', true);
        }
        if ($response->status() === 202) {
            throw new CentralFailure('central_pending', true, 202);
        }
        if (! $response->successful()) {
            if ($registration && $response->status() === 429) {
                $wait = filter_var($response->header('Retry-After'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 86400]]);
                throw new CentralFailure('rate_limited', true, 429, $wait === false ? null : $wait);
            }
            if ($registration && $response->status() === 409 && $response->json('error.code') === 'mobile_already_registered') {
                throw new CentralFailure('mobile_already_registered', false, 409);
            }
            throw new CentralFailure(match ($response->status()) {
                401,403 => 'device_unauthorized',409 => 'idempotency_conflict',422 => 'invalid_submission',429 => 'rate_limited',default => 'central_unavailable'
            }, in_array($response->status(), [408, 429]) || $response->status() >= 500, $response->status());
        }
        $data = $response->json();
        if (! is_array($data)) {
            throw new CentralFailure('invalid_receipt', false, 502);
        }

        return $data;
    }

    public function ready(string $device): void
    {
        $r = $this->request($device, '/readiness');
        if (($r['schemaVersion'] ?? null) !== 'central-proposal-1' || ($r['source'] ?? null) !== 'mock-central' || ($r['deviceId'] ?? null) !== $device || ($r['ready'] ?? null) !== true) {
            throw new CentralFailure('invalid_receipt', false, 502);
        }
    }

    public function identify(string $device, string $qr): array
    {
        $r = $this->request($device, '/identity/verify', ['qr' => $qr]);
        if (($r['schemaVersion'] ?? null) !== 'central-proposal-1' || ($r['source'] ?? null) !== 'mock-central' || ($r['deviceId'] ?? null) !== $device || ($r['residentRef'] ?? null) !== 'mock:DEMO-001' || ($r['firstName'] ?? null) !== 'Demo' || ! is_int($r['confirmedPoints'] ?? null) || $r['confirmedPoints'] < 0) {
            throw new CentralFailure('invalid_identity_response', false, 502);
        }

        return $r;
    }

    public function submit(string $device, array $submission): CentralReceipt
    {
        return CentralReceipt::parse($this->request($device, '/transactions', $submission, $submission['transactionId']), $submission);
    }
}
