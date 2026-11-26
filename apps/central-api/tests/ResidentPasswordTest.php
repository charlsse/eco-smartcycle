<?php

use App\Services\ResidentOtp;
use App\Services\ResidentPasswords;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Testing\TestCase;
use Illuminate\Http\Request;
use Illuminate\Session\ArraySessionHandler;
use Illuminate\Session\Store;
use Illuminate\Support\Facades\Cookie;
use Illuminate\Support\Facades\Http;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class ResidentPasswordTest extends TestCase
{
    private PDO $db;

    private string $file;

    private string $password = 'My private river phrase 83';

    public function createApplication()
    {
        $app = require __DIR__.'/../bootstrap.php';
        $app->make(Kernel::class)->bootstrap();

        return $app;
    }

    protected function setUp(): void
    {
        parent::setUp();
        $this->file = tempnam(sys_get_temp_dir(), 'password-auth-');
        $this->db = new PDO('sqlite:'.$this->file);
        $this->db->exec(file_get_contents(__DIR__.'/../schema.sql').file_get_contents(__DIR__.'/../mobile-schema.sql'));
        config(['resident.enabled' => true, 'resident.database' => $this->file, 'resident.sms_driver' => 'mock', 'resident.sms_require_real' => false, 'resident.origin' => 'https://resident.test', 'resident.remember_days' => 30]);
        Http::preventStrayRequests();
    }

    private function request(array $data = [], array $cookies = []): Request
    {
        $r = Request::create('https://resident.test/resident-api/login', 'POST', $data, $cookies);
        $session = new Store('test', new ArraySessionHandler(120));
        $session->start();
        $r->setLaravelSession($session);

        return $r;
    }

    private function account(bool $legacy = false): string
    {
        $otp = app(ResidentOtp::class);
        $c = $otp->request(['purpose' => 'register', 'name' => 'Example', 'mobile' => '09170000001', 'password' => $this->password, 'password_confirmation' => $this->password], 'binding', '127.0.0.1', null);
        $this->assertSame(0, (int) $this->db->query('SELECT count(*) FROM residents')->fetchColumn());
        $id = $otp->verify($c['challengeId'], $otp->mockCode($c['challengeId']), 'binding', null)['id'];
        if ($legacy) {
            $this->db->exec('DELETE FROM resident_passwords');
        }

        return $id;
    }

    private function rejected(callable $fn, int $status = 422): void
    {
        try {
            $fn();
            $this->fail('Expected rejection');
        } catch (HttpExceptionInterface $e) {
            $this->assertSame($status, $e->getStatusCode());
        }
    }

    public function test_registration_hash_and_login_without_sms_and_normal_session_expiry(): void
    {
        $id = $this->account();
        $hash = $this->db->query('SELECT password FROM residents')->fetchColumn();
        $this->assertNotSame($this->password, $hash);
        $this->assertSame('argon2id', password_get_info($hash)['algoName']);
        $r = $this->request(['mobile' => '09170000001', 'password' => $this->password, 'remember' => false]);
        $before = $r->session()->getId();
        $auth = app(ResidentPasswords::class);
        $this->assertSame($id, $auth->login($r));
        $this->assertNotSame($before, $r->session()->getId());
        $this->assertSame($id, $auth->current($r));
        $this->assertNull($this->db->query('SELECT token_hash FROM resident_auth')->fetchColumn());
        $this->assertNull($auth->current($this->request()));
        $this->db->exec('UPDATE resident_auth SET expires_at=0');
        $this->assertNull($auth->current($r));
        $this->assertSame(1, (int) $this->db->query('SELECT count(*) FROM otp_challenges')->fetchColumn());
        Http::assertNothingSent();
    }

    public function test_remember_cookie_survives_new_session_rotates_and_logout_revokes(): void
    {
        $id = $this->account();
        $auth = app(ResidentPasswords::class);
        $r = $this->request(['mobile' => '09170000001', 'password' => $this->password, 'remember' => true]);
        $auth->login($r);
        $cookie = Cookie::queued('resident_remember');
        $this->assertTrue($cookie->isSecure());
        $this->assertTrue($cookie->isHttpOnly());
        $this->assertSame('lax', $cookie->getSameSite());
        $this->assertEqualsWithDelta(time() + 30 * 86400, $cookie->getExpiresTime(), 5);
        $restart = $this->request([], ['resident_remember' => $cookie->getValue()]);
        $this->assertSame($id, $auth->current($restart));
        $rotated = Cookie::queued('resident_remember')->getValue();
        $this->assertNotSame($cookie->getValue(), $rotated);
        $this->assertNull($auth->current($this->request([], ['resident_remember' => $cookie->getValue()])));
        $auth->revoke($restart);
        $this->assertNull($auth->current($this->request([], ['resident_remember' => $rotated])));
        $this->assertNull($auth->current($restart));
    }

    public function test_wrong_unknown_unverified_and_unenrolled_credentials_fail(): void
    {
        $this->account();
        $auth = app(ResidentPasswords::class);
        foreach (['09170000001', '09170000002'] as $phone) {
            $this->rejected(fn () => $auth->login($this->request(['mobile' => $phone, 'password' => 'wrong'])));
        }
        $this->db->exec('UPDATE residents SET mobile_verified_at=NULL');
        $this->rejected(fn () => $auth->login($this->request(['mobile' => '09170000001', 'password' => $this->password])));
        $this->db->exec('DELETE FROM resident_passwords');
        $this->rejected(fn () => $auth->login($this->request(['mobile' => '09170000001', 'password' => $this->password])));
    }

    public function test_enrollment_and_reset_preserve_identity_and_revoke_all_authentication(): void
    {
        $id = $this->account(true);
        $otp = app(ResidentOtp::class);
        $auth = app(ResidentPasswords::class);
        foreach (['enroll', 'reset'] as $purpose) {
            $this->db->exec('UPDATE otp_challenges SET created_at=created_at-61');
            $r = $this->request();
            $binding = $r->session()->getId();
            $c = $otp->request(['purpose' => $purpose, 'mobile' => '09170000001'], $binding, '127.0.0.1', null);
            $proof = $otp->verify($c['challengeId'], $otp->mockCode($c['challengeId']), $binding, null);
            $this->assertSame($id, $proof['id']);
            $r->session()->put('password_grant', ['id' => $id, 'challenge' => $c['challengeId'], 'expires' => time() + 300]);
            $r->merge(['password' => $this->password, 'password_confirmation' => $this->password]);
            $auth->complete($r);
            $this->assertSame(0, (int) $this->db->query('SELECT count(*) FROM resident_auth')->fetchColumn());
            $this->rejected(fn () => $auth->complete($r));
            $login = $this->request(['mobile' => '09170000001', 'password' => $this->password, 'remember' => true]);
            $this->assertSame($id, $auth->login($login));
        }
        $this->assertSame(1, (int) $this->db->query('SELECT count(*) FROM residents')->fetchColumn());
    }

    public function test_recovery_grants_expire_and_cannot_be_forged(): void
    {
        $id = $this->account();
        $r = $this->request(['password' => $this->password, 'password_confirmation' => $this->password]);
        $auth = app(ResidentPasswords::class);
        $r->session()->put('password_grant', ['id' => $id, 'challenge' => 'forged', 'expires' => time() + 300]);
        $this->rejected(fn () => $auth->complete($r));
        $r->session()->put('password_grant', ['id' => $id, 'challenge' => 'forged', 'expires' => time() - 1]);
        $this->rejected(fn () => $auth->complete($r));
    }

    public function test_additive_migration_preserves_existing_rows_and_is_repeatable(): void
    {
        $this->account(true);
        $before = $this->db->query('SELECT * FROM residents')->fetchAll();
        $this->artisan('resident:migrate-passwords')->assertSuccessful();
        $this->artisan('resident:migrate-passwords')->assertSuccessful();
        $this->assertSame($before, $this->db->query('SELECT * FROM residents')->fetchAll());
        $this->assertSame(0, (int) $this->db->query('SELECT count(*) FROM resident_passwords')->fetchColumn());
    }

    public function test_password_policy_checks_breach_prefix_without_sending_password(): void
    {
        config(['resident.check_breaches_in_tests' => true]);
        $hash = strtoupper(sha1($this->password));
        Http::fake(['api.pwnedpasswords.com/*' => Http::response(substr($hash, 5).':25')]);
        $this->rejected(fn () => ResidentPasswords::password(['password' => $this->password, 'password_confirmation' => $this->password]));
        Http::assertSent(fn ($request) => $request->url() === 'https://api.pwnedpasswords.com/range/'.substr($hash, 0, 5));
    }

    public function test_http_login_rate_limits_and_never_returns_credentials(): void
    {
        $this->account();
        $this->withHeader('Origin', 'https://resident.test');
        $this->postJson('/resident-api/login', ['mobile' => '09170000001', 'password' => $this->password])->assertOk()->assertJsonMissingPath('resident.password');
        $this->postJson('/resident-api/logout', [])->assertOk();
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/resident-api/login', ['mobile' => '09170000002', 'password' => 'wrong'])->assertStatus(422);
        }
        $this->postJson('/resident-api/login', ['mobile' => '09170000002', 'password' => 'wrong'])->assertStatus(429);
    }
}
