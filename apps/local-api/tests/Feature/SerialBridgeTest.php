<?php

namespace Tests\Feature;

use App\Services\CentralClient;
use App\Services\CentralFailure;
use App\Services\CentralSyncWorker;
use App\Services\GatewayBridge;
use App\Services\GatewayClient;
use App\Services\GatewayProtocol;
use App\Services\KioskOperations;
use App\Services\SerialEvidence;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Tests\TestCase;

class SerialTestGateway extends GatewayClient
{
    public array $status;

    public array $events = [];

    public array $commands = [];

    public bool $offline = false;

    public function request(string $path, ?array $body = null): array
    {
        if ($this->offline) {
            throw new \RuntimeException('offline');
        }
        if ($body) {
            $this->commands[] = $body;
            if ($body['action'] === 'begin_operation') {
                $this->status['operationId'] = $body['operationId'];
            }

            return ['commandId' => $body['commandId'], 'status' => 'acknowledged'];
        }
        if ($path === '/v1/status') {
            return $this->status;
        }
        $after = (int) substr($path, strpos($path, '=') + 1);

        return ['events' => array_values(array_filter($this->events, fn ($e) => $e['cursor'] > $after))];
    }
}
class SerialTestCentral extends CentralClient
{
    public array $link = [];

    public bool $offline = false;

    public function request(string $device, string $path, ?array $body = null, ?string $key = null): array
    {
        if ($this->offline) {
            throw new CentralFailure('central_offline', true);
        }
        if ($path === '/readiness') {
            return ['schemaVersion' => 'central-proposal-1', 'source' => 'mock-central', 'deviceId' => $device, 'ready' => true];
        }
        if ($path === '/transactions' && $body) {
            return ['schemaVersion' => 'central-proposal-1', 'source' => 'central', 'deviceId' => $device, 'transactionId' => $body['transactionId'], 'residentRef' => $body['residentRef'], 'receiptId' => 'usb-'.hash('sha256', $device.':'.$body['transactionId']), 'accepted' => true, 'confirmedPoints' => null];
        }

        return $this->link;
    }
}
class SerialBridgeTest extends TestCase
{
    use RefreshDatabase;

    private string $device;

    private string $session;

    private string $operation;

    private string $calibration;

    private SerialTestGateway $gateway;

    private SerialTestCentral $central;

    protected function setUp(): void
    {
        parent::setUp();
        config(['gateway.manual_passage' => false]);
        $this->calibration = tempnam(sys_get_temp_dir(), 'serial-calibration-');
        file_put_contents($this->calibration, json_encode(['id' => 'bench-1', 'reviewed' => true, 'tareRaw' => 1000, 'countsPerGram' => -100, 'maxSpreadGrams' => 0.5, 'minGrams' => 2, 'maxGrams' => 100, 'passageBlockedCm' => 8, 'passageClearCm' => 15]));
        config(['gateway.enabled' => true, 'gateway.driver' => 'usb-serial', 'gateway.calibration_file' => $this->calibration, 'kiosk.simulation_enabled' => false, 'central.enabled' => true, 'central.driver' => 'resident-loopback']);
        $this->device = (string) Str::uuid();
        DB::table('devices')->insert(['id' => $this->device, 'name' => 'serial-test', 'token_hash' => hash('sha256', 'serial-test-token'), 'enabled' => true]);
        $this->withHeader('Authorization', 'Bearer serial-test-token');
        $this->gateway = new SerialTestGateway;
        $this->gateway->status = ['mode' => 'usb-serial-1', 'protocolVersion' => 'esp32-usb-events-1', 'journalId' => (string) Str::uuid(), 'cursor' => 0, 'operationId' => null, 'phase' => 'WAITING', 'connection' => 'connected', 'gateState' => 'unknown', 'diagnostics' => ['calibrated' => true, 'servoEnabled' => false, 'rewardsEnabled' => false, 'sensors' => ['presence' => false, 'raw' => 1000, 'distanceCm' => 25], 'secret' => 'never-return']];
        $this->central = new SerialTestCentral;
        $this->app->instance(GatewayClient::class, $this->gateway);
        $this->app->instance(CentralClient::class, $this->central);
        $snapshot = $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1/sessions', [])->assertOk()->json();
        $this->session = $snapshot['session']['id'];
        $this->operation = $snapshot['bottle']['operationId'];
        $this->central->link = ['source' => 'mock-central', 'sessionId' => $this->session, 'status' => 'active', 'residentRef' => 'resident:'.Str::uuid(), 'accountStatus' => 'active', 'admissionUntil' => time() + 600];
        app(GatewayBridge::class)->poll($this->device);
    }

