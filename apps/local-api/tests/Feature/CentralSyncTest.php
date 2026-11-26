<?php

namespace Tests\Feature;

use App\Services\CentralClient;
use App\Services\CentralFailure;
use App\Services\CentralSyncWorker;
use App\Services\MockCentralAuthority;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

class CentralSyncTest extends TestCase
{
    use RefreshDatabase;

    public function test_private_resident_loopback_requires_opt_in_and_cannot_forward_unknown_routes(): void
    {
        config(['central.enabled' => true, 'central.driver' => 'resident-loopback', 'central.url' => 'http://127.0.0.1:8003/device-api', 'central.resident_loopback_enabled' => false]);
        Http::preventStrayRequests();
        Http::fake(['http://127.0.0.1:8003/device-api/readiness' => Http::response(['ready' => true])]);
        try {
            app(CentralClient::class)->request($this->device, '/readiness');
            $this->fail('Explicit opt-in required');
        } catch (CentralFailure $e) {
            $this->assertSame('invalid_central_configuration', $e->reason);
        }
        Http::assertNothingSent();
        config(['central.resident_loopback_enabled' => true]);
        $this->assertTrue(app(CentralClient::class)->request($this->device, '/readiness')['ready']);
        Http::assertSentCount(1);
        try {
            app(CentralClient::class)->request($this->device, '/hardware/open');
            $this->fail('Unknown path must not be forwarded');
        } catch (CentralFailure $e) {
            $this->assertSame('invalid_central_configuration', $e->reason);
        }
        Http::assertSentCount(1);
    }

    public function test_local_commit_failure_preserves_receipt_for_explicit_reconciliation(): void
    {
        $id = $this->deposit();
        DB::unprepared("CREATE TRIGGER fail_confirmation BEFORE UPDATE OF confirmed_points ON local_transactions WHEN NEW.confirmed_points IS NOT NULL BEGIN SELECT RAISE(ABORT, 'simulated local commit failure'); END");
        $this->assertSame(0, app(CentralSyncWorker::class)->run($this->device));
        $this->assertDatabaseHas('local_transactions', ['id' => $id, 'confirmed_points' => null, 'sync_status' => 'blocked']);
        $this->assertDatabaseHas('sync_outbox', ['status' => 'blocked', 'processed_at' => null]);
        DB::unprepared('DROP TRIGGER fail_confirmation');
        $this->artisan('smartcycle:sync-resume', ['transaction' => $id])->assertSuccessful();
        $this->assertSame(1, app(CentralSyncWorker::class)->run($this->device));
        $this->assertSame(127, app(CentralClient::class)->identify($this->device, 'DEMO-001')['confirmedPoints']);
    }

    public function test_authority_rejects_unconfirmed_deposit_and_frontend_points(): void
    {
        $this->deposit();
        config(['central.mock_mode' => 'offline']);
        app(CentralSyncWorker::class)->run($this->device);
        $body = json_decode(DB::table('sync_outbox')->first()->payload, true);
        config(['central.mock_mode' => 'confirm']);
        foreach ([['physicalConfirmed' => false], ['eligibility' => 'rejected'], ['confirmedPoints' => 9000]] as $changes) {
            try {
                app(CentralClient::class)->submit($this->device, [...$body, ...$changes]);
                $this->fail('Invalid physical claim or points accepted');
            } catch (CentralFailure $e) {
                $this->assertSame('invalid_submission', $e->reason);
            }
        }
        $this->assertSame(120, app(CentralClient::class)->identify($this->device, 'DEMO-001')['confirmedPoints']);
    }

    public function test_authority_rate_is_independent_of_missing_local_demo_rate(): void
    {
        config(['kiosk.demo_points_per_bottle' => null]);
        $id = $this->deposit();
        $this->assertDatabaseHas('local_transactions', ['id' => $id, 'proposed_points' => null, 'confirmed_points' => null]);
        $this->assertSame(1, app(CentralSyncWorker::class)->run($this->device));
        $this->assertDatabaseHas('local_transactions', ['id' => $id, 'confirmed_points' => 7]);
    }

    private string $device;

    private string $tokenFile;

    private string $authorityFile;

    private array $snapshot;

