<?php

use App\Services\CentralFailure;
use App\Services\ResidentAuthority;
use App\Services\ResidentOtp;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Testing\TestCase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class ResidentApiTest extends TestCase
{
    private string $file;

    public function createApplication()
    {
        $app = require __DIR__.'/../bootstrap.php';
        $app->make(Kernel::class)->bootstrap();

        return $app;
    }

    protected function setUp(): void
    {
        parent::setUp();
        $this->file = tempnam(sys_get_temp_dir(), 'resident-');
        (new PDO('sqlite:'.$this->file))->exec(file_get_contents(__DIR__.'/../schema.sql').file_get_contents(__DIR__.'/../mobile-schema.sql'));
        config(['resident.allow_loopback_links' => true, 'resident.enabled' => true, 'resident.database' => $this->file, 'resident.origin' => 'http://127.0.0.1:5174', 'resident.confirmation' => 'pending', 'resident.points_per_bottle' => null, 'session.driver' => 'array', 'cache.default' => 'array']);
        $this->withCredentials();
        $this->withHeader('Origin', 'http://127.0.0.1:5174');
    }

    // Isolated temporary databases are retained until OS temp cleanup. Windows may retain
    // controller/exception PDO handles until process exit; do not unlink an open WAL store.
    private function register(string $email = 'resident@example.test'): array
    {
        $phone = $email === 'resident@example.test' ? '09170000001' : '09170000002';
        $this->postJson('/resident-api/logout', [])->assertOk();
        $this->withCookie(config('session.cookie'), app('session')->getId());
        $id = $this->postJson('/resident-api/otp/request', ['purpose' => 'register', 'password' => 'A private river phrase 83', 'password_confirmation' => 'A private river phrase 83', 'name' => 'Resident Example', 'mobile' => $phone])->assertOk()->json('challengeId');
        $this->withCookie(config('session.cookie'), app('session')->getId());

        $this->postJson('/resident-api/otp/verify', ['challengeId' => $id, 'code' => app(ResidentOtp::class)->mockCode($id)])->assertOk()->assertJsonPath('registered', true);
        $this->withCookie(config('session.cookie'), app('session')->getId());

        return $this->postJson('/resident-api/login', ['mobile' => $phone, 'password' => 'A private river phrase 83', 'remember' => false])->assertOk()->json('resident');
    }

    public function test_production_requires_explicit_capstone_mode_and_debug_off(): void
    {
        $this->app->instance('env', 'production');
        config(['resident.capstone_hosting' => false, 'app.debug' => false]);
        $this->getJson('/resident-api/session')->assertStatus(503);
        config(['resident.capstone_hosting' => true]);
        $this->getJson('/resident-api/session')->assertOk();
        config(['app.debug' => true]);
        $this->getJson('/resident-api/session')->assertStatus(503);
    }

    public function test_passwordless_login_is_disabled(): void
    {
        Http::preventStrayRequests();
        $this->postJson('/resident-api/otp/request', ['purpose' => 'login', 'mobile' => '09170000001'])->assertStatus(422);
        Http::assertNothingSent();
    }

    public function test_tunnel_origin_change_rejects_old_qr_without_rewriting_existing_records(): void
    {
        $resident = $this->register();
        $authority = app(ResidentAuthority::class);
        $authority->approve($resident['mobile']);
        $device = (string) Str::uuid();
        $authority->registerDevice($device, str_repeat('a', 64));
        config(['resident.origin' => 'https://old-portal.example.org']);
        $request = (string) Str::uuid();
        $old = $authority->createLink($device, $request);
        $db = new PDO('sqlite:'.$this->file);
        $q = $db->prepare('UPDATE links SET expires_at=expires_at-2 WHERE id=?');
        $q->execute([$old['id']]);
        config(['resident.origin' => 'https://new-portal.example.org', 'resident.link_not_before' => time()]);
        $this->reject(fn () => $authority->claim($resident['id'], substr($old['url'], strpos($old['url'], '#token=') + 7)), 410);
        $this->assertSame('pending', $db->query('SELECT status FROM links')->fetchColumn());
        $this->reject(fn () => $authority->createLink($device, $request), 409);
        $fresh = $authority->createLink($device, (string) Str::uuid());
        $this->assertStringStartsWith('https://new-portal.example.org/link#token=', $fresh['url']);
        $this->assertSame('linked', $authority->claim($resident['id'], substr($fresh['url'], strpos($fresh['url'], '#token=') + 7))['status']);
    }

    public function test_registration_pending_profile_whitelist_logout_and_login(): void
    {
        $r = $this->register();
        $this->assertSame('pending', $r['status']);
        $this->getJson('/resident-api/dashboard')->assertOk()->assertJsonPath('balance', 0)->assertJsonPath('rewards', [])->assertJsonPath('redemptionEnabled', false);
        $this->patchJson('/resident-api/profile', ['name' => 'New Name', 'points' => 9000])->assertStatus(422);
        $this->patchJson('/resident-api/profile', ['name' => 'New Name'])->assertOk()->assertJsonPath('resident.name', 'New Name');
        $this->postJson('/resident-api/redemptions', ['rewardId' => 'invented', 'points' => 0])->assertStatus(409);
        $this->postJson('/resident-api/logout', [])->assertOk();
        $this->getJson('/resident-api/dashboard')->assertUnauthorized();
        $this->withCookie(config('session.cookie'), app('session')->getId());
        $this->postJson('/resident-api/login', ['mobile' => $r['mobile'], 'password' => 'wrong'])->assertStatus(422);
        $this->postJson('/resident-api/login', ['mobile' => $r['mobile'], 'password' => 'A private river phrase 83'])->assertOk();
        $this->getJson('/resident-api/dashboard')->assertOk();
    }

    public function test_public_routes_never_register_machine_functions_and_fail_closed(): void
    {
        foreach (['/api/v1/events', '/local-api/events', '/resident-api/transactions', '/api/v1/links', '/gateway/status'] as $path) {
            $this->postJson($path, [])->assertNotFound();
        }
        $this->getJson('/resident-api/dashboard')->assertUnauthorized();
        $this->withCredentials();
        $this->withHeader('Origin', 'https://attacker.invalid')->postJson('/resident-api/otp/request', ['purpose' => 'login', 'mobile' => '09170000009'])->assertForbidden();
        config(['resident.enabled' => false]);
        $this->getJson('/resident-api/session')->assertStatus(503);
    }

    public function test_qr_expiry_replay_ownership_and_pending_identity(): void
    {
        $a = app(ResidentAuthority::class);
        $r = $this->register();
        $device = (string) Str::uuid();
        $a->registerDevice($device, str_repeat('a', 64));
        $link = $a->createLink($device);
        $token = substr($link['url'], strpos($link['url'], '#token=') + 7);
        $this->postJson('/resident-api/links/claim', ['token' => $token])->assertForbidden();
        $a->approve($r['mobile']);
        $this->postJson('/resident-api/links/claim', ['token' => $token])->assertOk();
        $this->postJson('/resident-api/links/claim', ['token' => $token])->assertStatus(410);
        $this->reject(fn () => $a->link((string) Str::uuid(), $link['id']), 404);
        $fresh = $a->createLink($device);
        $expiredToken = substr($fresh['url'], strpos($fresh['url'], '#token=') + 7);
        (new PDO('sqlite:'.$this->file))->exec('UPDATE links SET expires_at=0');
        $this->postJson('/resident-api/links/claim', ['token' => $expiredToken])->assertStatus(410);
        $cancel = $a->createLink($device);
        $a->cancelLink($device, $cancel['id']);
        $this->reject(fn () => $a->link($device, $cancel['id'], true), 409);
        $this->reject(fn () => $a->authorizeDevice($device, 'wrong'), 401);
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

    public function test_usb_claims_cannot_award_points_and_historical_receipts_remain_immutable(): void
    {
        $a = app(ResidentAuthority::class);
        $r = $this->register();
        $a->approve($r['mobile']);
        $device = (string) Str::uuid();
        $a->registerDevice($device, str_repeat('a', 64));
        $link = $a->createLink($device);
        $a->claim($r['id'], substr($link['url'], strpos($link['url'], '#token=') + 7));
        $a->link($device, $link['id'], true);
        $id = (string) Str::uuid();
        $body = ['schemaVersion' => 'central-proposal-1', 'source' => 'usb-serial', 'deviceId' => $device, 'transactionId' => $id, 'sessionId' => $link['sessionId'], 'operationId' => (string) Str::uuid(), 'eventId' => (string) Str::uuid(), 'residentRef' => 'resident:'.$r['id'], 'weightGrams' => 30.0, 'occurredAt' => (int) (microtime(true) * 1000), 'eligibility' => 'accepted', 'physicalConfirmed' => true];
        foreach ([null, 0, 3, 1000000] as $rate) {
            config(['resident.approved_points_per_bottle' => $rate]);
            $this->reject(fn () => $a->submit($device, $body, $id), 409);
            $this->reject(fn () => $a->submit($device, [...$body, 'weightGrams' => 50], $id), 409);
        }
        $this->getJson('/resident-api/dashboard')->assertOk()->assertJsonPath('balance', 0)->assertJsonCount(0, 'transactions');
        // Historical immutable receipts remain replayable; no retrospective balance rewrite.
        $old = $body;
        ksort($old);
        $receipt = ['schemaVersion' => 'central-proposal-1', 'source' => 'central', 'deviceId' => $device, 'transactionId' => $id, 'residentRef' => $body['residentRef'], 'receiptId' => 'usb-'.hash('sha256', $device.':'.$id), 'accepted' => true, 'confirmedPoints' => 2];
        $db = new PDO('sqlite:'.$this->file);
        $db->prepare('INSERT INTO transactions VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')->execute([$id, $device, $body['sessionId'], $r['id'], $body['operationId'], $body['eventId'], hash('sha256', json_encode($old, JSON_PRESERVE_ZERO_FRACTION)), 30.0, $body['occurredAt'], 'confirmed', 2, json_encode($receipt)]);
        $this->assertSame($receipt, $a->submit($device, $body, $id));
        $this->getJson('/resident-api/dashboard')->assertJsonPath('balance', 2)->assertJsonCount(1, 'transactions');
    }

    public function test_pending_confirmation_idempotency_and_resident_record_isolation(): void
    {
        $a = app(ResidentAuthority::class);
        $r = $this->register();
        $a->approve($r['mobile']);
        $device = (string) Str::uuid();
        $a->registerDevice($device, str_repeat('a', 64));
        $link = $a->createLink($device);
        $a->claim($r['id'], substr($link['url'], strpos($link['url'], '#token=') + 7));
        $a->link($device, $link['id'], true);
        $id = (string) Str::uuid();
        $body = ['schemaVersion' => 'central-proposal-1', 'source' => 'mock-kiosk', 'deviceId' => $device, 'transactionId' => $id, 'sessionId' => $link['sessionId'], 'operationId' => (string) Str::uuid(), 'eventId' => (string) Str::uuid(), 'residentRef' => 'resident:'.$r['id'], 'weightGrams' => 22.5, 'occurredAt' => (int) (microtime(true) * 1000), 'eligibility' => 'accepted', 'physicalConfirmed' => true];
        $this->reject(fn () => $a->submit($device, [...$body, 'points' => 99], $id), 422);
        $this->reject(fn () => $a->submit($device, [...$body, 'sessionId' => (string) Str::uuid()], $id), 403);
        try {
            $a->submit($device, $body, $id);
            $this->fail('Pending must not return a receipt');
        } catch (CentralFailure $e) {
            $this->assertSame('central_pending', $e->reason);
        }
        $this->getJson('/resident-api/dashboard')->assertJsonPath('balance', 0)->assertJsonPath('pendingCount', 1)->assertJsonPath('transactions.0.points', null);
        config(['resident.confirmation' => 'confirm', 'resident.points_per_bottle' => 7]);
        $receipt = $a->submit($device, $body, $id);
        $this->assertSame(7, $receipt['confirmedPoints']);
        $this->assertSame($receipt, $a->submit($device, $body, $id));
        $this->reject(fn () => $a->submit($device, [...$body, 'weightGrams' => 23], $id), 409);
        $otherId = (string) Str::uuid();
        $this->reject(fn () => $a->submit($device, [...$body, 'transactionId' => $otherId], $otherId), 409);
        $this->getJson('/resident-api/dashboard')->assertJsonPath('balance', 7)->assertJsonPath('confirmedContributions', 1);
        $this->postJson('/resident-api/logout', []);
        $this->register('another@example.test');
        $this->getJson('/resident-api/transactions/'.$id)->assertNotFound();
        $this->getJson('/resident-api/dashboard')->assertJsonPath('balance', 0)->assertJsonPath('transactions', []);
    }

    public function test_login_throttling(): void
    {
        for ($i = 0; $i < 10; $i++) {
            $this->postJson('/resident-api/otp/request', ['purpose' => 'login', 'mobile' => 'invalid'])->assertStatus(422);
        }
        $this->postJson('/resident-api/otp/request', ['purpose' => 'login', 'mobile' => 'invalid'])->assertStatus(429);
    }
}
