<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use PDO;

/** CLI-only GET diagnostics. Never returns provider bodies, message text or credentials. */
class TextBeeDiagnostics
{
    private const BASE = 'https://api.textbee.dev/api/v1/gateway';

    private function id(mixed $value): ?string
    {
        return is_string($value) && preg_match('/^[a-f0-9]{24}$/iD', $value) ? $value : null;
    }

    private function timestamp(mixed $value): ?string
    {
        return is_string($value) && preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/D', $value) ? $value : null;
    }

    private function masked(mixed $phone): string
    {
        return is_string($phone) && preg_match('/^\+?[0-9]{10,15}$/D', $phone) ? '***'.substr($phone, -4) : 'unknown';
    }

    private function allowed(mixed $phone): bool
    {
        return is_string($phone) && in_array($phone, array_map('trim', explode(',', config('resident.textbee_recipients', ''))), true);
    }

    private function error(mixed $code): array
    {
        $known = [
            '1' => ['GENERIC_FAILURE', 'Check the selected SIM, credit, signal and carrier restrictions.'],
            '2' => ['RADIO_OFF', 'Check airplane mode and mobile radio service.'],
            '3' => ['NULL_PDU', 'Android could not construct the SMS.'],
            '4' => ['NO_SERVICE', 'Check cellular coverage and SIM registration.'],
            '5' => ['LIMIT_EXCEEDED', 'Android reported an SMS sending limit; do not retry automatically.'],
            '111' => ['RIL_MODEM_ERR', 'Android reported a modem error. Check the outgoing SIM and cellular service; this is not an API authentication failure.'],
            'PERMISSION_DENIED' => ['PERMISSION_DENIED', 'Allow SMS permission for TextBee on the phone.'],
            'SENDING_EXCEPTION' => ['SENDING_EXCEPTION', 'Inspect TextBee and Android SMS settings on the phone.'],
            'DISPATCH_FAILED' => ['DISPATCH_FAILED', 'The provider could not dispatch the request to the phone.'],
        ];
        if (is_string($code) && isset($known[$code])) {
            return ['code' => $code, 'name' => $known[$code][0], 'guidance' => $known[$code][1]];
        }

        // Numeric Android codes are bounded; never print arbitrary provider explanations.
        return ['code' => is_string($code) && preg_match('/^[0-9]{1,3}$/D', $code) ? $code : ($code === null ? null : 'unrecognized'), 'name' => null, 'guidance' => $code === null ? null : 'Consult the provider dashboard privately for this failure.'];
    }

    private function get(string $path): array
    {
        try {
            $r = Http::withHeaders(['x-api-key' => config('resident.textbee_key')])->acceptJson()
                ->connectTimeout(2)->timeout(5)->withoutRedirecting()->get(self::BASE.$path);
        } catch (\Throwable) {
            return ['ok' => false, 'reason' => 'connection_unavailable'];
        }
        if ($r->status() !== 200 || ! is_array($r->json('data'))) {
            return ['ok' => false, 'httpStatus' => $r->status(), 'reason' => match ($r->status()) {
                401 => 'invalid_credentials', 403 => 'permission_denied', 404 => 'not_found',
                429 => 'provider_rate_limited', 200 => 'invalid_response', default => 'provider_unavailable',
            }];
        }

        return ['ok' => true, 'data' => $r->json('data')];
    }