    protected function tearDown(): void
    {
        @unlink($this->calibration);
        parent::tearDown();
    }

    private function event(string $type, array $payload = []): void
    {
        $cursor = count($this->gateway->events) + 1;
        $this->gateway->events[] = ['cursor' => $cursor, 'message' => ['protocolVersion' => 'esp32-usb-events-1', 'messageId' => (string) Str::uuid(), 'operationId' => $this->operation, 'eventType' => $type, 'timestamp' => (int) floor(microtime(true) * 1000), 'sequence' => $cursor, 'payload' => $payload]];
        $this->gateway->status['cursor'] = $cursor;
        app(GatewayBridge::class)->poll($this->device);
    }

    private function weight(): array
    {
        return ['weightGrams' => 20, 'rawMean' => -1000, 'rawSpread' => 10, 'sampleCount' => 9, 'stableMs' => 960, 'calibrationId' => 'bench-1'];
    }

    public function test_manual_passage_is_observation_only_and_finishes_after_clearance(): void
    {
        config(['gateway.manual_passage' => true]);
        $this->linked();
        $this->event('bottle_detected');
        $this->event('measurement_received', $this->weight());
        $this->event('passage_observed', ['weightEventRequired' => true]);
        $this->assertDatabaseHas('bottle_submissions', ['id' => $this->operation, 'state' => 'INSPECTING', 'physical_confirmed' => false, 'gate_state' => 'unknown']);
        $this->assertDatabaseHas('operation_events', ['type' => 'passage_observed']);
        $saved = DB::table('operation_events')->where('submission_id', $this->operation)->where('type', 'passage_observed')->first();
        $event = json_decode($saved->payload, true);
        app(KioskOperations::class)->event($event, $this->device);
        $this->assertSame(1, DB::table('operation_events')->where('type', 'passage_observed')->count());
        try {
            app(KioskOperations::class)->event([...$event, 'type' => 'deposit_confirmed', 'eventId' => (string) Str::uuid(), 'sequence' => $event['sequence'] + 1], $this->device);
            $this->fail('USB observations must never forge physical confirmation.');
        } catch (HttpExceptionInterface $e) {
            $this->assertSame(403, $e->getStatusCode());
        }
        $this->assertDatabaseCount('local_transactions', 0);
        $this->assertSame(0, app(CentralSyncWorker::class)->run($this->device));
        $this->assertSame(0, app(CentralSyncWorker::class)->run($this->device));
        app(GatewayBridge::class)->poll($this->device);
        $this->assertDatabaseCount('local_transactions', 0);
        app(KioskOperations::class)->complete($this->session, $this->device);
        $this->assertDatabaseHas('kiosk_sessions', ['id' => $this->session, 'status' => 'completed', 'active_device_id' => null]);
        $this->assertTrue(collect($this->gateway->commands)->contains(fn ($c) => $c['action'] === 'finish_manual_passage'));
    }

    private function linked(): void
    {
        DB::table('kiosk_sessions')->where('id', $this->session)->update(['resident_ref' => $this->central->link['residentRef']]);
        app(GatewayBridge::class)->poll($this->device);
    }

