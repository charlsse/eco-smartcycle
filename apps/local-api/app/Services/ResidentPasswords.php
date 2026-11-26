<?php

namespace App\Services;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cookie;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rules\Password;
use PDO;

class ResidentPasswords
{
    private PDO $db;

    public function __construct()
    {
        app(ResidentAuthority::class);
        $this->db = new PDO('sqlite:'.config('resident.database'), options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
        $this->db->exec('PRAGMA busy_timeout=5000');
    }

    private function query(string $sql, array $args = []): \PDOStatement
    {
        $q = $this->db->prepare($sql);
        $q->execute($args);

        return $q;
    }

    public static function password(array $data): string
    {
        // Block common passwords locally; breach lookups send only a padded hash prefix.
        Validator::make($data, ['password' => ['required', 'string', 'max:1024', 'confirmed', Password::min(12)], 'password_confirmation' => 'required|string'])->validate();
        abort_if(in_array(strtolower($data['password']), ['password1234', 'password12345', 'password123456', '123456789012', 'qwertyuiop123', 'letmein123456', 'iloveyou12345', 'correct horse battery staple']), 422, 'Choose a less common password.');
        if (config('resident.check_breaches', ! app()->environment('testing')) || config('resident.check_breaches_in_tests', false)) {
            $digest = strtoupper(sha1($data['password']));
            try {
                $response = Http::withHeaders(['Add-Padding' => 'true'])->connectTimeout(2)->timeout(4)->get('https://api.pwnedpasswords.com/range/'.substr($digest, 0, 5));
            } catch (\Throwable) {
                $response = null;
            }
            if ($response && $response->successful()) {
                foreach (explode("\n", $response->body()) as $line) {
                    [$suffix, $count] = array_pad(explode(':', trim($line), 2), 2, 0);
                    abort_if(hash_equals(substr($digest, 5), $suffix) && (int) $count > 0, 422, 'Choose a password that has not appeared in a breach.');
                }
            }
        }

        abort_if(! defined('PASSWORD_ARGON2ID') && strlen($data['password']) > 72, 422, 'This server supports passwords up to 72 bytes.');

        return Hash::driver(defined('PASSWORD_ARGON2ID') ? 'argon2id' : 'bcrypt')->make($data['password']);
    }

    public function login(Request $r): string
    {
        $phone = ResidentOtp::phone($r->input('mobile'));
        $resident = $this->query('SELECT r.* FROM residents r JOIN resident_passwords p ON p.resident_id=r.id WHERE mobile=?', [$phone])->fetch();
        // Same expensive verification for unknown, unenrolled, and incorrect credentials.
        $hash = $resident['password'] ?? '$argon2id$v=19$m=65536,t=4,p=1$QjBGamR3bUxtZTFPcm1mRQ$pBIlW+FY5dtG7H/pppEuh42zUUPumu2c+1z4EaMIxL4';
        $valid = password_verify($r->input('password'), $hash);
        abort_unless($valid && $resident && $resident['mobile_verified_at'] && $resident['status'] !== 'suspended', 422, 'The mobile number or password is incorrect.');
        $this->revoke($r);
        $r->session()->regenerate(true);
        $this->issue($r, $resident['id'], $r->boolean('remember'));

        return $resident['id'];
    }

    private function cookie(string $value, int $minutes): void
    {
        Cookie::queue(cookie('resident_remember', $value, $minutes, '/resident-api', null, true, true, false, 'lax'));
    }

    private function issue(Request $r, string $resident, bool $remember, ?int $deadline = null): void
    {
        $id = bin2hex(random_bytes(24));
        $secret = $remember ? bin2hex(random_bytes(32)) : null;
        $expires = $deadline ?? time() + ($remember ? max(1, (int) config('resident.remember_days', 30)) * 86400 : (int) config('session.lifetime', 120) * 60);
        $this->query('INSERT INTO resident_auth VALUES(?,?,?,?)', [$id, $resident, $secret ? hash('sha256', $secret) : null, $expires]);
        $r->session()->put(['resident_id' => $resident, 'resident_auth_id' => $id]);
        if ($secret) {
            $this->cookie($id.'.'.$secret, max(1, (int) ceil(($expires - time()) / 60)));
        }
    }

    public function current(Request $r): ?string
    {
        $id = $r->session()->get('resident_auth_id');
        $record = $id ? $this->query('SELECT * FROM resident_auth WHERE id=? AND expires_at>?', [$id, time()])->fetch() : null;
        if (! $record) {
            $r->session()->forget(['resident_id', 'resident_auth_id']);
            $parts = explode('.', (string) $r->cookie('resident_remember'));
            if (count($parts) !== 2) {
                return null;
            }
            $this->db->exec('BEGIN IMMEDIATE');
            try {
                $record = $this->query('SELECT * FROM resident_auth WHERE id=? AND expires_at>?', [$parts[0], time()])->fetch();
                if (! $record || ! $record['token_hash'] || ! hash_equals($record['token_hash'], hash('sha256', $parts[1]))) {
                    $this->db->exec('COMMIT');

                    return null;
                }
                $this->query('DELETE FROM resident_auth WHERE id=?', [$parts[0]]);
                $r->session()->regenerate(true);
                $this->issue($r, $record['resident_id'], true, $record['expires_at']);
                $this->db->exec('COMMIT');
            } catch (\Throwable $e) {
                $this->db->exec('ROLLBACK');
                throw $e;
            }
        }
        $resident = $this->query('SELECT * FROM residents WHERE id=?', [$record['resident_id']])->fetch();
        if (! $resident || ! $resident['mobile_verified_at'] || $resident['status'] === 'suspended') {
            return null;
        }

        return $resident['id'];
    }

    public function revoke(Request $r): void
    {
        $this->query('DELETE FROM resident_auth WHERE id=?', [$r->session()->get('resident_auth_id', '')]);
        $parts = explode('.', (string) $r->cookie('resident_remember'));
        if (count($parts) === 2) {
            $this->query('DELETE FROM resident_auth WHERE id=? AND token_hash=?', [$parts[0], hash('sha256', $parts[1])]);
        }
        $this->cookie('', -1);
    }

    public function complete(Request $r): void
    {
        $hash = self::password($r->all());
        $grant = $r->session()->get('password_grant');
        abort_unless(is_array($grant) && $grant['expires'] > time(), 422, 'Verify a new recovery code first.');
        $this->db->exec('BEGIN IMMEDIATE');
        try {
            // The verified, single-use challenge is the recovery grant; resetting invalidates all competing grants.
            $challenge = $this->query("SELECT * FROM otp_challenges WHERE id=? AND state='used' AND purpose IN ('enroll','reset')", [$grant['challenge']])->fetch();
            abort_unless($challenge && $challenge['target_id'] === $grant['id'], 422, 'Verify a new recovery code first.');
            $this->query('UPDATE residents SET password=?,mobile_verified_at=? WHERE id=? AND status<>?', [$hash, gmdate('c'), $grant['id'], 'suspended']);
            $this->query('INSERT OR REPLACE INTO resident_passwords VALUES(?,?)', [$grant['id'], time()]);
            $this->query('DELETE FROM resident_auth WHERE resident_id=?', [$grant['id']]);
            $this->query("UPDATE otp_challenges SET state='replaced',code_hash='' WHERE target_id=?", [$grant['id']]);
            $this->db->exec('COMMIT');
        } catch (\Throwable $e) {
            $this->db->exec('ROLLBACK');
            throw $e;
        }
        $this->revoke($r);
        $r->session()->invalidate();
        $r->session()->regenerateToken();
    }
}
