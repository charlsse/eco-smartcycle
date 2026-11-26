<?php

use App\Exceptions\ResidentSmsUnavailable;
use App\Services\ResidentAuthority;
use App\Services\ResidentOtp;
use App\Services\ResidentSms;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Contracts\Debug\ExceptionHandler;
use Illuminate\Foundation\Testing\TestCase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class ResidentOtpTest extends TestCase
{
    private PDO $db;

    private ResidentOtp $otp;

    public function createApplication()
    {
        $app = require __DIR__.'/../bootstrap.php';
        $app->make(Kernel::class)->bootstrap();

        return $app;
    }

    protected function setUp(): void
    {
        parent::setUp();
        $file = tempnam(sys_get_temp_dir(), 'mobile-');
        $this->db = new PDO('sqlite:'.$file);
        $this->db->exec(file_get_contents(__DIR__.'/../schema.sql').file_get_contents(__DIR__.'/../mobile-schema.sql'));
        config(['resident.check_breaches' => false, 'resident.enabled' => true, 'resident.database' => $file, 'resident.sms_driver' => 'mock', 'resident.sms_real_enabled' => false]);
        $this->otp = app(ResidentOtp::class);
    }

    private function issue(string $purpose = 'register', string $phone = '09170000001', ?string $actor = null, array $extra = []): array
    {
        return $this->otp->request(['purpose' => $purpose, 'mobile' => $phone, 'name' => 'Example Resident', 'password' => 'A private river phrase 83', 'password_confirmation' => 'A private river phrase 83', ...$extra], 'browser-session', '127.0.0.1', $actor);
    }

    private function verify(array $r, ?string $actor = null): array
    {
        return $this->otp->verify($r['challengeId'], $this->otp->mockCode($r['challengeId']), 'browser-session', $actor);
    }

    private function reject(callable $fn, int $status): void
    {
        try {
            $fn();
            $this->fail('Expected rejection');
        } catch (HttpExceptionInterface $e) {
            $this->assertSame($status, $e->getStatusCode());
        }
    }

    private function cooldown(): void
    {
        $this->db->exec('UPDATE otp_challenges SET created_at=created_at-61');
    }

    public function test_rate_limits_report_remaining_time_for_minute_and_hour_windows(): void
    {
        $this->issue();
        try {
            $this->issue();
            $this->fail('Expected cooldown');
        } catch (HttpExceptionInterface $e) {
            $this->assertSame(429, $e->getStatusCode());
            $this->assertGreaterThanOrEqual(59, (int) $e->getHeaders()['Retry-After']);
        }
        for ($i = 0; $i < 4; $i++) {
            $this->cooldown();
            $this->issue();
        }
        $this->cooldown();
        try {
            $this->issue();
            $this->fail('Expected hourly limit');
        } catch (HttpExceptionInterface $e) {
            $this->assertSame(429, $e->getStatusCode());
            $this->assertGreaterThan(3000, (int) $e->getHeaders()['Retry-After']);
        }
    }

    public function test_additive_migration_is_repeatable_and_preserves_legacy_rows(): void
    {
        $file = tempnam(sys_get_temp_dir(), 'legacy-mobile-');
        $db = new PDO('sqlite:'.$file);
        $db->exec(str_replace(', mobile TEXT, mobile_verified_at TEXT', '', file_get_contents(__DIR__.'/../schema.sql')));
        $db->exec("INSERT INTO residents VALUES('legacy-id','Legacy','legacy@example.test','existing-hash','active','2026-01-01')");
        $db->exec("INSERT INTO transactions VALUES('transaction-id','device','session','legacy-id','operation','event','fingerprint',22.5,1,'confirmed',7,'existing-receipt')");
        $before = $db->query('SELECT * FROM transactions')->fetchAll(PDO::FETCH_ASSOC);
        config(['resident.database' => $file]);
        $this->artisan('resident:migrate-mobile')->assertSuccessful();
        $this->artisan('resident:migrate-mobile')->assertSuccessful();
        $this->assertSame($before, $db->query('SELECT * FROM transactions')->fetchAll(PDO::FETCH_ASSOC));
        $this->assertSame('existing-hash', $db->query('SELECT password FROM residents')->fetchColumn());
        $this->assertNull($db->query('SELECT mobile FROM residents')->fetchColumn());
        $this->assertSame(1, (int) $db->query('SELECT COUNT(*) FROM residents')->fetchColumn());
    }

    public function test_normalization_rejects_malformed_numbers(): void
    {
        foreach (['09171234567', '639171234567', '+639171234567'] as $phone) {
            $this->assertSame('+639171234567', ResidentOtp::phone($phone));
        }
        foreach (['0917', '+6309171234567', '+14155552671', '091712345678', '09abcdefgh9', '639171234567x'] as $phone) {
            $this->reject(fn () => ResidentOtp::phone($phone), 422);
        }
    }

    public function test_code_is_protected_single_use_bound_to_session_and_registration_is_pending(): void
    {
        $r = $this->issue();
        $id = $r['challengeId'];
        $code = $this->otp->mockCode($id);
        $this->assertMatchesRegularExpression('/^[0-9]{6}$/D', $code);
        $this->assertArrayNotHasKey('code', $r);
        $stored = $this->db->query('SELECT * FROM otp_challenges')->fetch(PDO::FETCH_ASSOC);
        $this->assertSame(300, $stored['expires_at'] - $stored['created_at']);
        $this->assertNotSame($code, $stored['code_hash']);
        $this->assertNotSame($code, $this->db->query('SELECT payload FROM otp_mailbox')->fetchColumn());
        $this->reject(fn () => $this->otp->verify($id, $code, 'another-session', null), 422);
        $result = $this->verify($r);
        $resident = app(ResidentAuthority::class)->resident($result['id']);
        $this->assertSame('pending', $resident['status']);
        $this->assertSame('+639170000001', $resident['mobile']);
        $this->reject(fn () => $this->otp->verify($id, $code, 'browser-session', null), 422);
        $this->assertSame(0, (int) $this->db->query('SELECT COUNT(*) FROM otp_mailbox')->fetchColumn());
    }

    public function test_wrong_attempts_lock_and_expired_codes_fail(): void
    {
        $r = $this->issue();
        $code = $this->otp->mockCode($r['challengeId']);
        for ($i = 0; $i < 5; $i++) {
            $this->reject(fn () => $this->otp->verify($r['challengeId'], '000000', 'browser-session', null), 422);
        }
        $this->assertSame(5, (int) $this->db->query('SELECT attempts FROM otp_challenges')->fetchColumn());
        $this->reject(fn () => $this->otp->verify($r['challengeId'], $code, 'browser-session', null), 422);
        $this->cooldown();
        $next = $this->issue();
        $code = $this->otp->mockCode($next['challengeId']);
        $this->db->exec('UPDATE otp_challenges SET expires_at=0');
        $this->reject(fn () => $this->otp->verify($next['challengeId'], $code, 'browser-session', null), 422);
    }

    public function test_resend_invalidates_previous_code_and_phone_budget_persists(): void
    {
        $first = $this->issue();
        $code = $this->otp->mockCode($first['challengeId']);
        $this->reject(fn () => $this->issue(), 429);
        $this->cooldown();
        $this->issue();
        $this->reject(fn () => $this->otp->verify($first['challengeId'], $code, 'browser-session', null), 422);
        for ($i = 0; $i < 3; $i++) {
            $this->cooldown();
            $this->issue();
        }
        $this->cooldown();
        $this->reject(fn () => $this->issue(), 429);
    }

    public function test_ip_and_account_budgets_cannot_be_bypassed_by_new_numbers(): void
    {
        for ($i = 0; $i < 20; $i++) {
            $this->issue('reset', '0917000'.str_pad((string) $i, 4, '0', STR_PAD_LEFT));
        }
        $this->reject(fn () => $this->issue('reset', '09179999999'), 429);
        $this->db->exec('DELETE FROM otp_challenges');
        for ($i = 0; $i < 5; $i++) {
            $this->issue('change', '0917000'.str_pad((string) $i, 4, '0', STR_PAD_LEFT), 'actor');
        }
        $this->reject(fn () => $this->issue('change', '09179999999', 'actor'), 429);
    }

    public function test_duplicate_and_unknown_requests_do_not_create_or_merge_accounts(): void
    {
        $resident = $this->verify($this->issue());
        $this->cooldown();
        $duplicate = $this->issue();
        $this->reject(fn () => $this->otp->mockCode($duplicate['challengeId']), 404);
        $unknown = $this->issue('reset', '09170000002');
        $this->reject(fn () => $this->otp->mockCode($unknown['challengeId']), 404);
        $this->assertSame(1, (int) $this->db->query('SELECT COUNT(*) FROM residents')->fetchColumn());
        $this->cooldown();
        $login = $this->verify($this->issue('reset'));
        $this->assertSame($resident['id'], $login['id']);
    }

    public function test_legacy_migration_preserves_id_and_requires_password_plus_mobile_proof(): void
    {
        $legacy = app(ResidentAuthority::class)->register('Legacy Resident', 'legacy@example.test', 'legacy-password-123');
        $bad = $this->issue('migrate', '09170000001', null, ['email' => 'legacy@example.test', 'password' => 'wrong']);
        $this->reject(fn () => $this->otp->mockCode($bad['challengeId']), 404);
        $this->cooldown();
        $r = $this->issue('migrate', '09170000001', null, ['email' => 'legacy@example.test', 'password' => 'legacy-password-123']);
        $this->assertNull(app(ResidentAuthority::class)->resident($legacy['id'])['mobile']);
        $result = $this->verify($r);
        $this->assertSame($legacy['id'], $result['id']);
        $this->assertSame('legacy@example.test', app(ResidentAuthority::class)->resident($legacy['id'])['email']);
        $this->assertSame(1, (int) $this->db->query('SELECT COUNT(*) FROM residents')->fetchColumn());
    }

    public function test_number_change_preserves_identity_and_old_login_fails(): void
    {
        $resident = $this->verify($this->issue());
        $id = $resident['id'];
        $this->cooldown();
        $reauth = $this->verify($this->issue('reauth', '09170000001', $id), $id);
        $this->assertSame('reauth', $reauth['purpose']);
        $changed = $this->verify($this->issue('change', '09170000002', $id), $id);
        $this->assertSame($id, $changed['id']);
        $this->assertSame('+639170000002', app(ResidentAuthority::class)->resident($id)['mobile']);
        $this->cooldown();
        $old = $this->issue('reset');
        $this->reject(fn () => $this->otp->mockCode($old['challengeId']), 404);
    }

    public function test_delivery_failure_and_production_mock_fail_closed(): void
    {
        config(['resident.sms_driver' => 'https']);
        Http::preventStrayRequests();
        $this->reject(fn () => $this->issue(), 503);
        $this->assertSame('failed', $this->db->query('SELECT state FROM otp_challenges')->fetchColumn());
        Http::assertNothingSent();
        config(['resident.sms_driver' => 'mock']);
        $this->app['env'] = 'production';
        $this->reject(fn () => app(ResidentSms::class)->send($this->db, 'id', '+639170000001', '123456'), 503);
        $this->reject(fn () => $this->otp->mockCode('id'), 403);
    }

    public function test_sms_failure_has_safe_specific_public_error(): void
    {
        Http::preventStrayRequests();
        $this->mock(ResidentSms::class)->shouldReceive('send')->once()->andThrow(new RuntimeException('private-provider-key OTP 123456'));
        try {
            $this->issue();
            $this->fail('Expected SMS failure');
        } catch (ResidentSmsUnavailable $e) {
            $response = app(ExceptionHandler::class)->render(Request::create('/resident-api/otp/request', 'POST'), $e);
            $this->assertSame(503, $response->getStatusCode());
            $body = json_decode($response->getContent(), true);
            $this->assertSame('sms_unavailable', $body['error']['code']);
            $this->assertStringContainsString('Unable to send your verification code', $body['error']['message']);
            $this->assertStringNotContainsString('private-provider-key', $response->getContent());
            $this->assertStringNotContainsString('123456', $response->getContent());
        }
        $this->assertSame('failed', $this->db->query('SELECT state FROM otp_challenges')->fetchColumn());
        $this->assertSame('', $this->db->query('SELECT code_hash FROM otp_challenges')->fetchColumn());
        Http::assertNothingSent();
    }

    public function test_normal_textbee_login_preserves_account_and_reports_queue_without_exposing_code(): void
    {
        $resident = $this->verify($this->issue());
        $this->cooldown();
        $this->db->exec(file_get_contents(__DIR__.'/../textbee-schema.sql'));
        $this->app['env'] = 'local';
        config(['resident.sms_driver' => 'textbee', 'resident.sms_require_real' => true, 'resident.sms_real_enabled' => true, 'resident.textbee_operator_confirmed' => false,
            'resident.textbee_key' => 'test-only-key', 'resident.textbee_device' => '507f1f77bcf86cd799439011', 'resident.textbee_recipients' => '+639170000001',
            'resident.textbee_hourly_budget' => 5, 'resident.textbee_daily_budget' => 20]);
        Http::preventStrayRequests();
        $submittedCode = null;
        Http::fake(function ($request) use (&$submittedCode) {
            if ($request->method() === 'GET') {
                return Http::response(['data' => ['_id' => '507f1f77bcf86cd799439011', 'enabled' => true, 'heartbeatEnabled' => true, 'heartbeatIntervalMinutes' => 30,
                    'lastHeartbeat' => now()->toIso8601String(), 'networkInfo' => ['networkType' => 'wifi']]], 200);
            }
            preg_match('/([0-9]{6})$/', $request['message'], $matches);
            $submittedCode = $matches[1];

            return Http::response(['data' => ['success' => true, 'recipientCount' => 1, 'smsBatchId' => '507f1f77bcf86cd799439022']], 200);
        });
        $r = $this->issue('reset');
        $this->assertSame(['mode' => 'sms', 'status' => 'requested'], $r['delivery']);
        $this->assertStringNotContainsString($submittedCode, json_encode($r));
        $this->assertSame(0, (int) $this->db->query('SELECT COUNT(*) FROM otp_mailbox')->fetchColumn());
        $signedIn = $this->otp->verify($r['challengeId'], $submittedCode, 'browser-session', null);
        $this->assertSame($resident['id'], $signedIn['id']);
        $this->assertSame(1, (int) $this->db->query('SELECT COUNT(*) FROM residents')->fetchColumn());
        $this->reject(fn () => $this->otp->verify($r['challengeId'], $submittedCode, 'browser-session', null), 422);
        Http::assertSentCount(2);
    }

    public function test_public_real_requirement_rejects_mock_before_creating_challenge(): void
    {
        config(['resident.sms_require_real' => true]);
        Http::preventStrayRequests();
        $this->reject(fn () => $this->issue(), 503);
        $this->assertSame(0, (int) $this->db->query('SELECT COUNT(*) FROM otp_challenges')->fetchColumn());
        Http::assertNothingSent();
    }

    public function test_old_mock_challenge_cannot_authenticate_real_portal(): void
    {
        $r = $this->issue();
        $code = $this->otp->mockCode($r['challengeId']);
        $this->db->exec(file_get_contents(__DIR__.'/../textbee-schema.sql'));
        config(['resident.sms_require_real' => true]);
        $this->reject(fn () => $this->otp->verify($r['challengeId'], $code, 'browser-session', null), 422);
        $this->reject(fn () => $this->otp->mockCode($r['challengeId']), 403);
        $this->assertSame(0, (int) $this->db->query('SELECT COUNT(*) FROM residents')->fetchColumn());
    }

    public function test_textbee_submission_failure_cannot_leave_a_usable_otp(): void
    {
        $this->db->exec(file_get_contents(__DIR__.'/../textbee-schema.sql'));
        $this->app['env'] = 'local';
        config(['resident.sms_driver' => 'textbee', 'resident.sms_require_real' => true, 'resident.sms_real_enabled' => true,
            'resident.textbee_key' => 'test-key', 'resident.textbee_device' => '507f1f77bcf86cd799439011', 'resident.textbee_recipients' => '+639170000001',
            'resident.textbee_hourly_budget' => 5, 'resident.textbee_daily_budget' => 20]);
        Http::preventStrayRequests();
        $code = null;
        Http::fake(function ($r) use (&$code) {
            if ($r->method() === 'GET') {
                return Http::response(['data' => ['_id' => '507f1f77bcf86cd799439011', 'enabled' => true, 'heartbeatEnabled' => true,
                    'heartbeatIntervalMinutes' => 30, 'lastHeartbeat' => now()->toIso8601String(), 'networkInfo' => ['networkType' => 'wifi']]], 200);
            }
            $code = substr($r['message'], -6);

            return Http::response(['error' => 'provider failure'], 503);
        });
        $this->reject(fn () => $this->issue(), 503);
        $id = $this->db->query('SELECT id FROM otp_challenges')->fetchColumn();
        $this->assertSame('failed', $this->db->query('SELECT state FROM otp_challenges')->fetchColumn());
        $this->assertSame('', $this->db->query('SELECT code_hash FROM otp_challenges')->fetchColumn());
        $this->reject(fn () => $this->otp->verify($id, $code, 'browser-session', null), 422);
        $this->assertSame(0, (int) $this->db->query('SELECT COUNT(*) FROM residents')->fetchColumn());
        Http::assertSentCount(2);
    }

    public function test_textbee_stale_device_invalidates_challenge_without_submission(): void
    {
        $this->db->exec(file_get_contents(__DIR__.'/../textbee-schema.sql'));
        $this->app['env'] = 'local';
        config(['resident.sms_driver' => 'textbee', 'resident.sms_require_real' => true, 'resident.sms_real_enabled' => true,
            'resident.textbee_key' => 'test-only-key', 'resident.textbee_device' => '507f1f77bcf86cd799439011', 'resident.textbee_recipients' => '+639170000001',
            'resident.textbee_hourly_budget' => 5, 'resident.textbee_daily_budget' => 20]);
        Http::preventStrayRequests();
        Http::fake(['*' => Http::response(['data' => ['_id' => '507f1f77bcf86cd799439011', 'enabled' => true, 'heartbeatEnabled' => true,
            'heartbeatIntervalMinutes' => 30, 'lastHeartbeat' => now()->subHours(2)->toIso8601String(), 'networkInfo' => ['networkType' => 'wifi']]], 200)]);
        $this->reject(fn () => $this->issue(), 503);
        $this->assertSame('failed', $this->db->query('SELECT state FROM otp_challenges')->fetchColumn());
        $this->assertSame('', $this->db->query('SELECT code_hash FROM otp_challenges')->fetchColumn());
        $this->assertSame('heartbeat_outdated', $this->db->query('SELECT outcome FROM textbee_attempts')->fetchColumn());
        Http::assertNotSent(fn ($r) => $r->method() === 'POST');
    }

    public function test_provider_adapter_requires_explicit_acceptance_and_does_not_retry(): void
    {
        $this->app['env'] = 'production';
        config(['resident.sms_driver' => 'https', 'resident.sms_real_enabled' => true, 'resident.sms_url' => 'https://sms.example.test/messages', 'resident.sms_token' => 'test-only']);
        Http::fake(['*' => Http::sequence()->push(['accepted' => false], 200)->push(['accepted' => true], 202)]);
        $this->reject(fn () => app(ResidentSms::class)->send($this->db, 'id', '+639170000001', '123456'), 503);
        Http::assertSentCount(1);
        app(ResidentSms::class)->send($this->db, 'id', '+639170000001', '123456');
        Http::assertSentCount(2);
    }
}