    public function test_two_observations_preserve_resident_without_creating_transactions(): void
    {
        config(['gateway.manual_passage' => true]);
        $this->linked();
        $resident = $this->central->link['residentRef'];
        $this->event('bottle_detected');
        $this->event('measurement_received', $this->weight());
        $this->event('passage_observed', ['weightEventRequired' => true]);
        $key = (string) Str::uuid();
        $path = '/api/v1/sessions/'.$this->session.'/next';
        $next = $this->withHeader('Idempotency-Key', $key)->postJson($path, [])->assertOk()->assertJsonPath('bottle.phase', 'WAITING')->assertJsonPath('bottle.count', 0)->json('bottle.operationId');
        $this->withHeader('Idempotency-Key', $key)->postJson($path, [])->assertOk()->assertJsonPath('bottle.operationId', $next);
        $this->assertDatabaseHas('kiosk_sessions', ['id' => $this->session, 'resident_ref' => $resident]);
        $this->operation = $next;
        app(GatewayBridge::class)->poll($this->device);
        $this->event('bottle_detected');
        $this->event('measurement_received', $this->weight());
        $this->event('passage_observed', ['weightEventRequired' => true]);
        $this->assertDatabaseCount('local_transactions', 0);
        $this->getJson('/api/v1/sessions/'.$this->session)->assertOk()->assertJsonPath('bottle.count', 0);
        $this->assertSame(0, app(CentralSyncWorker::class)->run($this->device));
        $this->assertSame(0, app(CentralSyncWorker::class)->run($this->device));
        $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1/sessions/'.$this->session.'/complete', [])->assertOk()->assertJsonPath('session.status', 'completed');
    }

    public function test_real_sensor_observations_use_existing_journal_and_never_award_diagnostic_points(): void
    {
        $this->event('bottle_detected');
        $this->event('measurement_received', $this->weight());
        $this->linked();
        $this->event('passage_observed', ['weightEventRequired' => true]);
        $this->assertDatabaseHas('bottle_submissions', ['id' => $this->operation, 'state' => 'INSPECTING', 'physical_confirmed' => false]);
        $this->assertDatabaseHas('operation_events', ['type' => 'passage_observed']);
        $m = DB::table('sensor_measurements')->first();
        $this->assertSame('usb-serial', json_decode($m->measurement_data, true)['source']);
        $this->assertEquals(20, $m->weight_grams);
        app(GatewayBridge::class)->poll($this->device);
        $this->assertDatabaseCount('sensor_measurements', 1);
        $this->assertDatabaseCount('gateway_receipts', 3);
        $this->assertDatabaseCount('local_transactions', 0);
        $this->assertDatabaseCount('sync_outbox', 0);
        $this->assertTrue(collect($this->gateway->commands)->contains(fn ($c) => $c['action'] === 'authorize_session'));
    }

    public function test_backend_recomputes_weight_rejects_forged_or_uncalibrated_evidence(): void
    {
        $protocol = app(GatewayProtocol::class);
        foreach ([['weightGrams' => 99], ['rawSpread' => 1000], ['sampleCount' => 1], ['stableMs' => 1], ['calibrationId' => 'foreign']] as $patch) {
            try {
                app(SerialEvidence::class)->weight(array_replace($this->weight(), $patch));
                $this->fail('Bad evidence accepted');
            } catch (HttpExceptionInterface $e) {
                $this->assertSame(422, $e->getStatusCode());
            }
        }
        file_put_contents($this->calibration, '{"reviewed":false}');
        $this->event('bottle_detected');
        $this->event('measurement_received', $this->weight());
        $this->assertDatabaseHas('gateway_receipts', ['status' => 'rejected']);
        $this->assertDatabaseCount('sensor_measurements', 0);
        $this->assertDatabaseCount('local_transactions', 0);
    }

    public function test_unlinked_passage_is_rejected_even_if_usb_bridge_sends_it(): void
    {
        $this->event('bottle_detected');
        $this->event('measurement_received', $this->weight());
        $this->event('passage_observed', ['weightEventRequired' => true]);
        $this->assertDatabaseHas('bottle_submissions', ['state' => 'ERROR']);
        $this->assertDatabaseHas('gateway_receipts', ['status' => 'rejected']);
        $this->assertDatabaseCount('local_transactions', 0);
    }

    public function test_expired_qr_or_central_failure_revokes_processing_instead_of_using_cached_identity(): void
    {
        $this->linked();
        $this->central->link['admissionUntil'] = time() - 1;
        try {
            app(GatewayBridge::class)->poll($this->device);
            $this->fail('Expired lease accepted');
        } catch (\RuntimeException) {
        }
        $this->assertDatabaseHas('gateway_links', ['connection' => 'disconnected']);
        $this->assertDatabaseHas('bottle_submissions', ['state' => 'ERROR']);
        $this->central->offline = true;
        try {
            app(GatewayBridge::class)->poll($this->device);
            $this->fail('Offline identity accepted');
        } catch (\RuntimeException) {
        }
        $this->assertDatabaseCount('local_transactions', 0);
    }