    private function message(array $m, ?string $expected): array
    {
        $raw = $m['status'] ?? null;
        $status = match ($raw) {
            'pending' => 'queued', 'dispatched', 'sent', 'delivered', 'failed' => $raw, default => 'unknown',
        };
        $times = [];
        foreach (['requestedAt', 'dispatchedAt', 'pushReceivedAt', 'sendAttemptedAt', 'sentAt', 'deliveredAt', 'failedAt'] as $key) {
            $times[$key] = $this->timestamp($m[$key] ?? null);
        }
        $issues = [];
        foreach (array_slice(is_array($m['issueHistory'] ?? null) ? $m['issueHistory'] : [], -15) as $issue) {
            if (is_array($issue)) {
                $issues[] = ['error' => $this->error($issue['code'] ?? null), 'at' => $this->timestamp($issue['at'] ?? null), 'source' => in_array($issue['source'] ?? null, ['device', 'push', 'server'], true) ? $issue['source'] : 'unknown', 'deliveryReportOnly' => ($issue['deliveryReport'] ?? null) === true];
            }
        }
        $sim = is_array($m['simUsed'] ?? null) ? $m['simUsed'] : [];
        $deviceValue = $m['device'] ?? null;
        $deviceId = $this->id(is_array($deviceValue) ? ($deviceValue['_id'] ?? null) : $deviceValue);

        return [
            'messageId' => $this->id($m['_id'] ?? null), 'status' => $status,
            'recipientMasked' => $this->masked($m['recipient'] ?? null),
            'matchesOriginalRecipient' => $expected !== null && ($m['recipient'] ?? null) === $expected,
            'currentlyAllowlisted' => $this->allowed($m['recipient'] ?? null),
            'deviceMatchesConfigured' => $deviceId === null ? null : $deviceId === config('resident.textbee_device'),
            'phoneReceiptEvidence' => $times['pushReceivedAt'] !== null || $times['sendAttemptedAt'] !== null || $times['sentAt'] !== null || $times['deliveredAt'] !== null,
            'timestamps' => $times, 'error' => $this->error($m['errorCode'] ?? null), 'issues' => $issues,
            'simUsed' => ['subscriptionId' => $this->integer($sim['subscriptionId'] ?? null), 'slotIndex' => $this->integer($sim['slotIndex'] ?? null)],
        ];
    }

    private function integer(mixed $value): ?int
    {
        return is_int($value) && $value >= 0 && $value <= 100000 ? $value : null;
    }

    private function device(array $d): array
    {
        $power = [];
        foreach (['isIgnoringBatteryOptimizations', 'isDeviceIdleMode', 'isPowerSaveMode'] as $key) {
            $v = $d['powerInfo'][$key] ?? null;
            $power[$key] = is_bool($v) ? $v : null;
        }
        $sims = [];
        foreach (array_slice(is_array($d['simInfo']['sims'] ?? null) ? $d['simInfo']['sims'] : [], 0, 5) as $sim) {
            if (is_array($sim)) {
                $sims[] = ['subscriptionId' => $this->integer($sim['subscriptionId'] ?? null), 'slotIndex' => $this->integer($sim['simSlotIndex'] ?? null), 'serviceState' => in_array($sim['serviceState'] ?? null, ['IN_SERVICE', 'OUT_OF_SERVICE', 'EMERGENCY_ONLY', 'POWER_OFF'], true) ? $sim['serviceState'] : 'unknown', 'signalLevel' => $this->integer($sim['signalLevel'] ?? null)];
            }
        }
        $heartbeat = $this->timestamp($d['lastHeartbeat'] ?? null);

        return ['ok' => true, 'enabled' => ($d['enabled'] ?? null) === true, 'heartbeatEnabled' => ($d['heartbeatEnabled'] ?? null) === true, 'lastHeartbeat' => $heartbeat, 'heartbeatAgeSeconds' => $heartbeat ? time() - strtotime($heartbeat) : null, 'networkType' => in_array($d['networkInfo']['networkType'] ?? null, ['wifi', 'cellular', 'none'], true) ? $d['networkInfo']['networkType'] : 'unknown', 'power' => $power, 'powerReportedAt' => $this->timestamp($d['powerInfo']['lastUpdated'] ?? null), 'sims' => $sims, 'simsReportedAt' => $this->timestamp($d['simInfo']['lastUpdated'] ?? null), 'smsPermission' => 'not_exposed_by_device_API'];
    }

