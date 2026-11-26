<?php

namespace Tests\Feature;

use App\Services\CentralClient;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class ApprovedFlowTest extends TestCase
{
    use RefreshDatabase;

    private array $snapshot;

    private int $sequence = 0;

    protected function setUp(): void
    {
        parent::setUp();
        config(['kiosk.simulation_enabled' => true, 'central.enabled' => true, 'central.driver' => 'resident-mock']);
        $this->mock(CentralClient::class, fn ($mock) => $mock->shouldReceive('ready')->andReturnNull());
        DB::table('devices')->insert(['id' => (string) Str::uuid(), 'name' => 'flow-test', 'token_hash' => hash('sha256', 'flow-secret'), 'enabled' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->withHeader('Authorization', 'Bearer flow-secret');
    }

    private function write(string $path, array $data = [])
    {
        return $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1'.$path, $data);
    }

    private function event(string $type, array $extra = [])
    {
        return $this->write('/events', ['schemaVersion' => 'proposal-1', 'source' => 'mock', 'sessionId' => $this->snapshot['session']['id'], 'operationId' => $this->snapshot['bottle']['operationId'], 'eventId' => (string) Str::uuid(), 'sequence' => ++$this->sequence, 'occurredAt' => (int) floor(microtime(true) * 1000), 'type' => $type, ...$extra]);
    }

    public function test_inspection_precedes_identity_and_gate_is_blocked_without_authentication(): void
    {
        $this->snapshot = $this->write('/sessions')->assertOk()->assertJsonPath('session.resident_ref', 'unidentified')->json();
        $this->write('/links')->assertConflict();
        $this->event('measurement_received', ['weightGrams' => 20])->assertConflict();
        $this->event('validation_accepted')->assertConflict();
        $this->event('bottle_detected')->assertOk();
        $this->event('measurement_received', ['weightGrams' => 20])->assertOk();
        $this->write('/links')->assertConflict();
        $this->event('validation_accepted')->assertOk()->assertJsonPath('bottle.phase', 'ELIGIBLE');
        $this->event('accept_command_acknowledged')->assertForbidden();
        $this->event('gate_open_confirmed')->assertConflict();
        $this->event('deposit_confirmed')->assertConflict();
        $this->assertDatabaseCount('local_transactions', 0);
        $this->assertDatabaseCount('sync_outbox', 0);
        $this->write('/sessions')->assertOk()->assertJsonPath('session.id', $this->snapshot['session']['id']);
        $this->assertDatabaseCount('kiosk_sessions', 1);
    }

    public function test_cancellation_retains_an_inserted_bottle_until_safe_recovery(): void
    {
        $this->snapshot = $this->write('/sessions')->assertOk()->json();
        $this->event('bottle_detected')->assertOk();
        $this->write('/sessions/'.$this->snapshot['session']['id'].'/complete')->assertOk()->assertJsonPath('session.status', 'completion_requested')->assertJsonPath('bottle.phase', 'ERROR');
        $this->assertDatabaseCount('bottle_submissions', 1);
        $this->assertDatabaseCount('local_transactions', 0);
    }

    public function test_missing_linking_authority_prevents_new_admissions(): void
    {
        config(['central.enabled' => false]);
        $this->write('/sessions')->assertStatus(503);
        $this->assertDatabaseCount('kiosk_sessions', 0);
        $this->assertDatabaseCount('bottle_submissions', 0);
    }

    public function test_registration_is_blocked_during_an_unresolved_recycling_session(): void
    {
        $this->snapshot = $this->write('/sessions')->assertOk()->json();
        $this->write('/registration/otp/request', ['registrationId' => (string) Str::uuid(), 'password' => 'My private river phrase 83', 'password_confirmation' => 'My private river phrase 83', 'name' => 'New Resident', 'mobile' => '09170000008'])->assertConflict();
        $this->assertDatabaseCount('kiosk_sessions', 1);
    }

    public function test_registration_validates_details_before_connection_and_explains_missing_configuration(): void
    {
        config(['central.enabled' => false, 'central.registration_enabled' => false, 'central.driver' => 'mock']);
        $body = ['registrationId' => (string) Str::uuid(), 'password' => 'My private river phrase 83', 'password_confirmation' => 'My private river phrase 83', 'name' => 'New Resident', 'mobile' => ''];
        $this->write('/registration/otp/request', $body)->assertUnprocessable();
        $this->write('/registration/otp/request', array_replace($body, ['mobile' => '123']))->assertUnprocessable();
        $this->write('/registration/otp/request', array_replace($body, ['mobile' => '09170000008']))->assertStatus(503)->assertJsonPath('error.code', 'registration_not_configured');
    }
}
