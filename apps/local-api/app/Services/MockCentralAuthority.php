<?php

namespace App\Services;

use Illuminate\Support\Str;
use PDO;

/** Separate demonstration authority database, never the kiosk's account ledger. */
class MockCentralAuthority
{
    private PDO $db;

    public function __construct()
    {
        if (! app()->environment(['local', 'testing'])) {
            throw new CentralFailure('mock_disabled', false, 403);
        }
        $path = config('central.mock_database');
        $local = config('database.connections.sqlite.database');
        if (! $path || $path === ':memory:' || (realpath($path) && realpath($path) === realpath($local))) {
            throw new CentralFailure('separate_authority_database_required', false);
        }
        $this->db = new PDO('sqlite:'.$path, options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        $this->db->exec('PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
            CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL, enabled INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS receipts(transaction_id TEXT PRIMARY KEY, device_id TEXT NOT NULL, fingerprint TEXT NOT NULL, response TEXT NOT NULL, operation_id TEXT UNIQUE NOT NULL, event_id TEXT UNIQUE NOT NULL);');
    }

    public function register(string $id, string $token): void
    {
        if (! Str::isUuid($id) || strlen($token) < 32) {
            throw new CentralFailure('invalid_registration', false, 422);
        }
        $this->db->prepare('INSERT INTO devices VALUES(?,?,1)')->execute([$id, hash('sha256', $token)]);
    }

    public function request(string $path, string $device, string $token, ?array $body = null, ?string $key = null): array
    {
        $q = $this->db->prepare('SELECT token_hash FROM devices WHERE id=? AND enabled=1');
        $q->execute([$device]);
        $hash = $q->fetchColumn();
        if (! $hash || ! hash_equals($hash, hash('sha256', $token))) {
            throw new CentralFailure('device_unauthorized', false, 401);
        }
        $mode = config('central.mock_mode');
        if ($mode === 'offline') {
            throw new CentralFailure('central_offline', true);
        }
        if ($mode === 'error') {
            throw new CentralFailure('central_unavailable', true);
        }
        $base = ['schemaVersion' => 'central-proposal-1', 'source' => 'mock-central', 'deviceId' => $device];
        if ($path === '/readiness') {
            return [...$base, 'ready' => true];
        }
        if ($path === '/identity/verify') {
            if ($body !== ['qr' => 'DEMO-001']) {
                throw new CentralFailure('invalid_identity', false, 422);
            }
            $points = 120;
            foreach ($this->db->query('SELECT response FROM receipts')->fetchAll(PDO::FETCH_COLUMN) as $json) {
                $receipt = json_decode($json, true);
                if ($receipt['residentRef'] === 'mock:DEMO-001' && $receipt['accepted']) {
                    $points += $receipt['confirmedPoints'];
                }
            }

            return [...$base, 'residentRef' => 'mock:DEMO-001', 'firstName' => 'Demo', 'confirmedPoints' => $points];
        }
        if ($path !== '/transactions') {
            throw new CentralFailure('not_found', false, 404);
        }
        $fields = ['schemaVersion', 'source', 'transactionId', 'deviceId', 'sessionId', 'operationId', 'residentRef', 'eventId', 'weightGrams', 'eligibility', 'physicalConfirmed', 'occurredAt'];
        if (! $body || array_diff($fields, array_keys($body)) || array_diff(array_keys($body), $fields)
            || $body['schemaVersion'] !== 'central-proposal-1' || $body['source'] !== 'mock-kiosk' || $body['deviceId'] !== $device
            || $key !== $body['transactionId'] || $body['residentRef'] !== 'mock:DEMO-001' || $body['eligibility'] !== 'accepted' || $body['physicalConfirmed'] !== true
            || ! (is_int($body['weightGrams']) || is_float($body['weightGrams'])) || ! is_finite((float) $body['weightGrams']) || $body['weightGrams'] < 0 || $body['weightGrams'] > 1000000
            || ! is_int($body['occurredAt']) || $body['occurredAt'] < 0 || $body['occurredAt'] > (int) (microtime(true) * 1000) + 2000) {
            throw new CentralFailure('invalid_submission', false, 422);
        }
        foreach (['transactionId', 'sessionId', 'operationId', 'eventId'] as $field) {
            if (! Str::isUuid($body[$field])) {
                throw new CentralFailure('invalid_submission', false, 422);
            }
        }
        // JSON numbers 20 and 20.0 carry the same grams value across runtimes/restarts.
        $body['weightGrams'] = (float) $body['weightGrams'];
        ksort($body);
        $fingerprint = hash('sha256', json_encode($body, JSON_PRESERVE_ZERO_FRACTION));
        $this->db->exec('BEGIN IMMEDIATE');
        try {
            $q = $this->db->prepare('SELECT * FROM receipts WHERE transaction_id=?');
            $q->execute([$key]);
            $old = $q->fetch(PDO::FETCH_ASSOC);
            if ($old) {
                if ($old['device_id'] !== $device || ! hash_equals($old['fingerprint'], $fingerprint)) {
                    throw new CentralFailure('idempotency_conflict', false, 409);
                }
                $result = json_decode($old['response'], true, flags: JSON_THROW_ON_ERROR);
            } else {
                $q = $this->db->prepare('SELECT 1 FROM receipts WHERE operation_id=? OR event_id=?');
                $q->execute([$body['operationId'], $body['eventId']]);
                if ($q->fetchColumn()) {
                    throw new CentralFailure('deposit_conflict', false, 409);
                }
                $rate = filter_var(config('central.demo_points'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 0, 'max_range' => 1000000]]);
                if ($rate === false) {
                    throw new CentralFailure('authority_rate_unconfigured', false, 503);
                }
                if ($mode === 'pending') {
                    throw new CentralFailure('central_pending', true, 202);
                }
                if (! in_array($mode, ['confirm', 'reject', 'lost_ack'])) {
                    throw new CentralFailure('invalid_mock_mode', false);
                }
                $result = [...$base, 'transactionId' => $key, 'residentRef' => $body['residentRef'], 'receiptId' => 'mock-'.hash('sha256', $device.':'.$key), 'accepted' => $mode !== 'reject', 'confirmedPoints' => $mode === 'reject' ? 0 : $rate];
                $this->db->prepare('INSERT INTO receipts VALUES(?,?,?,?,?,?)')->execute([$key, $device, $fingerprint, json_encode($result), $body['operationId'], $body['eventId']]);
            }
            $this->db->exec('COMMIT');
        } catch (\Throwable $e) {
            $this->db->exec('ROLLBACK');
            throw $e;
        }
        if ($mode === 'lost_ack') {
            throw new CentralFailure('central_offline', true);
        }

        return $result;
    }
}
