<?php

use App\Services\CentralClient;
use App\Services\CentralFailure;
use App\Services\ResidentAuthority;
use App\Services\ResidentOtp;
use App\Services\TwilioSms;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Testing\TestCase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class PrototypeIntegrationTest extends TestCase
{
    private string $device;

    private string $token;

    public function createApplication()
    {
        $app = require __DIR__.'/../bootstrap.php';
        $app->make(Kernel::class)->bootstrap();

        return $app;
    }

    protected function setUp(): void
    {
        parent::setUp();
        $file = tempnam(sys_get_temp_dir(), 'prototype-');
        (new PDO('sqlite:'.$file))->exec(file_get_contents(__DIR__.'/../schema.sql').file_get_contents(__DIR__.'/../mobile-schema.sql'));
        config(['resident.allow_loopback_links' => true, 'resident.enabled' => true, 'resident.database' => $file, 'resident.origin' => 'https://residents.example.test', 'resident.remote_device_api' => true, 'cache.default' => 'array']);
        $this->device = (string) Str::uuid();
        $this->token = str_repeat('t', 64);
        app(ResidentAuthority::class)->registerDevice($this->device, $this->token);
    }

    private function credentials(): array
    {
        return ['Authorization' => 'Bearer '.$this->token, 'X-Device-Id' => $this->device];
    }

    public function test_private_registration_transport_is_loopback_only_and_does_not_enable_sync(): void
    {
        $file = tempnam(sys_get_temp_dir(), 'registration-token-');
        file_put_contents($file, $this->token);
        config(['central.enabled' => false, 'central.registration_enabled' => true, 'central.driver' => 'resident-loopback', 'central.url' => 'http://127.0.0.1:8002/device-api', 'central.device_id' => $this->device, 'central.token_file' => $file]);
        Http::preventStrayRequests();
        Http::fake(['http://127.0.0.1:8002/device-api/registration/otp/request' => Http::response(['challengeId' => (string) Str::uuid(), 'expiresIn' => 300, 'resendAfter' => 60])]);
        $result = app(CentralClient::class)->request($this->device, '/registration/otp/request', ['registrationId' => (string) Str::uuid(), 'name' => 'Resident', 'mobile' => '09170000008']);
        $this->assertSame(300, $result['expiresIn']);
        Http::assertSent(fn ($r) => $r->hasHeader('Authorization', 'Bearer '.$this->token) && $r->hasHeader('X-Device-Id', $this->device));
        foreach (['/transactions', '/links'] as $path) {
            try {
                app(CentralClient::class)->request($this->device, $path, []);
                $this->fail('Registration opt-in must not enable transaction or link transport.');
            } catch (CentralFailure $e) {
                $this->assertSame('central_disabled', $e->reason);
            }
        }
        foreach (['http://localhost:8002/device-api', 'http://192.168.1.2:8002/device-api', 'http://127.0.0.1:8002/device-api?redirect=1'] as $url) {
            config(['central.url' => $url]);
            try {
                app(CentralClient::class)->request($this->device, '/registration/otp/request', []);
                $this->fail('Registration transport must reject a noncanonical loopback URL.');
            } catch (CentralFailure $e) {
                $this->assertSame('invalid_central_configuration', $e->reason);
            }
        }
        Http::assertSentCount(1);
    }

    public function test_kiosk_registration_reuses_otp_without_signing_in_the_shared_kiosk(): void
    {
        config(['resident.sms_driver' => 'mock']);
        $registration = (string) Str::uuid();
        $body = ['registrationId' => $registration, 'password' => 'A private river phrase 83', 'password_confirmation' => 'A private river phrase 83', 'name' => 'Kiosk Resident', 'mobile' => '09170000008'];
        $this->postJson('/device-api/registration/otp/request', $body)->assertUnauthorized();
        $this->postJson('/device-api/registration/otp/request', $body + ['purpose' => 'login'], $this->credentials())->assertUnprocessable();
        $request = $this->postJson('/device-api/registration/otp/request', $body, $this->credentials())->assertOk()->json();
        $verify = ['registrationId' => $registration, 'challengeId' => $request['challengeId'], 'code' => app(ResidentOtp::class)->mockCode($request['challengeId'])];
        $this->postJson('/device-api/registration/otp/verify', array_replace($verify, ['registrationId' => (string) Str::uuid()]), $this->credentials())->assertUnprocessable();
        $this->postJson('/device-api/registration/otp/verify', array_replace($verify, ['code' => '000000']), $this->credentials())->assertUnprocessable();
        $this->postJson('/device-api/registration/otp/verify', $verify, $this->credentials())->assertExactJson(['created' => true, 'status' => 'pending'])->assertCookieMissing(config('session.cookie'));
        $this->postJson('/device-api/registration/otp/verify', $verify, $this->credentials())->assertUnprocessable();
        $this->getJson('/resident-api/session')->assertOk()->assertJsonPath('resident', null);
        $db = new PDO('sqlite:'.config('resident.database'));
        $this->assertSame('pending', $db->query("SELECT status FROM residents WHERE mobile='+639170000008'")->fetchColumn());
        $this->assertSame(0, (int) $db->query('SELECT COUNT(*) FROM transactions')->fetchColumn());
    }

    public function test_qr_regeneration_keeps_session_and_revokes_previous_code(): void
    {
        $authority = app(ResidentAuthority::class);
        $session = (string) Str::uuid();
        $first = $authority->createLink($this->device, (string) Str::uuid(), $session);
        $second = $authority->createLink($this->device, (string) Str::uuid(), $session);
        $this->assertSame($session, $second['sessionId']);
        $this->assertNotSame($first['id'], $second['id']);
        $this->assertNotSame($first['url'], $second['url']);
        $this->assertSame('cancelled', $authority->link($this->device, $first['id'])['status']);
        $this->assertSame('pending', $authority->link($this->device, $second['id'])['status']);
    }

    public function test_phone_qr_rejects_loopback_without_explicit_test_configuration(): void
    {
        config(['resident.allow_loopback_links' => false, 'resident.origin' => 'http://127.0.0.1:5174']);
        $this->postJson('/device-api/links', [], $this->credentials() + ['Idempotency-Key' => (string) Str::uuid()])->assertStatus(503);
        config(['resident.origin' => 'https://localhost']);
        $this->postJson('/device-api/links', [], $this->credentials() + ['Idempotency-Key' => (string) Str::uuid()])->assertStatus(503);
    }

    public function test_link_schema_upgrade_preserves_existing_links_and_is_repeatable(): void
    {
        $db = new PDO('sqlite:'.config('resident.database'));
        $db->exec('DROP TABLE links');
        $db->exec('CREATE TABLE links (id TEXT PRIMARY KEY, device_id TEXT NOT NULL, session_id TEXT UNIQUE NOT NULL, token_hash TEXT UNIQUE NOT NULL, resident_id TEXT, status TEXT NOT NULL, expires_at INTEGER NOT NULL, activated_at INTEGER, admission_until INTEGER)');
        $first = app(ResidentAuthority::class)->createLink($this->device);
        $this->artisan('resident:upgrade-links')->assertSuccessful();
        $this->artisan('resident:upgrade-links')->assertSuccessful();
        $this->assertSame('pending', app(ResidentAuthority::class)->link($this->device, $first['id'])['status']);
        $second = app(ResidentAuthority::class)->createLink($this->device, null, $first['sessionId']);
        $this->assertSame($first['sessionId'], $second['sessionId']);
        $this->assertSame(2, (int) $db->query('SELECT COUNT(*) FROM links')->fetchColumn());
        $this->assertSame(0, (int) $db->query('SELECT COUNT(*) FROM transactions')->fetchColumn());
    }

    public function test_remote_link_is_device_authorized_https_and_retry_safe(): void
    {
        $this->postJson('/device-api/links', [])->assertUnauthorized();
        $headers = [...$this->credentials(), 'Idempotency-Key' => (string) Str::uuid()];
        $this->postJson('/device-api/links', [], $headers + ['Origin' => 'https://residents.example.test'])->assertForbidden();
        $link = $this->postJson('/device-api/links', [], $headers)->assertOk()->json();
        $this->assertStringStartsWith('https://residents.example.test/link#token=', $link['url']);
        $this->postJson('/device-api/links', [], $headers)->assertExactJson($link);
        $this->getJson('/device-api/links/'.$link['id'], $this->credentials())->assertOk()->assertJsonPath('status', 'pending');
        $other = (string) Str::uuid();
        app(ResidentAuthority::class)->registerDevice($other, $this->token.'2');
        $this->getJson('/device-api/links/'.$link['id'], ['Authorization' => 'Bearer '.$this->token.'2', 'X-Device-Id' => $other])->assertNotFound();
        $this->postJson('/device-api/events', [], $headers)->assertNotFound();
        config(['resident.remote_device_api' => false]);
        $this->getJson('/device-api/readiness', $this->credentials())->assertStatus(503);
    }

    public function test_remote_activation_and_pending_confirmation_preserve_existing_ledger_rules(): void
    {
        $a = app(ResidentAuthority::class);
        $resident = $a->register('Resident', 'remote@example.test', 'test-password-123');
        $a->approve($resident['email']);
        $link = $a->createLink($this->device);
        $a->claim($resident['id'], substr($link['url'], strpos($link['url'], '#token=') + 7));
        $this->postJson('/device-api/links/'.$link['id'].'/activate', [], $this->credentials())->assertOk()->assertJsonPath('status', 'active');
        $id = (string) Str::uuid();
        $body = ['schemaVersion' => 'central-proposal-1', 'source' => 'mock-kiosk', 'deviceId' => $this->device, 'transactionId' => $id, 'sessionId' => $link['sessionId'], 'operationId' => (string) Str::uuid(), 'eventId' => (string) Str::uuid(), 'residentRef' => 'resident:'.$resident['id'], 'weightGrams' => 22.5, 'occurredAt' => (int) (microtime(true) * 1000), 'eligibility' => 'accepted', 'physicalConfirmed' => true];
        $headers = $this->credentials() + ['Idempotency-Key' => $id];
        config(['resident.confirmation' => 'pending']);
        $this->postJson('/device-api/transactions', $body, $headers)->assertStatus(202);
        config(['resident.confirmation' => 'confirm', 'resident.points_per_bottle' => 7]);
        $receipt = $this->postJson('/device-api/transactions', $body, $headers)->assertOk()->assertJsonPath('source', 'mock-central')->json();
        $this->postJson('/device-api/transactions', $body, $headers)->assertExactJson($receipt);
        $this->assertSame(7, $a->dashboard($resident['id'])['balance']);
        $this->postJson('/device-api/transactions', [...$body, 'source' => 'real-hardware'], $headers)->assertStatus(422);
    }

    public function test_outbound_client_uses_https_server_credentials_without_browser_cookie(): void
    {
        $file = tempnam(sys_get_temp_dir(), 'device-key-');
        file_put_contents($file, $this->token);
        config(['central.enabled' => true, 'central.driver' => 'resident-https-mock', 'central.device_id' => $this->device, 'central.token_file' => $file, 'central.url' => 'https://residents.example.test/device-api']);
        Http::fake(['https://residents.example.test/device-api/readiness' => Http::response(['schemaVersion' => 'central-proposal-1', 'source' => 'mock-central', 'deviceId' => $this->device, 'ready' => true])]);
        app(CentralClient::class)->ready($this->device);
        Http::assertSent(fn ($r) => $r->hasHeader('Authorization', 'Bearer '.$this->token) && $r->hasHeader('X-Device-Id', $this->device) && ! $r->hasHeader('Cookie'));
    }

    public function test_twilio_defaults_and_recipient_allowlist_prevent_any_send(): void
    {
        Http::preventStrayRequests();
        $s = app(TwilioSms::class);
        $this->assertFalse($s->readiness()['enabled']);
        try {
            $s->send('id', '+639170000001', '123456');
            $this->fail('Send must be locked');
        } catch (HttpExceptionInterface $e) {
            $this->assertSame(503, $e->getStatusCode());
        }
        Http::assertNothingSent();
    }

    public function test_twilio_acceptance_rejection_and_timeout_are_distinct_from_delivery(): void
    {
        $this->app['env'] = 'local';
        config(['resident.sms_real_enabled' => true, 'resident.sms_operator_approved' => true, 'resident.twilio_account' => 'AC'.str_repeat('a', 32), 'resident.twilio_token' => str_repeat('s', 32), 'resident.twilio_service' => 'MG'.str_repeat('b', 32), 'resident.sms_test_recipient' => '+639170000001']);
        Http::fake(['*' => Http::sequence()->push(['sid' => 'SM'.str_repeat('c', 32), 'status' => 'queued', 'error_code' => null], 201)->push(['status' => 'failed', 'error_code' => 21614], 400)->pushResponse(Http::failedConnection())]);
        $s = app(TwilioSms::class);
        $s->send('challenge', '+639170000001', '123456');
        foreach (['+639170000002', '+639170000001', '+639170000001'] as $phone) {
            try {
                $s->send('challenge', $phone, '123456');
                $this->fail('Expected failure');
            } catch (HttpExceptionInterface $e) {
                $this->assertSame(503, $e->getStatusCode());
            }
        }
        Http::assertSentCount(3);
        Http::assertSent(fn ($r) => $r->url() === 'https://api.twilio.com/2010-04-01/Accounts/AC'.str_repeat('a', 32).'/Messages.json' && $r['ValidityPeriod'] === 300 && $r['To'] === '+639170000001');
    }
}