    public function test_serial_events_cannot_forge_gate_confirmation_or_material_approval(): void
    {
        $this->event('bottle_detected');
        $this->event('measurement_received', $this->weight());
        foreach (['validation_accepted', 'gate_open_confirmed', 'deposit_confirmed', 'reset_complete'] as $type) {
            $this->event($type);
        }
        $this->assertDatabaseCount('local_transactions', 0);
        $this->assertDatabaseCount('sync_outbox', 0);
        $this->assertDatabaseHas('gateway_receipts', ['status' => 'rejected']);
        try {
            app(GatewayBridge::class)->command($this->device, 'request_accept');
            $this->fail('Servo enabled');
        } catch (HttpExceptionInterface $e) {
            $this->assertSame(403, $e->getStatusCode());
        }
    }

    public function test_qr_can_pair_before_insertion_without_confirming_a_deposit(): void
    {
        $this->central->link['id'] = (string) Str::uuid();
        $this->central->link['firstName'] = 'Test';
        $this->central->link['confirmedPoints'] = 0;
        $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1/links', [])->assertOk();
        $id = $this->central->link['id'];
        $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1/links/'.$id.'/activate', [])->assertOk();
        $this->assertDatabaseCount('local_transactions', 0);
        $this->assertDatabaseHas('bottle_submissions', ['id' => $this->operation, 'state' => 'WAITING', 'physical_confirmed' => false]);
        $this->central->link['sessionId'] = (string) Str::uuid();
        $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1/links/'.$id.'/activate', [])->assertStatus(409);
    }

    public function test_calibrated_usb_inspection_allows_pairing_without_material_approval_or_points(): void
    {
        $this->event('bottle_detected');
        $this->event('measurement_received', $this->weight());
        $this->central->link['id'] = (string) Str::uuid();
        $this->central->link['firstName'] = 'Test';
        $this->central->link['confirmedPoints'] = 0;
        $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1/links', [])->assertOk();
        $this->assertDatabaseHas('bottle_submissions', ['id' => $this->operation, 'state' => 'INSPECTING', 'gate_state' => 'unknown']);
        $this->assertDatabaseCount('local_transactions', 0);
    }

    public function test_usb_routes_stay_authenticated_and_direct_mock_events_are_disabled(): void
    {
        $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1/events', [])->assertForbidden();
        $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1/sessions', ['qr' => 'DEMO-001'])->assertForbidden();
        $this->getJson('/api/v1/readiness')->assertOk()->assertJsonPath('hardware.servoEnabled', false)->assertJsonMissingPath('hardware.secret');
        $this->withHeader('Authorization', '')->getJson('/api/v1/readiness')->assertUnauthorized();
    }

    public function test_unidentified_usb_diagnostics_can_start_when_account_authority_is_offline(): void
    {
        DB::table('kiosk_sessions')->where('id', $this->session)->update(['status' => 'completed', 'active_device_id' => null]);
        $this->central->offline = true;
        $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1/sessions', [])
            ->assertOk()->assertJsonPath('session.resident_ref', 'unidentified');
        $this->assertDatabaseCount('local_transactions', 0);
    }

    public function test_backend_outage_and_stale_events_stop_the_operation_without_transactions(): void
    {
        $this->gateway->offline = true;
        try {
            app(GatewayBridge::class)->poll($this->device);
            $this->fail('Backend outage ignored');
        } catch (\RuntimeException) {
        }
        $this->assertDatabaseHas('bottle_submissions', ['state' => 'ERROR', 'connected' => false]);
        $this->assertDatabaseCount('local_transactions', 0);
    }

    public function test_reviewed_sensor_only_end_archives_without_forging_a_gate_reset(): void
    {
        $this->artisan('smartcycle:serial-end', ['device' => $this->device, '--opening-reviewed' => true, '--actuator-disconnected' => true])->assertSuccessful();
        $this->assertDatabaseHas('kiosk_sessions', ['id' => $this->session, 'status' => 'completed', 'active_device_id' => null]);
        $this->assertDatabaseHas('bottle_submissions', ['id' => $this->operation, 'gate_state' => 'unknown', 'physical_confirmed' => false]);
        $this->assertDatabaseCount('local_transactions', 0);
        $this->assertDatabaseCount('operation_events', 0);
    }
}
