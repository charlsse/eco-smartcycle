<?php

namespace App\Services;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use PDO;

/** Fixed official API, explicit device, no redirects/retries, no delivery claims. */
class TextBeeSms
{
    private const BASE = 'https://api.textbee.dev/api/v1/gateway';

    private function objectId(mixed $value): bool
    {
        return is_string($value) && preg_match('/^[a-f0-9]{24}$/iD', $value) === 1;
    }

    private function recipients(): array
    {
        $raw = config('resident.textbee_recipients', '');
        $list = is_string($raw) ? array_map('trim', explode(',', $raw)) : [];
        if (count($list) < 1 || count($list) > 5) {
            return [];
        }
        foreach ($list as $phone) {
            if (! preg_match('/^\+639[0-9]{9}$/D', $phone)) {
                return [];
            }
        }

        return array_values(array_unique($list));
    }

    private function budget(string $name, int $max): int
    {
        $value = config('resident.textbee_'.$name.'_budget');
        $valid = filter_var($value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => $max]]);

        return $valid === false ? 0 : $valid;
    }

    public function readiness(): array
    {
        $key = config('resident.textbee_key', '');

        return [
            'supportedEnvironment' => app()->environment(['local', 'production', 'testing']),
            'realSmsEnabled' => config('resident.sms_real_enabled') === true,
            'apiKeyConfigured' => is_string($key) && strlen($key) > 0 && strlen($key) <= 512 && ! preg_match('/[\x00-\x20\x7f]/', $key),
            'deviceConfigured' => $this->objectId(config('resident.textbee_device')),
            'allowlistConfigured' => count($this->recipients()) > 0,
            'hourlyBudgetConfigured' => $this->budget('hourly', 20) > 0,
            'dailyBudgetConfigured' => $this->budget('daily', 100) > 0,
        ];
    }

    private function client(): PendingRequest
    {
        return Http::withHeaders(['x-api-key' => config('resident.textbee_key')])
            ->acceptJson()->asJson()->connectTimeout(2)->timeout(5)->withoutRedirecting();
    }

    /** GET only. Used by diagnostics, CLI test sends and supervised login preflight. */
    public function connectivity(): array
    {
        $ready = $this->readiness();
        abort_unless($ready['supportedEnvironment'] && $ready['apiKeyConfigured'] && $ready['deviceConfigured'], 503, 'TextBee connection configuration is incomplete.');
        try {
            // A read-only health check can tolerate a slow connection without retrying a send.
            $r = $this->client()->connectTimeout(5)->timeout(10)->get(self::BASE.'/devices/'.config('resident.textbee_device'));
        } catch (ConnectionException $e) {
            return ['ready' => false, 'reason' => $this->connectionFailure($e)];
        }
        if ($r->status() !== 200) {
            return ['ready' => false, 'reason' => $this->failure($r->status()), 'httpStatus' => $r->status()];
        }
        $device = $r->json('data');
        if (! is_array($device) || ($device['_id'] ?? null) !== config('resident.textbee_device')) {
            return ['ready' => false, 'reason' => 'invalid_response'];
        }
        $heartbeat = $device['lastHeartbeat'] ?? null;
        $seen = is_string($heartbeat) && strlen($heartbeat) <= 64 ? strtotime($heartbeat) : false;
        $age = $seen === false ? null : time() - $seen;
        $interval = $device['heartbeatIntervalMinutes'] ?? null;
        $intervalSeconds = is_numeric($interval) && is_finite((float) $interval) && $interval > 0 && $interval <= 1440
            ? (int) ceil((float) $interval * 60)
            : null;
        $heartbeatWindow = $intervalSeconds === null ? 300 : max(300, $intervalSeconds + 300);
        $fresh = $age !== null && $age >= -60 && $age <= $heartbeatWindow;
        $enabled = ($device['enabled'] ?? null) === true;
        $networkType = $device['networkInfo']['networkType'] ?? null;
        $network = in_array($networkType, ['wifi', 'cellular'], true);
        $heartbeatEnabled = ($device['heartbeatEnabled'] ?? null) === true;
        $online = $enabled && $fresh && $heartbeatEnabled && $network && $intervalSeconds !== null;
        $reason = match (true) {
            ! $enabled, $networkType === 'none' => 'device_offline',
            $seen === false => 'heartbeat_unavailable',
            ! $heartbeatEnabled => 'heartbeat_disabled',
            $intervalSeconds === null => 'heartbeat_interval_unavailable',
            ! $fresh => 'heartbeat_outdated',
            ! $network => 'network_unavailable',
            default => 'authenticated_device_connected',
        };

        return [
            'ready' => $online,
            'reason' => $reason,
            'enabled' => $enabled,
            'recentHeartbeat' => $fresh,
            'heartbeatAgeSeconds' => $age,
            'heartbeatWindowSeconds' => $heartbeatWindow,
            'networkType' => is_string($networkType) ? $networkType : 'unknown',
            'networkReported' => $network,
        ];
    }

    private function failure(int $status): string
    {
        return match ($status) {
            401 => 'invalid_credentials',
            403 => 'permission_denied',
            404 => 'device_not_found',
            429 => 'provider_rate_limited',
            400, 422 => 'provider_rejected',
            default => 'provider_unavailable',
        };
    }

    private function connectionFailure(ConnectionException $exception): string
    {
        $message = $exception->getPrevious()?->getMessage() ?? $exception->getMessage();

        return match (true) {
            preg_match('/certificate|ssl|tls/i', $message) === 1 => 'tls_failure',
            preg_match('/could not resolve host|name or service not known|getaddrinfo/i', $message) === 1 => 'dns_resolution_failure',
            preg_match('/timed out|timeout/i', $message) === 1 => 'connection_timeout',
            preg_match('/connection refused/i', $message) === 1 => 'connection_refused',
            default => 'network_failure',
        };
    }

    /** Reserve before network I/O. Failures and uncertain outcomes still consume budget. */
    private function reserve(PDO $db, string $reference): void
    {
        $db->exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE');
        try {
            $now = time();
            foreach ([[3600, $this->budget('hourly', 20)], [86400, $this->budget('daily', 100)]] as [$window, $limit]) {
                $q = $db->prepare('SELECT COUNT(*) FROM textbee_attempts WHERE created_at>?');
                $q->execute([$now - $window]);
                abort_if((int) $q->fetchColumn() >= $limit, 429, 'TextBee sending budget exhausted.');
            }
            $q = $db->prepare('SELECT COUNT(*) FROM textbee_attempts WHERE reference=?');
            $q->execute([$reference]);
            abort_if((int) $q->fetchColumn() !== 0, 409, 'TextBee attempt already reserved. Do not resend it.');
            $db->prepare("INSERT INTO textbee_attempts(reference,created_at,outcome) VALUES(?,?,'reserved')")->execute([$reference, $now]);
            $db->exec('COMMIT');
        } catch (\Throwable $e) {
            $db->exec('ROLLBACK');
            throw $e;
        }
    }

    private function record(PDO $db, string $reference, string $outcome, ?int $status = null, ?string $batch = null): void
    {
        $db->prepare('UPDATE textbee_attempts SET outcome=?,http_status=?,batch_id=? WHERE reference=?')->execute([$outcome, $status, $batch, $reference]);
        Log::info('SMS submission result', ['provider' => 'textbee', 'reference' => $reference, 'outcome' => $outcome, 'httpStatus' => $status, 'batchId' => $batch]);
    }

    private function submit(PDO $db, string $reference, string $phone, string $message): ?string
    {
        abort_unless(! in_array(false, $this->readiness(), true), 503, 'TextBee sending is disabled or incomplete.');
        abort_unless(Str::isUuid($reference) && in_array($phone, $this->recipients(), true), 503, 'TextBee recipient or reference is not permitted.');
        $this->reserve($db, $reference);
        // Reserve once, then require a fresh authenticated device check before submission.
        $connection = $this->connectivity();
        if (! $connection['ready']) {
            $this->record($db, $reference, $connection['reason'], $connection['httpStatus'] ?? null);
            abort(503, 'TextBee device is not ready. No automatic retry was made.');
        }
        try {
            $r = $this->client()->post(self::BASE.'/send-sms', ['recipients' => [$phone], 'message' => $message, 'deviceId' => config('resident.textbee_device')]);
        } catch (\Throwable) {
            $this->record($db, $reference, 'submission_unknown');
            abort(503, 'TextBee submission outcome is unknown. Do not retry automatically.');
        }
        $data = $r->json('data');
        $batch = is_array($data) ? ($data['smsBatchId'] ?? null) : null;
        $hasBatch = $this->objectId($batch);
        $queued = $r->status() === 200 && is_array($data) && ($data['success'] ?? null) === true
            && ($data['recipientCount'] ?? null) === 1 && $hasBatch;
        $dispatched = $r->status() === 200 && is_array($data) && ! array_key_exists('success', $data)
            && ($data['successCount'] ?? null) === 1 && ($data['failureCount'] ?? null) === 0;
        $accepted = $queued || $dispatched;
        $outcome = $queued ? 'queued' : ($dispatched ? 'dispatched' : ($r->status() === 200 ? 'invalid_response' : $this->failure($r->status())));
        $this->record($db, $reference, $outcome, $r->status(), $hasBatch ? $batch : null);
        abort_unless($accepted, 503, 'TextBee did not confirm acceptance.');

        return $hasBatch ? $batch : null;
    }

    public function send(PDO $db, string $challenge, string $phone, string $code): void
    {
        abort_unless(preg_match('/^[0-9]{6}$/D', $code), 503);
        $this->submit($db, $challenge, $phone, 'Your ECO SmartCycle code is '.$code);
    }

    /** Fixed non-authentication message; same allowlist, device and persistent budget. */
    public function testSend(PDO $db, string $phone): ?string
    {
        abort_unless(app()->runningInConsole(), 403);

        return $this->submit($db, (string) Str::uuid(), $phone, 'ECO SmartCycle TextBee connectivity test this is not a login code');
    }
}
