<?php

namespace Tests\Feature;

use App\Services\GatewayBridge;
use App\Services\GatewayClient;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class FakeGateway extends GatewayClient
{
    public array $status;

    public array $events = [];

    public array $sent = [];

    public bool $failCommand = false;

    public function request(string $path, ?array $body = null): array
    {
        if ($body !== null) {
            $this->sent[] = $body;
            if ($this->failCommand && $body['action'] === 'request_accept') {
                throw new \RuntimeException('Lost response');
            }
            if ($body['action'] === 'begin_operation') {
                $this->status['operationId'] = $body['operationId'];
            }

            return ['commandId' => $body['commandId'], 'status' => in_array($body['action'], ['request_accept', 'request_reset']) ? 'sent' : 'acknowledged'];
        }
        if ($path === '/v1/status') {
            return $this->status;
        }
        $cursor = (int) substr($path, strpos($path, '=') + 1);

        return ['events' => array_values(array_filter($this->events, fn ($e) => $e['cursor'] > $cursor))];
    }
}
class GatewayBridgeTest extends TestCase
{
    use RefreshDatabase;

    private string $device;

    private string $session;

    private string $operation;

    private FakeGateway $gateway;

    protected function setUp(): void
    {
        parent::setUp();
        config(['gateway.enabled' => true, 'kiosk.simulation_enabled' => true, 'kiosk.demo_points_per_bottle' => 2]);
        $this->device = (string) Str::uuid();
        DB::table('devices')->insert(['id' => $this->device, 'name' => 'gateway-test', 'token_hash' => hash('sha256', 'test-token'), 'enabled' => true]);
        $this->withHeader('Authorization', 'Bearer test-token');
        $s = $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1/sessions', ['qr' => 'DEMO-001'])->assertOk()->json('snapshot');
        $this->session = $s['session']['id'];
        $this->operation = $s['bottle']['operationId'];
        $this->gateway = new FakeGateway;
        $this->gateway->status = ['mode' => 'mock-only', 'protocolVersion' => 'esp32-proposal-1', 'journalId' => (string) Str::uuid(), 'cursor' => 0, 'operationId' => null, 'phase' => 'WAITING', 'connection' => 'connected'];
        $this->app->instance(GatewayClient::class, $this->gateway);
        app(GatewayBridge::class)->poll($this->device);
    }

    private function event(string $type, array $payload = []): void
    {
        $cursor = count($this->gateway->events) + 1;
        $this->gateway->events[] = ['cursor' => $cursor, 'message' => ['protocolVersion' => 'esp32-proposal-1', 'messageId' => (string) Str::uuid(), 'operationId' => $this->operation, 'eventType' => $type, 'timestamp' => (int) floor(microtime(true) * 1000), 'sequence' => $cursor, 'payload' => $payload]];
        $this->gateway->status['cursor'] = $cursor;
        app(GatewayBridge::class)->poll($this->device);
    }

    private function eligible(): void
    {
        $this->event('bottle_detected');
        $this->event('measurement_received', ['weightGrams' => 21]);
        $this->event('validation_accepted');
    }

    public function test_gateway_events_require_correlated_ack_then_physical_confirmation(): void
    {
        $this->eligible();
        $cmd = app(GatewayBridge::class)->command($this->device, 'request_accept');
        $this->assertDatabaseCount('local_transactions', 0);
        $this->event('command_ack', ['commandId' => $cmd['commandId'], 'commandType' => 'request_accept']);
        $this->assertDatabaseHas('bottle_submissions', ['id' => $this->operation, 'state' => 'GATE_OPERATING', 'gate_state' => 'acknowledged']);
        $this->event('gate_open_confirmed');
        $this->event('deposit_confirmed');
        $this->assertDatabaseHas('local_transactions', ['proposed_points' => 2, 'confirmed_points' => null]);
        app(GatewayBridge::class)->poll($this->device);
        $this->assertDatabaseCount('local_transactions', 1);
        $this->assertDatabaseCount('gateway_receipts', 6);
    }

    public function test_invalid_transition_is_retained_as_rejected_without_rewards(): void
    {
        $this->event('deposit_confirmed');
        $this->assertDatabaseHas('gateway_receipts', ['status' => 'rejected']);
        $this->assertDatabaseHas('bottle_submissions', ['id' => $this->operation, 'state' => 'ERROR']);
        $this->assertDatabaseCount('local_transactions', 0);
    }

    public function test_unknown_command_outcome_is_not_replayed(): void
    {
        $this->eligible();
        $this->gateway->failCommand = true;
        try {
            app(GatewayBridge::class)->command($this->device, 'request_accept');
            $this->fail('Expected uncertain command');
        } catch (\RuntimeException $e) {
            $this->assertStringContainsString('unknown', $e->getMessage());
        }
        $this->gateway->status['phase'] = 'ERROR';
        app(GatewayBridge::class)->poll($this->device);
        $this->assertCount(1, array_filter($this->gateway->sent, fn ($c) => $c['action'] === 'request_accept'));
        $this->assertDatabaseHas('gateway_commands', ['status' => 'unknown']);
        $this->assertDatabaseCount('local_transactions', 0);
    }

    public function test_journal_replacement_fails_closed_and_preserves_cursor(): void
    {
        $this->event('bottle_detected');
        $this->gateway->status['journalId'] = (string) Str::uuid();
        try {
            app(GatewayBridge::class)->poll($this->device);
            $this->fail('Journal change accepted');
        } catch (\RuntimeException) {
        }
        $this->assertDatabaseHas('gateway_links', ['cursor' => 1, 'connection' => 'disconnected']);
        $this->assertDatabaseCount('gateway_receipts', 1);
    }

    public function test_bridge_watchdog_and_cancellation_cannot_assume_empty_opening(): void
    {
        DB::table('gateway_links')->update(['last_seen_at' => now()->subSeconds(9)]);
        $this->getJson('/api/v1/sessions/'.$this->session)->assertOk()->assertJsonPath('bottle.connected', false)->assertJsonPath('bottle.phase', 'ERROR');
        $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1/sessions/'.$this->session.'/complete')->assertOk()->assertJsonPath('session.status', 'completion_requested');
    }

    public function test_direct_browser_events_recovery_and_reconnect_are_blocked(): void
    {
        foreach (['/events', '/submissions/'.$this->operation.'/reconnect', '/submissions/'.$this->operation.'/recovery'] as $path) {
            $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1'.$path)->assertStatus(403);
        }
    }
}