    /** Reads a known local attempt only. Never scans unrelated account SMS history. */
    public function inspect(PDO $db, ?string $reference = null, bool $connect = false): array
    {
        abort_unless(app()->runningInConsole() && app()->environment('local'), 403);
        abort_unless($reference === null || Str::isUuid($reference), 422, 'Use an existing attempt UUID.');
        $q = $db->prepare('SELECT a.reference,a.created_at,a.outcome,a.http_status,a.batch_id,c.phone,c.expires_at,c.state FROM textbee_attempts a LEFT JOIN otp_challenges c ON c.id=a.reference'.($reference ? ' WHERE a.reference=?' : '').' ORDER BY a.created_at DESC,a.reference DESC LIMIT 1');
        $q->execute($reference ? [$reference] : []);
        $a = $q->fetch(PDO::FETCH_ASSOC);
        abort_unless($a, 404, 'No recorded TextBee attempt.');
        $budgets = [];
        foreach (['hourly' => 3600, 'daily' => 86400] as $name => $seconds) {
            $q = $db->prepare('SELECT COUNT(*) FROM textbee_attempts WHERE created_at>?');
            $q->execute([time() - $seconds]);
            $limit = max(0, (int) config('resident.textbee_'.$name.'_budget'));
            $used = (int) $q->fetchColumn();
            $budgets[$name] = ['limit' => $limit, 'used' => $used, 'remaining' => max(0, $limit - $used)];
        }
        $result = ['reference' => $a['reference'], 'requestedAt' => gmdate(DATE_ATOM, $a['created_at']), 'submissionOutcome' => in_array($a['outcome'], ['queued', 'dispatched', 'reserved', 'submission_unknown', 'invalid_response'], true) ? $a['outcome'] : 'not_accepted', 'httpStatus' => $this->integer($a['http_status']), 'batchId' => $this->id($a['batch_id']), 'recipientMasked' => $this->masked($a['phone']), 'currentlyAllowlisted' => $this->allowed($a['phone']), 'challengeState' => in_array($a['state'], ['issuing', 'sent', 'replaced', 'failed', 'locked', 'used', 'unavailable'], true) ? $a['state'] : null, 'otpExpired' => $a['expires_at'] !== null ? (int) $a['expires_at'] <= time() : null, 'budgets' => $budgets, 'providerStatus' => 'not_queried'];
        if (! $connect) {
            return $result;
        }
        $ready = app(TextBeeSms::class)->readiness();
        abort_unless($ready['apiKeyConfigured'] && $ready['deviceConfigured'], 503, 'TextBee read-only configuration is incomplete.');
        $device = config('resident.textbee_device');
        if ($result['batchId'] === null) {
            $result['provider'] = ['ok' => false, 'reason' => 'missing_batch_id', 'status' => 'unknown'];
        } else {
            $batch = $this->get('/devices/'.$device.'/sms-batch/'.$result['batchId']);
            if ($batch['ok']) {
                $data = $batch['data'];
                if (($data['batch']['_id'] ?? null) !== $result['batchId'] || ! is_array($data['messages'] ?? null)) {
                    $result['provider'] = ['ok' => false, 'reason' => 'invalid_response', 'status' => 'unknown'];
                } else {
                    $messages = [];
                    foreach (array_slice($data['messages'], 0, 25) as $m) {
                        if (is_array($m)) {
                            $messages[] = $this->message($m, $a['phone']);
                        }
                    }
                    $raw = $data['batch']['status'] ?? null;
                    $result['provider'] = ['ok' => true, 'batchStatus' => in_array($raw, ['pending', 'processing', 'completed', 'partial_success', 'failed', 'unknown', 'sent', 'delivered'], true) ? $raw : 'unknown', 'messages' => $messages, 'truncated' => count($data['messages']) > 25];
                }
            } else {
                $result['provider'] = $batch;
            }
        }
        $result['providerStatus'] = $result['provider']['ok'] ? 'queried' : 'unknown';
        $health = $this->get('/devices/'.$device);
        $result['device'] = $health['ok'] ? (($health['data']['_id'] ?? null) === $device ? $this->device($health['data']) : ['ok' => false, 'reason' => 'device_mismatch']) : $health;

        return $result;
    }
}
