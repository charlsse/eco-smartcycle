<?php

use App\Services\ResidentSms;
use App\Services\SupervisedLoginSms;
use App\Services\TextBeeSms;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Testing\TestCase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class TextBeeSmsTest extends TestCase
{
    private const DEVICE = '507f1f77bcf86cd799439011';

    private const PHONE = '+639170000001';

    private PDO $db;

    public function createApplication()
    {
        $app = require __DIR__.'/../bootstrap.php';
        $app->make(Kernel::class)->bootstrap();

        return $app;
    }

    protected function setUp(): void
    {
        parent::setUp();
        $this->app['env'] = 'local';
        $file = tempnam(sys_get_temp_dir(), 'textbee-');
        $this->db = new PDO('sqlite:'.$file, options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        $this->db->exec(file_get_contents(__DIR__.'/../textbee-schema.sql'));
        config([
            'resident.database' => $file,
            'resident.sms_driver' => 'textbee',
            'resident.sms_real_enabled' => true,
            'resident.textbee_operator_confirmed' => true,
            'resident.textbee_key' => 'test-api-key',
            'resident.textbee_device' => self::DEVICE,
            'resident.textbee_recipients' => self::PHONE,
            'resident.textbee_hourly_budget' => 5,
            'resident.textbee_daily_budget' => 20,
        ]);
        Http::preventStrayRequests();
    }

    private function device(bool $enabled = true): array
    {
        return [
            'data' => [
                '_id' => self::DEVICE,
                'enabled' => $enabled,
                'heartbeatEnabled' => true,
                'heartbeatIntervalMinutes' => 30,
                'lastHeartbeat' => now()->toIso8601String(),
                'networkInfo' => ['networkType' => 'wifi'],
            ],
        ];
    }

    private function response(array $send): void
    {
        Http::fake(fn (Request $r) => Http::response($r->method() === 'GET' ? $this->device() : $send, 200));
    }

    private function reference(): string
    {
        return (string) Str::uuid();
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

    public function test_resident_sms_sends_official_textbee_request_and_accepts_queue_only(): void
    {
        $batch = '507f1f77bcf86cd799439022';
        $this->response(['data' => ['success' => true, 'recipientCount' => 1, 'smsBatchId' => $batch]]);
        Log::spy();
        $reference = $this->reference();

        app(ResidentSms::class)->send($this->db, $reference, self::PHONE, '123456');

        Http::assertSent(fn (Request $request) => $request->method() === 'GET');
        Http::assertSent(fn (Request $request) => $request->url() === 'https://api.textbee.dev/api/v1/gateway/send-sms'
            && $request->hasHeader('x-api-key', 'test-api-key')
            && $request['recipients'] === [self::PHONE]
            && $request['deviceId'] === self::DEVICE
            && $request['message'] === 'Your ECO SmartCycle code is 123456');
        Http::assertSentCount(2);
        $attempt = $this->db->query('SELECT outcome,http_status,batch_id FROM textbee_attempts')->fetch(PDO::FETCH_ASSOC);
        $this->assertSame(['outcome' => 'queued', 'http_status' => 200, 'batch_id' => $batch], $attempt);
        Log::shouldHaveReceived('info')->once()->withArgs(function (string $message, array $context): bool {
            $encoded = json_encode($context);

            return $message === 'SMS submission result'
                && ! str_contains($encoded, '123456')
                && ! str_contains($encoded, self::PHONE)
                && ! str_contains($encoded, 'test-api-key');
        });
    }

    public function test_supervised_login_grant_sends_once_to_only_the_approved_phone_and_restores_mock_flags(): void
    {
        $storage = sys_get_temp_dir().'/supervised-'.Str::uuid();
        mkdir($storage.'/framework', 0700, true);
        $this->app->useStoragePath($storage);
        config(['session.cookie' => 'smartcycle_resident_tunnel', 'resident.sms_driver' => 'mock', 'resident.sms_real_enabled' => false, 'resident.textbee_operator_confirmed' => false]);
        file_put_contents($storage.'/framework/supervised-login-sms', Crypt::encryptString(json_encode(['state' => 'armed', 'expiresAt' => time() + 900, 'phoneHash' => hash('sha256', self::PHONE)])));
        $service = app(SupervisedLoginSms::class);
        $this->assertFalse($service->send($this->db, 'register', $this->reference(), self::PHONE, '123456'));
        $this->assertFalse($service->send($this->db, 'login', $this->reference(), '+639170000002', '123456'));
        Http::assertNothingSent();
        $this->response(['data' => ['success' => true, 'recipientCount' => 1, 'smsBatchId' => '507f1f77bcf86cd799439022']]);
        $this->assertTrue($service->send($this->db, 'login', $this->reference(), self::PHONE, '123456'));
        $this->assertFalse($service->send($this->db, 'login', $this->reference(), self::PHONE, '123456'));
        Http::assertSentCount(3);
        $this->assertFalse(config('resident.sms_real_enabled'));
        $this->assertFalse(config('resident.textbee_operator_confirmed'));
        $this->assertSame('mock', config('resident.sms_driver'));
    }

    public function test_supervised_preflight_timeout_is_correlated_without_submission_or_rearming(): void
    {
        $storage = sys_get_temp_dir().'/supervised-failed-'.Str::uuid();
        mkdir($storage.'/framework', 0700, true);
        $this->app->useStoragePath($storage);
        config(['session.cookie' => 'smartcycle_resident_tunnel', 'resident.sms_driver' => 'mock', 'resident.sms_real_enabled' => false, 'resident.textbee_operator_confirmed' => false]);
        file_put_contents($storage.'/framework/supervised-login-sms', Crypt::encryptString(json_encode(['state' => 'armed', 'expiresAt' => time() + 900, 'phoneHash' => hash('sha256', self::PHONE)])));
        Http::fake(fn () => throw new ConnectionException('connection timed out'));
        Log::spy();
        $reference = $this->reference();
        $service = app(SupervisedLoginSms::class);
        $this->reject(fn () => $service->send($this->db, 'login', $reference, self::PHONE, '123456'), 503);
        $grant = json_decode(Crypt::decryptString(file_get_contents($storage.'/framework/supervised-login-sms')), true);
        $this->assertSame('consumed', $grant['state']);
        $this->assertSame($reference, $grant['reference']);
        $this->assertFalse($service->send($this->db, 'login', $this->reference(), self::PHONE, '123456'));
        Http::assertNotSent(fn (Request $r) => $r->method() === 'POST');
        $this->assertSame(0, (int) $this->db->query('SELECT COUNT(*) FROM textbee_attempts')->fetchColumn());
        $this->assertFalse(config('resident.sms_real_enabled'));
        $this->assertFalse(config('resident.textbee_operator_confirmed'));
        Log::shouldHaveReceived('warning')->once()->withArgs(fn ($message, $context) => $message === 'Supervised login SMS rejected before submission' && $context['reference'] === $reference && $context['reason'] === 'connection_timeout' && $context['submissionAttempted'] === false);
    }

    public function test_cloudflare_mock_profile_cannot_use_a_real_sms_grant(): void
    {
        $this->app['env'] = 'local';
        config(['resident.supervised_sms_enabled' => false, 'resident.sms_driver' => 'mock', 'session.cookie' => 'smartcycle_resident_tunnel']);
        Http::preventStrayRequests();
        $this->assertFalse(app(SupervisedLoginSms::class)->send($this->db, 'login', $this->reference(), self::PHONE, '123456'));
        Http::assertNothingSent();
    }

    public function test_immediate_dispatch_response_is_accepted_without_claiming_delivery(): void
    {
        $this->response(['data' => ['successCount' => 1, 'failureCount' => 0]]);
        $this->assertNull(app(TextBeeSms::class)->testSend($this->db, self::PHONE));

        $attempt = $this->db->query('SELECT outcome,batch_id FROM textbee_attempts')->fetch(PDO::FETCH_ASSOC);
        $this->assertSame(['outcome' => 'dispatched', 'batch_id' => null], $attempt);
        Http::assertSentCount(2);
    }

    public function test_normal_delivery_needs_no_operator_approval_but_rejects_unlisted_recipients(): void
    {
        config(['resident.textbee_operator_confirmed' => false]);
        $this->assertNotContains(false, app(TextBeeSms::class)->readiness());
        $this->reject(fn () => app(ResidentSms::class)->send($this->db, $this->reference(), '+639170000002', '123456'), 503);
        Http::assertNothingSent();
        $this->response(['data' => ['successCount' => 1, 'failureCount' => 0]]);
        app(ResidentSms::class)->send($this->db, $this->reference(), self::PHONE, '123456');
        Http::assertSentCount(2);
    }

    public function test_cli_diagnostics_and_test_send_require_explicit_network_and_send_flags(): void
    {
        $this->artisan('resident:textbee-check')
            ->expectsOutputToContain('No network request')
            ->assertExitCode(0);
        $this->artisan('resident:textbee-test', ['recipient' => self::PHONE])
            ->expectsOutputToContain('Dry run only')
            ->assertExitCode(0);
        $this->artisan('resident:textbee-test', ['recipient' => self::PHONE, '--send' => true])
            ->expectsOutputToContain('Operator confirmation is required')
            ->assertExitCode(1);
        Http::assertNothingSent();
    }

    public function test_connectivity_option_performs_only_a_read_only_device_request(): void
    {
        Http::fake(['*' => Http::response($this->device(), 200)]);
        $this->artisan('resident:textbee-check', ['--connect' => true])
            ->expectsOutputToContain('authenticated_device_connected')
            ->expectsOutputToContain('GET only; no SMS')
            ->assertExitCode(0);

        Http::assertSentCount(1);
        Http::assertSent(fn (Request $request) => $request->method() === 'GET'
            && str_ends_with($request->url(), '/devices/'.self::DEVICE));
    }

    public function test_device_check_uses_revised_bounded_timeouts_without_retrying(): void
    {
        $calls = 0;
        Http::fake(function (Request $request, array $options) use (&$calls) {
            $calls++;
            $this->assertSame('GET', $request->method());
            $this->assertSame(5, $options['connect_timeout']);
            $this->assertSame(10, $options['timeout']);
            throw new ConnectionException('connection timed out');
        });
        $this->assertSame('connection_timeout', app(TextBeeSms::class)->connectivity()['reason']);
        $this->assertSame(1, $calls);
    }

    public function test_connectivity_reports_specific_provider_http_failures(): void
    {
        Http::fakeSequence()
            ->push([], 401)
            ->push([], 403)
            ->push([], 404)
            ->push([], 429)
            ->push([], 503);
        $service = app(TextBeeSms::class);

        foreach ([
            401 => 'invalid_credentials',
            403 => 'permission_denied',
            404 => 'device_not_found',
            429 => 'provider_rate_limited',
            503 => 'provider_unavailable',
        ] as $status => $reason) {
            $this->assertSame(
                ['ready' => false, 'reason' => $reason, 'httpStatus' => $status],
                $service->connectivity()
            );
        }

        Http::assertSentCount(5);
    }

    public function test_connectivity_distinguishes_dns_failure(): void
    {
        Http::fake(['*' => Http::failedConnection()]);
        $this->assertSame('dns_resolution_failure', app(TextBeeSms::class)->connectivity()['reason']);
    }

    public function test_connectivity_distinguishes_offline_and_stale_heartbeat(): void
    {
        $stale = $this->device();
        $stale['data']['lastHeartbeat'] = now()->subMinutes(40)->toIso8601String();
        Http::fakeSequence()
            ->push($this->device(false), 200)
            ->push($stale, 200);

        $this->assertSame('device_offline', app(TextBeeSms::class)->connectivity()['reason']);
        $this->assertSame('heartbeat_outdated', app(TextBeeSms::class)->connectivity()['reason']);
    }

    public function test_unavailable_device_is_diagnostic_only_and_reserves_the_attempt(): void
    {
        Http::fakeSequence()->push($this->device(false), 200);
        $this->reject(fn () => app(TextBeeSms::class)->testSend($this->db, self::PHONE), 503);

        Http::assertSentCount(1);
        $this->assertSame('device_offline', $this->db->query('SELECT outcome FROM textbee_attempts')->fetchColumn());
    }

    public function test_uncertain_submission_is_not_automatically_retried(): void
    {
        Http::fakeSequence()->push($this->device(), 200)->pushResponse(Http::failedConnection());
        $reference = $this->reference();
        $this->reject(fn () => app(TextBeeSms::class)->send($this->db, $reference, self::PHONE, '123456'), 503);
        $this->reject(fn () => app(TextBeeSms::class)->send($this->db, $reference, self::PHONE, '123456'), 409);

        Http::assertSentCount(2);
        $this->assertSame('submission_unknown', $this->db->query('SELECT outcome FROM textbee_attempts')->fetchColumn());
    }

    public function test_hourly_and_daily_budgets_fail_before_network(): void
    {
        $this->db->prepare("INSERT INTO textbee_attempts(reference,created_at,outcome) VALUES(?,?,'submission_unknown')")->execute([$this->reference(), time()]);
        config(['resident.textbee_hourly_budget' => 1]);
        $this->reject(fn () => app(TextBeeSms::class)->send($this->db, $this->reference(), self::PHONE, '123456'), 429);
        $this->db->exec('UPDATE textbee_attempts SET created_at=created_at-4000');
        config(['resident.textbee_hourly_budget' => 5, 'resident.textbee_daily_budget' => 1]);
        $this->reject(fn () => app(TextBeeSms::class)->send($this->db, $this->reference(), self::PHONE, '123456'), 429);
        Http::assertNothingSent();
    }

    public function test_startup_configuration_refuses_mock_missing_credentials_and_invalid_budget(): void
    {
        config(['resident.sms_require_real' => true]);
        $this->artisan('resident:sms-config')->assertExitCode(0);
        config(['resident.textbee_key' => '']);
        $this->artisan('resident:sms-config')->assertExitCode(1);
        config(['resident.textbee_key' => 'test-key', 'resident.textbee_daily_budget' => 0]);
        $this->artisan('resident:sms-config')->assertExitCode(1);
        config(['resident.textbee_daily_budget' => 5, 'resident.sms_driver' => 'mock']);
        $this->artisan('resident:sms-config')->assertExitCode(1);
        Http::assertNothingSent();
    }

    public function test_textbee_migration_is_additive_and_preserves_resident_and_transaction_rows(): void
    {
        $file = tempnam(sys_get_temp_dir(), 'textbee-migration-');
        $db = new PDO('sqlite:'.$file, options: [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        $db->exec(file_get_contents(__DIR__.'/../schema.sql').file_get_contents(__DIR__.'/../mobile-schema.sql'));
        $db->exec("INSERT INTO residents(id,name,email,password,status,created_at,mobile,mobile_verified_at) VALUES('resident-id','Example','example@test.invalid','hash','active','2026-01-01','+639170000001','2026-01-01')");
        $db->exec("INSERT INTO transactions VALUES('transaction-id','device','session','resident-id','operation','event','fingerprint',22.5,1,'confirmed',7,'receipt')");
        $residents = $db->query('SELECT * FROM residents')->fetchAll(PDO::FETCH_ASSOC);
        $transactions = $db->query('SELECT * FROM transactions')->fetchAll(PDO::FETCH_ASSOC);
        config(['resident.enabled' => true, 'resident.database' => $file]);

        $this->artisan('resident:migrate-textbee')->assertSuccessful();
        $this->artisan('resident:migrate-textbee')->assertSuccessful();

        $this->assertSame($residents, $db->query('SELECT * FROM residents')->fetchAll(PDO::FETCH_ASSOC));
        $this->assertSame($transactions, $db->query('SELECT * FROM transactions')->fetchAll(PDO::FETCH_ASSOC));
        $this->assertSame(0, (int) $db->query('SELECT COUNT(*) FROM textbee_attempts')->fetchColumn());
    }
}