    protected function setUp(): void
    {
        parent::setUp();
        $this->device = (string) Str::uuid();
        $this->tokenFile = tempnam(sys_get_temp_dir(), 'sct');
        file_put_contents($this->tokenFile, str_repeat('x', 64));
        $this->authorityFile = tempnam(sys_get_temp_dir(), 'sca');
        config(['kiosk.simulation_enabled' => true, 'kiosk.demo_points_per_bottle' => 2, 'central.enabled' => true, 'central.driver' => 'mock', 'central.device_id' => $this->device, 'central.token_file' => $this->tokenFile, 'central.mock_database' => $this->authorityFile, 'central.mock_mode' => 'confirm', 'central.demo_points' => 7]);
        DB::table('devices')->insert(['id' => $this->device, 'name' => 'sync-test', 'token_hash' => hash('sha256', 'local-secret'), 'enabled' => true]);
        app(MockCentralAuthority::class)->register($this->device, str_repeat('x', 64));
        $this->withHeader('Authorization', 'Bearer local-secret');
    }

    protected function tearDown(): void
    {
        parent::tearDown();
        foreach ([$this->tokenFile, $this->authorityFile, $this->authorityFile.'-wal', $this->authorityFile.'-shm'] as $file) {
            if (is_file($file)) {
                unlink($file);
            }
        }
    }

    private function writeRequest(string $path, array $body)
    {
        return $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1'.$path, $body);
    }

    private function deposit(): string
    {
        $this->snapshot = $this->writeRequest('/sessions', ['qr' => 'DEMO-001'])->assertOk()->json('snapshot');
        foreach (['bottle_detected', 'measurement_received', 'validation_accepted', 'accept_command_acknowledged', 'gate_open_confirmed', 'deposit_confirmed'] as $i => $type) {
            $body = ['schemaVersion' => 'proposal-1', 'source' => 'mock', 'sessionId' => $this->snapshot['session']['id'], 'operationId' => $this->snapshot['bottle']['operationId'], 'eventId' => (string) Str::uuid(), 'sequence' => $i + 1, 'occurredAt' => (int) (microtime(true) * 1000), 'type' => $type];
            if ($type === 'measurement_received') {
                $body['weightGrams'] = 20;
            }
            $this->snapshot = $this->writeRequest('/events', $body)->assertOk()->json();
        }

        return $this->snapshot['transactions'][0]['id'];
    }

    public function test_authority_computes_points_and_repeated_ack_cannot_credit_twice(): void
    {
        $id = $this->deposit();
        $worker = app(CentralSyncWorker::class);
        $this->assertSame(1, $worker->run($this->device));
        $this->assertSame(0, $worker->run($this->device));
        $this->assertDatabaseHas('local_transactions', ['id' => $id, 'proposed_points' => 2, 'confirmed_points' => 7, 'status' => 'mock_confirmed']);
        $body = json_decode(DB::table('sync_outbox')->first()->payload, true);
        $a = app(CentralClient::class)->submit($this->device, $body);
        $b = app(CentralClient::class)->submit($this->device, $body);
        $this->assertEquals($a, $b);
        $this->assertSame(127, app(CentralClient::class)->identify($this->device, 'DEMO-001')['confirmedPoints']);
        $this->getJson('/api/v1/sessions/'.$this->snapshot['session']['id'])->assertOk()->assertJsonPath('transactions.0.confirmed_points', 7);
    }

    public function test_lost_ack_restart_and_retry_use_same_frozen_transaction(): void
    {
        $id = $this->deposit();
        config(['central.mock_mode' => 'lost_ack']);
        $this->assertSame(0, app(CentralSyncWorker::class)->run($this->device));
        $this->assertDatabaseHas('local_transactions', ['id' => $id, 'confirmed_points' => null, 'sync_status' => 'retrying']);
        $before = DB::table('sync_outbox')->first();
        $this->assertSame(0, app(CentralSyncWorker::class)->run($this->device));
        $this->assertSame(1, DB::table('sync_outbox')->first()->attempts);
        $this->travel(6)->seconds();
        config(['central.mock_mode' => 'confirm']);
        $this->assertSame(1, (new CentralSyncWorker(new CentralClient))->run($this->device));
        $this->assertSame($before->payload, DB::table('sync_outbox')->first()->payload);
        $this->assertSame(127, (new CentralClient)->identify($this->device, 'DEMO-001')['confirmedPoints']);
    }

