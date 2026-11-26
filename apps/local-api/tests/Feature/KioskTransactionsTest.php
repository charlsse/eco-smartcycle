<?php

namespace Tests\Feature;

use App\Services\DemoPoints;
use App\Services\MockCentralService;
use App\Services\MockOutboxProcessor;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class KioskTransactionsTest extends TestCase
{
    use RefreshDatabase;

    private string $device;

    private array $snapshot;

    private int $sequence = 0;

    protected function setUp(): void
    {
        parent::setUp();
        config(['kiosk.simulation_enabled' => true, 'kiosk.demo_points_per_bottle' => 2, 'kiosk.mock_central_mode' => 'pending']);
        $this->device = (string) Str::uuid();
        DB::table('devices')->insert(['id' => $this->device, 'name' => 'test', 'token_hash' => hash('sha256', 'test-secret'), 'enabled' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->withHeader('Authorization', 'Bearer test-secret');
    }

    private function write(string $path, array $body = [], ?string $key = null)
    {
        return $this->withHeader('Idempotency-Key', $key ?? (string) Str::uuid())->postJson('/api/v1'.$path, $body);
    }

    private function start(): void
    {
        $this->snapshot = $this->write('/sessions', ['qr' => 'DEMO-001'])->assertOk()->json('snapshot');
    }

    private function payload(string $type, array $extra = []): array
    {
        return ['schemaVersion' => 'proposal-1', 'source' => 'mock', 'sessionId' => $this->snapshot['session']['id'], 'operationId' => $this->snapshot['bottle']['operationId'], 'eventId' => (string) Str::uuid(), 'sequence' => ++$this->sequence, 'occurredAt' => (int) floor(microtime(true) * 1000), 'type' => $type, ...$extra];
    }

    private function send(string $type, array $extra = []): void
    {
        $this->snapshot = $this->write('/events', $this->payload($type, $extra))->assertOk()->json();
    }

    private function gate(): void
    {
        $this->start();
        $this->send('bottle_detected');
        $this->send('measurement_received', ['weightGrams' => 22.5]);
        $this->send('validation_accepted');
        $this->send('accept_command_acknowledged');
        $this->send('gate_open_confirmed');
    }

    public function test_duplicate_deposit_and_request_replay_create_one_transaction_and_outbox(): void
    {
        $this->gate();
        $event = $this->payload('deposit_confirmed');
        $key = (string) Str::uuid();
        $first = $this->write('/events', $event, $key)->assertOk()->json();
        $this->write('/events', $event, $key)->assertOk()->assertHeader('Idempotency-Replayed', 'true');
        $this->write('/events', $event)->assertOk();
        $this->write('/events', $this->payload('deposit_confirmed'))->assertStatus(409);
        $this->assertDatabaseCount('local_transactions', 1);
        $this->assertDatabaseCount('sync_outbox', 1);
        $this->assertSame(2, $first['transactions'][0]['proposed_points']);
        $this->assertNull($first['transactions'][0]['confirmed_points']);
        $this->assertDatabaseHas('sensor_measurements', ['weight_grams' => 22.5, 'unit' => 'g']);
    }

    public function test_only_physical_confirmation_after_eligibility_and_gate_can_propose_points(): void
    {
        $this->start();
        $this->send('bottle_detected');
        $this->send('measurement_received', ['weightGrams' => 20]);
        $this->write('/events', $this->payload('deposit_confirmed'))->assertStatus(409);
        $this->send('validation_accepted');
        $this->send('accept_command_acknowledged');
        $this->write('/events', $this->payload('deposit_confirmed'))->assertStatus(409);
        $this->assertDatabaseCount('local_transactions', 0);
    }

    public function test_rejected_submissions_never_create_rewards_and_require_removal(): void
    {
        $this->start();
        $this->send('bottle_detected');
        $this->send('validation_rejected', ['reason' => 'ineligible']);
        $op = $this->snapshot['bottle']['operationId'];
        $this->write('/events', $this->payload('deposit_confirmed'))->assertStatus(409);
        $this->write('/submissions/'.$op.'/recovery')->assertStatus(409);
        $this->send('bottle_removed');
        $this->write('/submissions/'.$op.'/recovery')->assertOk();
        $this->assertDatabaseCount('local_transactions', 0);
        $this->assertDatabaseCount('sync_outbox', 0);
    }

    public function test_pending_outbox_only_confirms_from_authoritative_mock_and_replays_safely(): void
    {
        $this->gate();
        $this->send('deposit_confirmed');
        $this->assertSame(0, app(MockOutboxProcessor::class)->run());
        $this->assertDatabaseHas('local_transactions', ['status' => 'pending_confirmation', 'confirmed_points' => null]);
        config(['kiosk.mock_central_mode' => 'confirm']);
        $this->assertSame(1, app(MockOutboxProcessor::class)->run());
        $this->assertSame(0, app(MockOutboxProcessor::class)->run());
        $this->assertDatabaseHas('local_transactions', ['status' => 'mock_confirmed', 'confirmed_points' => 2, 'confirmation_source' => 'mock-central']);
    }

    public function test_unconfigured_rate_does_not_invent_points(): void
    {
        config(['kiosk.demo_points_per_bottle' => null]);
        $this->gate();
        $this->send('deposit_confirmed');
        $this->assertDatabaseHas('local_transactions', ['status' => 'awaiting_rate', 'proposed_points' => null, 'confirmed_points' => null]);
        $this->assertDatabaseHas('sync_outbox', ['status' => 'waiting_configuration']);
    }

    public function test_deposit_event_measurement_state_and_outbox_commit_atomically(): void
    {
        $this->gate();
        $event = $this->payload('deposit_confirmed');
        $key = (string) Str::uuid();
        $this->mock(DemoPoints::class, fn ($mock) => $mock->shouldReceive('propose')->once()->andReturnUsing(function ($submission, $eventId) {
            (new DemoPoints)->propose($submission, $eventId);
            throw new \RuntimeException('Simulated failure after outbox insertion');
        }));
        $this->write('/events', $event, $key)->assertStatus(500)->assertJsonPath('error.code', 'service_error');
        $this->assertDatabaseMissing('operation_events', ['id' => $event['eventId']]);
        $this->assertDatabaseHas('bottle_submissions', ['id' => $event['operationId'], 'state' => 'GATE_OPERATING', 'physical_confirmed' => false]);
        $this->assertDatabaseCount('local_transactions', 0);
        $this->assertDatabaseCount('sync_outbox', 0);
        $this->app->forgetInstance(DemoPoints::class);
        $this->write('/events', $event, $key)->assertOk();
        $this->assertDatabaseCount('local_transactions', 1);
    }

    public function test_invalid_requests_and_idempotency_conflicts_are_structured(): void
    {
        $this->write('/sessions', ['qr' => 'DEMO-001'."\n"])->assertStatus(422)->assertJsonPath('error.code', 'invalid_request');
        $this->write('/sessions', ['qr' => 'DEMO-999'])->assertStatus(422);
        $key = (string) Str::uuid();
        $this->write('/sessions', ['qr' => 'DEMO-001'], $key)->assertOk();
        $this->write('/sessions', ['qr' => 'DEMO-999'], $key)->assertStatus(409);
        $this->withHeader('Idempotency-Key', '')->postJson('/api/v1/sessions', ['qr' => 'DEMO-001'])->assertStatus(422);
    }

    public function test_device_authorization_and_session_ownership(): void
    {
        $this->start();
        $id = $this->snapshot['session']['id'];
        $this->withHeader('Authorization', 'Bearer invalid')->getJson('/api/v1/sessions/'.$id)->assertStatus(401);
        DB::table('devices')->insert(['id' => (string) Str::uuid(), 'name' => 'other', 'token_hash' => hash('sha256', 'other-token'), 'enabled' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->withHeader('Authorization', 'Bearer other-token')->getJson('/api/v1/sessions/'.$id)->assertStatus(404);
        $this->write('/sessions/'.$id.'/complete')->assertStatus(404);
        $this->write('/events', $this->payload('bottle_detected'))->assertStatus(404);
    }

    public function test_completion_is_held_until_token_correlated_safe_reset(): void
    {
        $this->start();
        $this->send('bottle_detected');
        $id = $this->snapshot['session']['id'];
        $op = $this->snapshot['bottle']['operationId'];
        $this->write('/sessions/'.$id.'/complete')->assertOk()->assertJsonPath('session.status', 'completion_requested');
        $this->write('/events', $this->payload('bottle_detected'))->assertStatus(409);
        $token = $this->write('/submissions/'.$op.'/recovery')->assertOk()->json('bottle.recoveryId');
        $this->send('reset_complete', ['recoveryId' => $token, 'openingClear' => true, 'gateClosed' => true, 'mechanismIdle' => true, 'binAvailable' => true]);
        $this->assertSame('completed', $this->snapshot['session']['status']);
        $this->assertDatabaseCount('operation_events', 2);
    }

    public function test_simulation_disabled_and_stale_events_are_rejected(): void
    {
        $this->start();
        $this->write('/events', $this->payload('bottle_detected', ['occurredAt' => 1]))->assertStatus(409);
        config(['kiosk.simulation_enabled' => false]);
        $this->write('/events', $this->payload('bottle_detected'))->assertStatus(403);
    }

    public function test_expired_operation_cannot_be_confirmed_and_timeout_is_recoverable(): void
    {
        $this->gate();
        $op = $this->snapshot['bottle']['operationId'];
        DB::table('bottle_submissions')->where('id', $op)->update(['deadline_ms' => 1]);
        $this->getJson('/api/v1/sessions/'.$this->snapshot['session']['id'])->assertOk()->assertJsonPath('bottle.failure', 'timeout');
        $this->write('/events', $this->payload('deposit_confirmed'))->assertStatus(409);
        $this->assertDatabaseHas('bottle_submissions', ['id' => $op, 'state' => 'ERROR', 'physical_confirmed' => false]);
        $this->assertDatabaseCount('local_transactions', 0);
        $this->write('/submissions/'.$op.'/recovery')->assertOk();
    }

    public function test_submission_transaction_and_outbox_reads_are_device_scoped(): void
    {
        $this->gate();
        $this->send('deposit_confirmed');
        $transaction = $this->snapshot['transactions'][0]['id'];
        $op = $this->snapshot['bottle']['operationId'];
        $this->getJson('/api/v1/transactions/'.$transaction)->assertOk()->assertJsonPath('measurement.unit', 'g')->assertJsonPath('transaction.resident_ref', 'mock:DEMO-001');
        $this->getJson('/api/v1/sync/pending')->assertOk()->assertJsonPath('pending_count', 1);
        DB::table('devices')->insert(['id' => (string) Str::uuid(), 'name' => 'other', 'token_hash' => hash('sha256', 'other'), 'enabled' => true]);
        $this->withHeader('Authorization', 'Bearer other')->getJson('/api/v1/submissions/'.$op)->assertStatus(404);
        $this->getJson('/api/v1/transactions/'.$transaction)->assertStatus(404);
        $this->getJson('/api/v1/sync/pending')->assertOk()->assertJsonPath('pending_count', 0);
    }

    public function test_client_cannot_supply_rewards_or_coerce_measurements(): void
    {
        $this->start();
        $this->send('bottle_detected');
        $this->write('/events', $this->payload('measurement_received', ['weightGrams' => '20']))->assertStatus(422);
        $this->write('/events', $this->payload('measurement_received', ['weightGrams' => 20, 'confirmed_points' => 900]))->assertStatus(422);
        $this->write('/events', $this->payload('measurement_received', ['weightGrams' => -1]))->assertStatus(422);
        $this->assertDatabaseCount('sensor_measurements', 0);
        $this->assertDatabaseCount('local_transactions', 0);
    }

    public function test_mock_authority_can_decline_and_malformed_receipt_rolls_back(): void
    {
        $this->gate();
        $this->send('deposit_confirmed');
        $this->mock(MockCentralService::class, fn ($mock) => $mock->shouldReceive('confirm')->once()->andReturn(['source' => 'browser', 'points' => 2]));
        try {
            app(MockOutboxProcessor::class)->run();
            $this->fail('Invalid authority was accepted');
        } catch (\RuntimeException $e) {
            $this->assertSame('Invalid central response', $e->getMessage());
        }
        $this->assertDatabaseHas('sync_outbox', ['status' => 'pending', 'attempts' => 0]);
        $this->assertDatabaseHas('local_transactions', ['status' => 'pending_confirmation', 'confirmed_points' => null]);
        $this->app->forgetInstance(MockCentralService::class);
        config(['kiosk.mock_central_mode' => 'reject']);
        $this->assertSame(1, app(MockOutboxProcessor::class)->run());
        $this->assertDatabaseHas('local_transactions', ['status' => 'mock_rejected', 'confirmed_points' => null]);
    }
}
