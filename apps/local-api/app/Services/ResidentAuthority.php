<?php

namespace App\Services;

use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use PDO;

/** Separate resident ledger with opt-in restricted hosting and authenticated device submissions. */
class ResidentAuthority
{
    private PDO $db;

    public static function environmentAllowed(): bool
    {
        return app()->environment(['local', 'testing'])
            || (app()->environment('production') && config('resident.capstone_hosting') && ! config('app.debug'));
    }

    public function __construct()
    {
        abort_unless(self::environmentAllowed() && config('resident.enabled'), 403, 'Resident account services are disabled.');
        $path = config('resident.database');
        abort_unless($path && is_file($path) && realpath($path) !== realpath(config('database.connections.sqlite.database', '')), 503, 'Separate resident database is required.');
        $this->db = new PDO('sqlite:'.$path, options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
        $this->db->exec('PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;');
    }

    private function row(string $sql, array $args = []): ?array
    {
        $q = $this->db->prepare($sql);
        $q->execute($args);

        return $q->fetch() ?: null;
    }

    private function write(string $sql, array $args): void
    {
        $this->db->prepare($sql)->execute($args);
    }

    private function atomic(callable $fn): mixed
    {
        $this->db->exec('BEGIN IMMEDIATE');
        try {
            $result = $fn();
            $this->db->exec('COMMIT');

            return $result;
        } catch (\Throwable $e) {
            $this->db->exec('ROLLBACK');
            throw $e;
        }
    }

    private function audit(string $actor, string $action, string $subject): void
    {
        $this->write('INSERT INTO audit(actor,action,subject,created_at) VALUES(?,?,?,?)', [$actor, $action, $subject, gmdate('c')]);
    }

    public function register(string $name, string $email, string $password): array
    {
        $id = (string) Str::uuid();
        $hash = Hash::make($password);

        return $this->atomic(function () use ($id, $name, $email, $hash) {
            abort_if($this->row('SELECT id FROM residents WHERE email=? OR mobile=?', [$email, $email]), 422, 'Registration could not be completed. Try signing in or contact the program office.');
            $this->write('INSERT INTO residents(id,name,email,password,status,created_at) VALUES(?,?,?,?,?,?)', [$id, $name, $email, $hash, 'pending', gmdate('c')]);
            $this->audit($id, 'registered_pending', $id);

            return $this->resident($id);
        });
    }

    public function login(string $email, string $password): array
    {
        $resident = $this->row('SELECT * FROM residents WHERE email=?', [$email]);
        // Constant-cost password check even for unknown accounts.
        $hash = $resident['password'] ?? '$2y$12$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2uheWG/igi.';
        abort_unless(Hash::check($password, $hash) && $resident, 422, 'The email or password is incorrect.');
        abort_if($resident['status'] === 'suspended', 403, 'This account is unavailable. Contact the program office.');

        return $this->resident($resident['id']);
    }

    public function resident(string $id): array
    {
        return $this->row('SELECT id,name,email,mobile,mobile_verified_at,status,created_at FROM residents WHERE id=?', [$id]) ?? abort(401, 'Please sign in.');
    }

    public function profile(string $id, string $name): array
    {
        $this->write('UPDATE residents SET name=? WHERE id=?', [$name, $id]);
        $this->audit($id, 'profile_name_updated', $id);

        return $this->resident($id);
    }

    public function approve(string $email): void
    {
        $r = $this->row('SELECT id FROM residents WHERE email=? OR mobile=?', [$email, $email]) ?? abort(404, 'Account not found.');
        $this->write("UPDATE residents SET status='active' WHERE id=?", [$r['id']]);
        $this->audit('development-operator', 'development_approval', $r['id']);
    }

    public function registerDevice(string $id, string $token): void
    {
        abort_unless(Str::isUuid($id) && strlen($token) >= 32, 422);
        $this->write('INSERT INTO devices VALUES(?,?,1)', [$id, hash('sha256', $token)]);
        $this->audit('development-operator', 'device_registered', $id);
    }

    public function authorizeDevice(string $id, string $token): void
    {
        $device = $this->row('SELECT token_hash FROM devices WHERE id=? AND enabled=1', [$id]);
        abort_unless($device && hash_equals($device['token_hash'], hash('sha256', $token)), 401, 'Device authorization failed.');
    }

    public function linkOrigin(): string
    {
        $origin = rtrim(config('resident.origin'), '/');
        $validOrigin = filter_var($origin, FILTER_VALIDATE_URL) && ! parse_url($origin, PHP_URL_USER) && ! parse_url($origin, PHP_URL_QUERY) && ! parse_url($origin, PHP_URL_FRAGMENT) && ! parse_url($origin, PHP_URL_PATH)
              && ((parse_url($origin, PHP_URL_SCHEME) === 'https' && ! in_array(strtolower(parse_url($origin, PHP_URL_HOST)), ['localhost', '127.0.0.1', '::1', '[::1]'], true)) || (app()->environment(['local', 'testing']) && config('resident.allow_loopback_links') && preg_match('~^http://127\.0\.0\.1:[0-9]+$~', $origin)));
        abort_unless($validOrigin, 503, 'A secure resident origin is required.');

        return $origin;
    }

    public function createLink(string $device, ?string $requestId = null, ?string $sessionId = null): array
    {
        return $this->atomic(function () use ($device, $requestId, $sessionId) {
            abort_unless($sessionId === null || Str::isUuid($sessionId), 422);
            if ($requestId !== null) {
                abort_unless(Str::isUuid($requestId), 422);
                $saved = $this->row('SELECT response FROM device_link_requests WHERE device_id=? AND request_id=?', [$device, $requestId]);
                if ($saved) {
                    $response = json_decode(Crypt::decryptString($saved['response']), true, flags: JSON_THROW_ON_ERROR);
                    abort_unless(str_starts_with($response['url'], $this->linkOrigin().'/link#') && $response['expiresAt'] >= config('resident.link_not_before', 0) + 120, 409, 'Portal changed. Request a new QR code.');
                    abort_unless($sessionId === null || $response['sessionId'] === $sessionId, 409, 'Link request key belongs to another session.');

                    return $response;
                }
            }
            $origin = $this->linkOrigin();
            $token = bin2hex(random_bytes(32));
            $id = (string) Str::uuid();
            $session = $sessionId ?? (string) Str::uuid();
            $expires = time() + 120;
            // One outstanding link per device; a refreshed QR invalidates the old one.
            $this->write("UPDATE links SET status='cancelled' WHERE device_id=? AND status IN ('pending','linked')", [$device]);
            $this->write('INSERT INTO links(id,device_id,session_id,token_hash,status,expires_at) VALUES(?,?,?,?,?,?)', [$id, $device, $session, hash('sha256', $token), 'pending', $expires]);

            $result = ['id' => $id, 'sessionId' => $session, 'expiresAt' => $expires, 'url' => $origin.'/link#token='.$token, 'source' => 'mock-central'];
            if ($requestId !== null) {
                $this->write('INSERT INTO device_link_requests(device_id,request_id,response) VALUES(?,?,?)', [$device, $requestId, Crypt::encryptString(json_encode($result, JSON_THROW_ON_ERROR))]);
            }

            return $result;
        });
    }

    public function claim(string $resident, string $token): array
    {
        return $this->atomic(function () use ($resident, $token) {
            abort_unless($this->resident($resident)['status'] === 'active', 403, 'Account verification is required before linking.');
            $link = $this->row('SELECT * FROM links WHERE token_hash=?', [hash('sha256', $token)]);
            abort_unless($link && $link['status'] === 'pending' && $link['expires_at'] > time() && $link['expires_at'] >= config('resident.link_not_before', 0) + 120, 410, 'This QR code has expired or has already been used. Request a new code at the machine.');
            $this->write("UPDATE links SET resident_id=?,status='linked' WHERE id=?", [$resident, $link['id']]);
            $this->audit($resident, 'session_linked', $link['session_id']);

            return ['status' => 'linked', 'sessionId' => $link['session_id'], 'source' => 'mock-central'];
        });
    }

    public function link(string $device, string $id, bool $activate = false): array
    {
        return $this->atomic(function () use ($device, $id, $activate) {
            $link = $this->row('SELECT * FROM links WHERE id=? AND device_id=?', [$id, $device]) ?? abort(404);
            if (in_array($link['status'], ['pending', 'linked']) && $link['expires_at'] <= time()) {
                $this->write("UPDATE links SET status='expired' WHERE id=?", [$id]);
                $link['status'] = 'expired';
            }
            if ($activate) {
                abort_unless($link['expires_at'] >= config('resident.link_not_before', 0) + 120, 410, 'Portal changed. Request a new QR code.');
                abort_unless(in_array($link['status'], ['linked', 'active']), 409, 'Session is not linked.');
                abort_unless($this->resident($link['resident_id'])['status'] === 'active', 403);
                if ($link['status'] === 'linked') {
                    $this->write("UPDATE links SET status='active',activated_at=?,admission_until=? WHERE id=?", [time(), time() + 600, $id]);
                    $link['status'] = 'active';
                }
            }
            $result = ['id' => $id, 'sessionId' => $link['session_id'], 'status' => $link['status'], 'expiresAt' => $link['expires_at'], 'source' => 'mock-central'];
            if (in_array($link['status'], ['linked', 'active'])) {
                $r = $this->resident($link['resident_id']);
                $result += ['residentRef' => 'resident:'.$r['id'], 'firstName' => $r['name'], 'confirmedPoints' => $this->balance($r['id']), 'accountStatus' => $r['status'], 'admissionUntil' => (int) ($link['admission_until'] ?? 0)];
            }

            return $result;
        });
    }

    public function cancelLink(string $device, string $id): void
    {
        $this->write("UPDATE links SET status='cancelled' WHERE id=? AND device_id=? AND status IN ('pending','linked')", [$id, $device]);
    }

    public function sessionLink(string $device, string $session): array
    {
        $link = $this->row("SELECT id FROM links WHERE device_id=? AND session_id=? AND status='active'", [$device, $session]) ?? abort(404);

        return $this->link($device, $link['id']);
    }

    private function balance(string $resident): int
    {
        return (int) $this->row("SELECT COALESCE(SUM(points),0) AS balance FROM transactions WHERE resident_id=? AND status='confirmed'", [$resident])['balance'];
    }

    public function dashboard(string $resident): array
    {
        $q = $this->db->prepare('SELECT id,weight_grams,occurred_at,status,points FROM transactions WHERE resident_id=? ORDER BY occurred_at DESC,id DESC LIMIT 100');
        $q->execute([$resident]);
        $counts = $this->row("SELECT SUM(status IN ('confirmed','recorded')) AS confirmed,SUM(status='pending') AS pending FROM transactions WHERE resident_id=?", [$resident]);

        return ['source' => 'mock-central', 'resident' => $this->resident($resident), 'balance' => $this->balance($resident), 'confirmedContributions' => (int) $counts['confirmed'], 'pendingCount' => (int) $counts['pending'], 'transactions' => $q->fetchAll(), 'rewards' => [], 'redemptions' => [], 'redemptionEnabled' => false];
    }

    public function transaction(string $resident, string $id): array
    {
        return $this->row('SELECT id,weight_grams,occurred_at,status,points FROM transactions WHERE id=? AND resident_id=?', [$id, $resident]) ?? abort(404);
    }

    /** Same immutable Phase 7 proposal/receipt contract; separate resident development ledger. */
    public function submit(string $device, array $body, string $key): array
    {
        $fields = ['schemaVersion', 'source', 'transactionId', 'deviceId', 'sessionId', 'operationId', 'residentRef', 'eventId', 'weightGrams', 'eligibility', 'physicalConfirmed', 'occurredAt'];
        abort_unless(count($body) === count($fields) && ! array_diff($fields, array_keys($body)), 422);
        foreach (['transactionId', 'sessionId', 'operationId', 'eventId'] as $f) {
            abort_unless(is_string($body[$f]) && Str::isUuid($body[$f]), 422);
        }
        abort_unless($body['schemaVersion'] === 'central-proposal-1' && in_array($body['source'], ['mock-kiosk', 'usb-serial'], true) && $body['deviceId'] === $device && $key === $body['transactionId'] && $body['eligibility'] === 'accepted' && $body['physicalConfirmed'] === true, 422);
        abort_if(app()->environment('production') && $body['source'] !== 'usb-serial', 422, 'A physical deposit is required.');
        abort_unless(is_numeric($body['weightGrams']) && ! is_string($body['weightGrams']) && is_finite((float) $body['weightGrams']) && $body['weightGrams'] >= 0 && $body['weightGrams'] <= 1000000 && is_int($body['occurredAt']) && $body['occurredAt'] <= time() * 1000 + 2000, 422);
        $body['weightGrams'] = (float) $body['weightGrams'];
        ksort($body);
        $fingerprint = hash('sha256', json_encode($body, JSON_PRESERVE_ZERO_FRACTION));
        $result = $this->atomic(function () use ($device, $body, $key, $fingerprint) {
            $old = $this->row('SELECT * FROM transactions WHERE id=?', [$key]);
            if ($old) {
                abort_unless($old['device_id'] === $device && hash_equals($old['fingerprint'], $fingerprint), 409);
                if ($old['receipt']) {
                    return json_decode($old['receipt'], true);
                }
            } else {
                $link = $this->row("SELECT * FROM links WHERE session_id=? AND device_id=? AND status='active'", [$body['sessionId'], $device]);
                abort_unless($link && $body['residentRef'] === 'resident:'.$link['resident_id'] && $body['occurredAt'] >= $link['activated_at'] * 1000 && $body['occurredAt'] <= $link['admission_until'] * 1000, 403, 'No authorized linked session for this event.');
                abort_if($this->row('SELECT id FROM transactions WHERE operation_id=? OR event_id=?', [$body['operationId'], $body['eventId']]), 409, 'Deposit has already been submitted.');
                $this->write('INSERT INTO transactions VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', [$key, $device, $body['sessionId'], $link['resident_id'], $body['operationId'], $body['eventId'], $fingerprint, $body['weightGrams'], $body['occurredAt'], 'pending', null, null]);
                $this->audit($device, 'mock_deposit_pending', $key);
            }
            if ($body['source'] === 'usb-serial') {
                $configured = config('resident.approved_points_per_bottle');
                $rate = filter_var($configured, FILTER_VALIDATE_INT, ['options' => ['min_range' => 0, 'max_range' => 1000000]]);
                $points = $configured === null || $configured === '' || $rate === false ? null : $rate;
                $receipt = ['schemaVersion' => 'central-proposal-1', 'source' => 'central', 'deviceId' => $device, 'transactionId' => $key, 'residentRef' => $body['residentRef'], 'receiptId' => 'usb-'.hash('sha256', $device.':'.$key), 'accepted' => true, 'confirmedPoints' => $points];
                $this->write('UPDATE transactions SET status=?,points=?,receipt=? WHERE id=?', [$points === null ? 'recorded' : 'confirmed', $points, json_encode($receipt), $key]);
                $this->audit($device, 'physical_deposit_recorded', $key);

                return $receipt;
            }
            $mode = config('resident.confirmation');
            $rate = filter_var(config('resident.points_per_bottle'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 0, 'max_range' => 1000000]]);
            if (! in_array($mode, ['confirm', 'reject']) || $rate === false) {
                return null;
            }
            $points = $mode === 'confirm' ? $rate : 0;
            $receipt = ['schemaVersion' => 'central-proposal-1', 'source' => 'mock-central', 'deviceId' => $device, 'transactionId' => $key, 'residentRef' => $body['residentRef'], 'receiptId' => 'mock-'.hash('sha256', $device.':'.$key), 'accepted' => $mode === 'confirm', 'confirmedPoints' => $points];
            $this->write('UPDATE transactions SET status=?,points=?,receipt=? WHERE id=?', [$mode === 'confirm' ? 'confirmed' : 'rejected', $points, json_encode($receipt), $key]);
            $this->audit($device, 'mock_receipt_'.$mode, $key);

            return $receipt;
        });
        if ($result === null) {
            throw new CentralFailure('central_pending', true, 202);
        }

        return $result;
    }
}