    public function test_offline_identification_denied_and_existing_deposit_preserved(): void
    {
        config(['central.mock_mode' => 'offline']);
        $this->writeRequest('/sessions', ['qr' => 'DEMO-001'])->assertStatus(503)->assertJsonPath('error.code', 'central_offline');
        $this->assertDatabaseCount('kiosk_sessions', 0);
        config(['central.mock_mode' => 'confirm']);
        $id = $this->deposit();
        config(['central.mock_mode' => 'offline']);
        app(CentralSyncWorker::class)->run($this->device);
        $this->assertDatabaseHas('local_transactions', ['id' => $id, 'confirmed_points' => null]);
        $this->assertDatabaseCount('sync_outbox', 1);
        $this->getJson('/api/v1/sessions/'.$this->snapshot['session']['id'])->assertJsonPath('central.status', 'offline')->assertJsonPath('transactions.0.sync_error', 'central_offline');
    }

    public function test_conflicting_payload_and_wrong_device_are_rejected(): void
    {
        $this->deposit();
        app(CentralSyncWorker::class)->run($this->device);
        $body = json_decode(DB::table('sync_outbox')->first()->payload, true);
        $body['weightGrams'] = 99;
        try {
            app(CentralClient::class)->submit($this->device, $body);
            $this->fail('Conflict accepted');
        } catch (CentralFailure $e) {
            $this->assertSame('idempotency_conflict', $e->reason);
        }
        try {
            app(MockCentralAuthority::class)->request('/transactions', (string) Str::uuid(), str_repeat('x', 64), $body, $body['transactionId']);
            $this->fail('Foreign device accepted');
        } catch (CentralFailure $e) {
            $this->assertSame(401, $e->httpStatus);
        }
        $body['transactionId'] = (string) Str::uuid();
        try {
            app(CentralClient::class)->submit($this->device, $body);
            $this->fail('Deposit reused');
        } catch (CentralFailure $e) {
            $this->assertSame('deposit_conflict', $e->reason);
        }
    }

    public function test_rejected_or_invalid_receipt_never_confirms_points(): void
    {
        $id = $this->deposit();
        config(['central.mock_mode' => 'reject']);
        app(CentralSyncWorker::class)->run($this->device);
        $this->assertDatabaseHas('local_transactions', ['id' => $id, 'confirmed_points' => null, 'status' => 'mock_rejected']);
        $this->assertSame(120, app(CentralClient::class)->identify($this->device, 'DEMO-001')['confirmedPoints']);
    }

    public function test_https_client_auth_and_malformed_receipt_is_blocked(): void
    {
        $id = $this->deposit();
        config(['central.driver' => 'https-mock', 'central.url' => 'https://central.example.invalid/api/v1']);
        Http::preventStrayRequests();
        Http::fake(['*/readiness' => Http::response(['schemaVersion' => 'central-proposal-1', 'source' => 'mock-central', 'deviceId' => $this->device, 'ready' => true]), '*/transactions' => Http::response(['confirmedPoints' => 999])]);
        app(CentralSyncWorker::class)->run($this->device);
        $this->assertDatabaseHas('local_transactions', ['id' => $id, 'confirmed_points' => null, 'sync_status' => 'blocked', 'sync_error' => 'invalid_receipt']);
        Http::assertSent(fn ($r) => $r->hasHeader('Authorization', 'Bearer '.str_repeat('x', 64)) && $r->hasHeader('X-Device-Id', $this->device) && $r->hasHeader('Idempotency-Key', $id) && ! isset($r['proposedPoints']));
        config(['central.url' => 'http://central.example.invalid']);
        $this->expectException(CentralFailure::class);
        app(CentralClient::class)->ready($this->device);
    }

    public function test_live_lease_blocks_concurrent_worker_and_expired_lease_recovers(): void
    {
        $this->deposit();
        DB::table('sync_outbox')->update(['status' => 'processing', 'lease_token' => (string) Str::uuid(), 'lease_until' => now()->addSeconds(30)]);
        $this->assertSame(0, app(CentralSyncWorker::class)->run($this->device));
        $this->travel(31)->seconds();
        $this->assertSame(1, app(CentralSyncWorker::class)->run($this->device));
    }

    public function test_retry_budget_is_bounded_and_nothing_is_deleted(): void
    {
        $this->deposit();
        config(['central.mock_mode' => 'offline', 'central.max_attempts' => 2]);
        app(CentralSyncWorker::class)->run($this->device);
        $this->travel(6)->seconds();
        app(CentralSyncWorker::class)->run($this->device);
        $this->assertDatabaseHas('sync_outbox', ['status' => 'blocked', 'attempts' => 2]);
        $this->travel(1000)->seconds();
        $this->assertSame(0, app(CentralSyncWorker::class)->run($this->device));
        $this->assertDatabaseCount('local_transactions', 1);
    }
}
