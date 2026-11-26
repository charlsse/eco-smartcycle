<?php

namespace App\Services;

use App\Exceptions\ResidentSmsUnavailable;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use PDO;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class ResidentOtp
{
    private PDO $db;

    public function __construct()
    {
        // Retain the authority's separate-database and development admission checks.
        app(ResidentAuthority::class);
        $this->db = new PDO('sqlite:'.config('resident.database'), options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
        $this->db->exec('PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;');
    }

    public static function phone(string $value): string
    {
        $value = trim($value);
        if (preg_match('/^09[0-9]{9}$/D', $value)) {
            $value = '+63'.substr($value, 1);
        }
        if (preg_match('/^639[0-9]{9}$/D', $value)) {
            $value = '+'.$value;
        }
        abort_unless(preg_match('/^\+639[0-9]{9}$/D', $value), 422, 'Enter a valid Philippine mobile number.');

        return $value;
    }

    private function query(string $sql, array $args = []): \PDOStatement
    {
        $q = $this->db->prepare($sql);
        $q->execute($args);

        return $q;
    }

    private function atomic(callable $fn): mixed
    {
        $this->db->exec('BEGIN IMMEDIATE');
        try {
            $r = $fn();
            $this->db->exec('COMMIT');

            return $r;
        } catch (\Throwable $e) {
            $this->db->exec('ROLLBACK');
            throw $e;
        }
    }

    private function digest(string $value): string
    {
        abort_unless(config('app.key'), 503);

        return hash_hmac('sha256', $value, config('app.key'));
    }

    public function request(array $data, string $binding, string $ip, ?string $actor): array
    {
        abort_if((! app()->environment('testing') || config('resident.sms_require_real')) && (config('resident.sms_driver') !== 'textbee' || ! config('resident.sms_real_enabled')), 503, 'SMS delivery configuration is unavailable.');
        $phone = self::phone($data['mobile']);
        $purpose = $data['purpose'];
        abort_unless(in_array($purpose, ['register', 'enroll', 'reset', 'reauth', 'change', 'migrate']), 422, 'Use mobile number and password to sign in.');
        $passwordHash = $purpose === 'register' ? ResidentPasswords::password($data) : null;
        $id = (string) Str::uuid();
        $code = (string) random_int(100000, 999999);
        $now = time();
        $ipHash = $this->digest('ip:'.$ip);
        // Sending the same response for unknown login / duplicate registration prevents enumeration.
        $deliver = $this->atomic(function () use ($data, $phone, $purpose, $binding, $actor, $id, $code, $now, $ipHash, $passwordHash) {
            $recent = $this->query('SELECT MAX(created_at) FROM otp_challenges WHERE phone=?', [$phone])->fetchColumn();
            abort_if($recent && (int) $recent > $now - 60, 429, 'Please wait before requesting another code.', ['Retry-After' => (string) max(1, (int) $recent + 60 - $now)]);
            foreach ([['phone', $phone, 5], ['ip_hash', $ipHash, 20], ['actor_id', $actor, 5]] as [$field, $value, $limit]) {
                if ($value !== null) {
                    $times = $this->query("SELECT created_at FROM otp_challenges WHERE $field=? AND created_at>? ORDER BY created_at DESC", [$value, $now - 3600])->fetchAll(PDO::FETCH_COLUMN);
                    abort_if(count($times) >= $limit, 429, 'Hourly verification request limit reached.', ['Retry-After' => (string) max(1, (int) ($times[$limit - 1] ?? $now) + 3600 - $now)]);
                }
            }
            $resident = $this->query('SELECT * FROM residents WHERE mobile=?', [$phone])->fetch();
            if ($purpose === 'register' && $resident) {
                // Duplicate registration has the same public response.
            }
            $eligible = $purpose === 'register' ? ! $resident : (in_array($purpose, ['enroll', 'reset']) && $resident && $resident['status'] !== 'suspended');
            $target = in_array($purpose, ['enroll', 'reset']) ? ($resident['id'] ?? null) : null;
            if ($purpose === 'enroll' && $target && $this->query('SELECT 1 FROM resident_passwords WHERE resident_id=?', [$target])->fetchColumn()) {
                $eligible = false;
            }
            $this->query('DELETE FROM registration_passwords WHERE challenge_id IN (SELECT id FROM otp_challenges WHERE phone=? OR expires_at<=?)', [$phone, $now]);
            if ($purpose === 'reauth') {
                $target = $actor;
                $eligible = $actor && $resident && $resident['id'] === $actor && $resident['status'] !== 'suspended';
            }
            if ($purpose === 'change') {
                $target = $actor;
                $eligible = $actor && ! $resident;
            }
            if ($purpose === 'migrate') {
                $legacy = $this->query('SELECT * FROM residents WHERE email=?', [strtolower(trim($data['email'] ?? ''))])->fetch();
                $valid = password_verify($data['password'] ?? '', $legacy['password'] ?? '$2y$12$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2uheWG/igi.');
                $eligible = ! $resident && $legacy && ! $legacy['mobile'] && $legacy['status'] !== 'suspended' && $valid;
                $target = $eligible ? $legacy['id'] : null;
            }
            $this->query("UPDATE otp_challenges SET state='replaced',code_hash='' WHERE phone=? AND state IN ('issuing','sent')", [$phone]);
            $this->query('DELETE FROM otp_mailbox WHERE challenge_id IN (SELECT id FROM otp_challenges WHERE phone=? OR expires_at<=?)', [$phone, $now]);
            $this->query('INSERT INTO otp_challenges(id,phone,purpose,actor_id,target_id,name,binding,ip_hash,code_hash,created_at,expires_at,state) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', [$id, $phone, $purpose, $actor, $target, $data['name'] ?? '', $this->digest($binding), $ipHash, $this->digest($id.':'.$code), $now, $now + 300, $eligible ? 'issuing' : 'unavailable']);

            if ($passwordHash && $eligible) {
                $this->query('INSERT INTO registration_passwords VALUES(?,?)', [$id, $passwordHash]);
            }

            return (bool) $eligible;
        });
        $supervised = false;
        if ($deliver) {
            try {
                $supervised = app(SupervisedLoginSms::class)->send($this->db, $purpose, $id, $phone, $code);
                if (! $supervised) {
                    app(ResidentSms::class)->send($this->db, $id, $phone, $code);
                }
                $this->query("UPDATE otp_challenges SET state='sent' WHERE id=? AND state='issuing'", [$id]);
            } catch (\Throwable $failure) {
                Log::warning('Resident OTP SMS failed', ['reference' => $id, 'purpose' => $purpose, 'driver' => config('resident.sms_driver'), 'exceptionType' => get_class($failure), 'httpStatus' => $failure instanceof HttpExceptionInterface ? $failure->getStatusCode() : null]);
                $this->query("UPDATE otp_challenges SET state='failed',code_hash='' WHERE id=?", [$id]);
                $this->query('DELETE FROM otp_mailbox WHERE challenge_id=?', [$id]);
                throw new ResidentSmsUnavailable($id);
            }
        }

        $mock = config('resident.sms_driver') === 'mock' && ! $supervised;
        // Keep ordinary login eligibility private; only an operator-scoped send returns submission metadata.
        $delivery = ['mode' => $mock ? 'mock' : 'sms', 'status' => $mock ? 'development_only' : 'requested'];

        return ['challengeId' => $id, 'expiresIn' => max(0, $now + 300 - time()), 'resendAfter' => 60, 'delivery' => $delivery, 'message' => $mock
            ? 'SMS testing mode is enabled. No text message is sent to your phone. Ask the test operator for the verification code.'
            : 'If this request is eligible, a verification code has been requested. Delivery may take a moment.'];
    }

    public function verify(string $id, string $code, string $binding, ?string $actor): array
    {
        // Return errors after COMMIT so failed attempt counts cannot be rolled back.
        $result = $this->atomic(function () use ($id, $code, $binding, $actor) {
            $c = $this->query('SELECT * FROM otp_challenges WHERE id=?', [$id])->fetch();
            if (! $c || ! hash_equals($c['binding'], $this->digest($binding)) || $c['actor_id'] !== $actor) {
                return null;
            }
            if (config('resident.sms_require_real') && ! $this->query("SELECT 1 FROM textbee_attempts WHERE reference=? AND outcome IN ('queued','dispatched')", [$id])->fetchColumn()) {
                return null;
            }
            if ($c['state'] !== 'sent' || $c['expires_at'] <= time() || $c['attempts'] >= 5) {
                return null;
            }
            $this->query('UPDATE otp_challenges SET attempts=attempts+1 WHERE id=?', [$id]);
            if (! hash_equals($c['code_hash'], $this->digest($id.':'.$code))) {
                if ($c['attempts'] >= 4) {
                    $this->query("UPDATE otp_challenges SET state='locked',code_hash='' WHERE id=?", [$id]);
                    $this->query('DELETE FROM otp_mailbox WHERE challenge_id=?', [$id]);
                }

                return null;
            }
            $target = $c['target_id'];
            $existing = $this->query('SELECT * FROM residents WHERE mobile=?', [$c['phone']])->fetch();
            if ($c['purpose'] === 'register') {
                if ($existing) {
                    return null;
                }
                abort_unless($this->query('SELECT 1 FROM registration_passwords WHERE challenge_id=?', [$id])->fetchColumn(), 422);
                $target = (string) Str::uuid();
                // Legacy NOT NULL columns remain intact; synthetic address is never used for authentication.
                $this->query('INSERT INTO residents(id,name,email,password,status,created_at,mobile,mobile_verified_at) VALUES(?,?,?,?,?,?,?,?)', [$target, $c['name'], $target.'@mobile.invalid', $this->query('SELECT password_hash FROM registration_passwords WHERE challenge_id=?', [$id])->fetchColumn(), 'pending', gmdate('c'), $c['phone'], gmdate('c')]);
                $this->query('INSERT INTO resident_passwords VALUES(?,?)', [$target, time()]);
                $this->query('DELETE FROM registration_passwords WHERE challenge_id=?', [$id]);
            } else {
                $resident = $this->query('SELECT * FROM residents WHERE id=?', [$target])->fetch();
                if (! $resident || $resident['status'] === 'suspended') {
                    return null;
                }
                if (in_array($c['purpose'], ['change', 'migrate'])) {
                    if ($existing || ($c['purpose'] === 'migrate' && $resident['mobile'])) {
                        return null;
                    }
                    $this->query('UPDATE residents SET mobile=?,mobile_verified_at=? WHERE id=?', [$c['phone'], gmdate('c'), $target]);
                    // All previously issued challenges for this account/number become unusable.
                    $this->query("UPDATE otp_challenges SET state='replaced',code_hash='' WHERE id<>? AND (target_id=? OR phone=?) AND state IN ('sent','issuing')", [$id, $target, $c['phone']]);
                } elseif (! $existing || $existing['id'] !== $target) {
                    return null;
                }
            }
            $this->query("UPDATE otp_challenges SET state='used',code_hash='' WHERE id=?", [$id]);
            $this->query('DELETE FROM otp_mailbox WHERE challenge_id=?', [$id]);
            $this->query('INSERT INTO audit(actor,action,subject,created_at) VALUES(?,?,?,?)', [$target, 'mobile_'.$c['purpose'], $target, gmdate('c')]);

            return ['id' => $target, 'purpose' => $c['purpose']];
        });
        abort_unless($result, 422, 'The code is invalid, expired, or no longer available. Request a new code.');

        return $result;
    }

    public function mockCode(string $id): string
    {
        abort_unless(! config('resident.sms_require_real') && app()->runningInConsole() && app()->environment(['local', 'testing']) && config('resident.sms_driver') === 'mock', 403);
        $payload = $this->query("SELECT m.payload FROM otp_mailbox m JOIN otp_challenges c ON c.id=m.challenge_id WHERE c.id=? AND c.state='sent' AND c.expires_at>?", [$id, time()])->fetchColumn();
        abort_unless($payload, 404, 'No active mock delivery.');

        return Crypt::decryptString($payload);
    }
}
