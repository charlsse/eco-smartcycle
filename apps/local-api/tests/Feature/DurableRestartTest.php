<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class DurableRestartTest extends TestCase
{
    public function test_file_backed_operation_survives_application_restart_without_deletion(): void
    {
        $path = tempnam(sys_get_temp_dir(), 'smartcycle-test-');
        try {
            config(['database.connections.sqlite.database' => $path, 'kiosk.simulation_enabled' => true]);
            DB::purge('sqlite');
            Artisan::call('migrate', ['--force' => true]);
            $device = (string) Str::uuid();
            DB::table('devices')->insert(['id' => $device, 'name' => 'restart-test', 'token_hash' => hash('sha256', 'restart-secret'), 'enabled' => true, 'created_at' => now(), 'updated_at' => now()]);
            $created = $this->withHeaders(['Authorization' => 'Bearer restart-secret', 'Idempotency-Key' => (string) Str::uuid()])->postJson('/api/v1/sessions', ['qr' => 'DEMO-001'])->assertOk()->json('snapshot');
            $event = ['schemaVersion' => 'proposal-1', 'source' => 'mock', 'sessionId' => $created['session']['id'], 'operationId' => $created['bottle']['operationId'], 'eventId' => (string) Str::uuid(), 'sequence' => 1, 'occurredAt' => (int) floor(microtime(true) * 1000), 'type' => 'bottle_detected'];
            $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1/events', $event)->assertOk();
            DB::disconnect('sqlite');
            $this->refreshApplication();
            config(['database.connections.sqlite.database' => $path, 'kiosk.simulation_enabled' => true]);
            DB::purge('sqlite');
            $this->withHeader('Authorization', 'Bearer restart-secret')->getJson('/api/v1/sessions/'.$created['session']['id'])->assertOk()->assertJsonPath('bottle.phase', 'DETECTED');
            $this->assertDatabaseCount('operation_events', 1);
            $this->withHeader('Idempotency-Key', (string) Str::uuid())->postJson('/api/v1/sessions', ['qr' => 'DEMO-001'])->assertOk()->assertJsonPath('localSessionId', $created['session']['id']);
            config(['kiosk.demo_points_per_bottle' => 2]);
            foreach (['measurement_received', 'validation_accepted', 'accept_command_acknowledged', 'gate_open_confirmed', 'deposit_confirmed'] as $type) {
                $event['type'] = $type;
                $event['eventId'] = (string) Str::uuid();
                $event['sequence']++;
                $event['occurredAt'] = (int) floor(microtime(true) * 1000);
                unset($event['weightGrams']);
                if ($type === 'measurement_received') {
                    $event['weightGrams'] = 25;
                }
                $key = (string) Str::uuid();
                $this->withHeader('Idempotency-Key', $key)->postJson('/api/v1/events', $event)->assertOk();
            }
            DB::disconnect('sqlite');
            $this->refreshApplication();
            config(['database.connections.sqlite.database' => $path, 'kiosk.simulation_enabled' => true]);
            DB::purge('sqlite');
            $this->withHeader('Authorization', 'Bearer restart-secret')->getJson('/api/v1/sessions/'.$created['session']['id'])->assertOk()->assertJsonPath('bottle.count', 1)->assertJsonPath('transactions.0.status', 'pending_confirmation')->assertJsonPath('transactions.0.confirmed_points', null);
            $this->withHeader('Idempotency-Key', $key)->postJson('/api/v1/events', $event)->assertOk()->assertHeader('Idempotency-Replayed', 'true');
            $this->assertDatabaseCount('local_transactions', 1);
            $this->assertDatabaseCount('sync_outbox', 1);
        } finally {
            DB::disconnect('sqlite');
            @unlink($path);
        }
    }
}
