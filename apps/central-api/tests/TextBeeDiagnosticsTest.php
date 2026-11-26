<?php

use App\Services\TextBeeDiagnostics;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Testing\TestCase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

class TextBeeDiagnosticsTest extends TestCase
{
    private PDO $db;

    private string $file;

    private const DEVICE = '507f1f77bcf86cd799439011';

    private const BATCH = '507f1f77bcf86cd799439012';

    private const REF = '5a915ad3-197a-4353-85a6-d7508aa02135';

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
        $this->file = tempnam(sys_get_temp_dir(), 'diagnostic-');
        $this->db = new PDO('sqlite:'.$this->file);
        $this->db->exec(file_get_contents(__DIR__.'/../textbee-schema.sql'));
        $this->db->exec('CREATE TABLE otp_challenges (id TEXT, phone TEXT, expires_at INTEGER, state TEXT)');
        $this->db->prepare('INSERT INTO otp_challenges VALUES (?,?,?,?)')->execute([self::REF, '+639170000001', time() - 60, 'replaced']);
        $this->db->prepare('INSERT INTO textbee_attempts (reference,created_at,outcome,http_status,batch_id) VALUES (?,?,?,?,?)')->execute([self::REF, time() - 360, 'queued', 200, self::BATCH]);
        config(['resident.database' => $this->file, 'resident.sms_driver' => 'mock', 'resident.sms_real_enabled' => false, 'resident.textbee_key' => 'private-test-key', 'resident.textbee_device' => self::DEVICE, 'resident.textbee_recipients' => '+639170000002', 'resident.textbee_hourly_budget' => 1, 'resident.textbee_daily_budget' => 1]);
        Http::preventStrayRequests();
    }

    protected function tearDown(): void
    {
        unset($this->db);
        @unlink($this->file);
        parent::tearDown();
    }

    public function test_local_inspection_and_cli_never_send_or_change_records(): void
    {
        $before = file_get_contents($this->file);
        $r = app(TextBeeDiagnostics::class)->inspect($this->db);
        $this->assertTrue($r['otpExpired']);
        $this->assertFalse($r['currentlyAllowlisted']);
        $this->assertSame(0, $r['budgets']['daily']['remaining']);
        $this->assertSame('***0001', $r['recipientMasked']);
        $this->artisan('resident:textbee-status')->assertSuccessful();
        Http::assertNothingSent();
        $this->assertSame($before, file_get_contents($this->file));
    }

    private function fake(array $message, string $batchStatus = 'failed'): void
    {
        Http::fake([
            '*/sms-batch/*' => Http::response(['data' => ['batch' => ['_id' => self::BATCH, 'status' => $batchStatus], 'messages' => [$message]]]),
            '*/devices/'.self::DEVICE => Http::response(['data' => ['_id' => self::DEVICE, 'enabled' => true]]),
        ]);
    }

    public function test_failed_phone_attempt_is_sanitized_and_get_only(): void
    {
        $before = file_get_contents($this->file);
        $this->fake(['status' => 'failed', 'recipient' => '+639170000001', 'errorCode' => '111', 'message' => 'OTP 123456 private-test-key', 'errorMessage' => 'OTP 123456', 'pushReceivedAt' => '2026-11-09T12:04:35.674Z', 'simUsed' => ['subscriptionId' => 2, 'slotIndex' => 0]]);
        $r = app(TextBeeDiagnostics::class)->inspect($this->db, self::REF, true);
        $m = $r['provider']['messages'][0];
        $this->assertSame('failed', $m['status']);
        $this->assertSame('RIL_MODEM_ERR', $m['error']['name']);
        $this->assertTrue($m['phoneReceiptEvidence']);
        $this->assertTrue($m['matchesOriginalRecipient']);
        foreach (['123456', 'private-test-key', '+639170000001', 'errorMessage'] as $secret) {
            $this->assertStringNotContainsString($secret, json_encode($r));
        }
        Http::assertSentCount(2);
        Http::assertSent(fn ($request) => $request->method() === 'GET' && $request->hasHeader('x-api-key', 'private-test-key'));
        foreach (Http::recorded() as [$request]) {
            $this->assertSame('GET', $request->method());
        }
        $this->assertSame($before, file_get_contents($this->file));
    }

    public function test_completed_batch_and_dispatch_timestamp_do_not_prove_delivery(): void
    {
        $this->fake(['status' => 'sent', 'dispatchedAt' => '2026-11-09T12:04:35Z'], 'completed');
        $r = app(TextBeeDiagnostics::class)->inspect($this->db, null, true);
        $this->assertSame('sent', $r['provider']['messages'][0]['status']);
        $this->assertFalse($r['provider']['messages'][0]['phoneReceiptEvidence']);
        $this->assertNull($r['provider']['messages'][0]['timestamps']['deliveredAt']);
    }

    public function test_provider_failures_are_unknown_and_never_retried(): void
    {
        foreach ([401, 403, 404, 429, 500, 302] as $status) {
            Http::fake(['*' => Http::response(['message' => 'secret OTP 123456'], $status)]);
            $r = app(TextBeeDiagnostics::class)->inspect($this->db, null, true);
            $this->assertSame('unknown', $r['providerStatus']);
            $this->assertStringNotContainsString('123456', json_encode($r));
            Http::assertSentCount(2);
        }
    }

    public function test_mismatched_batch_is_rejected(): void
    {
        Http::fake(['*' => Http::response(['data' => ['batch' => ['_id' => self::DEVICE], 'messages' => []]])]);
        $r = app(TextBeeDiagnostics::class)->inspect($this->db, null, true);
        $this->assertSame('invalid_response', $r['provider']['reason']);
    }

    public function test_connection_failure_and_missing_batch_never_send(): void
    {
        Http::fake(fn () => throw new ConnectionException('private-test-key 123456'));
        $r = app(TextBeeDiagnostics::class)->inspect($this->db, null, true);
        $this->assertSame('connection_unavailable', $r['provider']['reason']);
        $this->assertStringNotContainsString('private-test-key', json_encode($r));
    }

    public function test_missing_batch_only_checks_device(): void
    {
        $this->db->exec('UPDATE textbee_attempts SET batch_id=NULL');
        Http::fake(['*' => Http::response(['data' => ['_id' => self::DEVICE]])]);
        $r = app(TextBeeDiagnostics::class)->inspect($this->db, null, true);
        $this->assertSame('missing_batch_id', $r['provider']['reason']);
        Http::assertSentCount(1);
        Http::assertSent(fn ($request) => $request->method() === 'GET' && str_ends_with($request->url(), '/devices/'.self::DEVICE));
    }

    public function test_production_cli_is_denied_without_network(): void
    {
        $this->app['env'] = 'production';
        $this->artisan('resident:textbee-status', ['--connect' => true])->assertFailed();
        Http::assertNothingSent();
    }
}
