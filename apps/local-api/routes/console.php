<?php

use App\Services\CentralSyncWorker;
use App\Services\GatewayBridge;
use App\Services\GatewayClient;
use App\Services\MockCentralAuthority;
use App\Services\MockOutboxProcessor;
use App\Services\SerialEvidence;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

Artisan::command('smartcycle:central-register {device} {--token-file=}', function () {
    if (! app()->environment(['local', 'testing'])) {
        $this->error('Mock registration only.');

        return 1;
    }
    $device = DB::table('devices')->where('id', $this->argument('device'))->orWhere('name', $this->argument('device'))->first();
    $path = $this->option('token-file');
    if (! $device || ! $device->enabled || ! $path || file_exists($path)) {
        $this->error('Choose an enabled device and a new private token-file.');

        return 1;
    }
    $token = bin2hex(random_bytes(32));
    $handle = fopen($path, 'x');
    if (! $handle) {
        $this->error('Cannot create credential file.');

        return 1;
    }
    try {
        fwrite($handle, $token);
        app(MockCentralAuthority::class)->register($device->id, $token);
    } finally {
        fclose($handle);
    }
    $this->info('Registered mock device '.$device->id.'. Private credential written; no real cloud registration performed.');
});
Artisan::command('smartcycle:sync {device} {--watch}', function () {
    $device = DB::table('devices')->where('id', $this->argument('device'))->orWhere('name', $this->argument('device'))->first();
    if (! $device || ! $device->enabled) {
        $this->error('Enabled device not found.');

        return 1;
    }
    do {
        try {
            $this->info('Mock central receipts reconciled: '.app(CentralSyncWorker::class)->run($device->id));
        } catch (Throwable $e) {
            $this->error('Synchronization unavailable. Check private configuration and retained outbox records.');
            if (! $this->option('watch')) {
                return 1;
            }
        }
        if ($this->option('watch')) {
            sleep(5);
        }
    } while ($this->option('watch'));
});
Artisan::command('smartcycle:sync-resume {transaction}', function () {
    // Explicit operator action; retain the frozen payload, key and all physical records.
    $count = DB::table('sync_outbox')->where('transaction_id', $this->argument('transaction'))->where('status', 'blocked')->update(['status' => 'pending', 'attempts' => 0, 'next_attempt_at' => now(), 'updated_at' => now()]);
    $this->info('Retained transactions queued for reconciliation: '.$count);
});

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('smartcycle:provision {name} {--token-file=}', function () {
    $path = $this->option('token-file');
    if (! $path || file_exists($path)) {
        $this->error('Provide a new --token-file path; existing credentials are never overwritten.');

        return 1;
    }
    $token = bin2hex(random_bytes(32));
    $id = (string) Str::uuid();
    DB::transaction(function () use ($id, $token, $path) {
        DB::table('devices')->insert(['id' => $id, 'name' => $this->argument('name'), 'token_hash' => hash('sha256', $token), 'enabled' => true, 'created_at' => now(), 'updated_at' => now()]);
        if (file_put_contents($path, $token, LOCK_EX) === false) {
            throw new RuntimeException('Cannot save credential file');
        }
    });
    $this->info('Device provisioned. Credential saved to the requested local file; keep it private.');
    $this->info('Device ID: '.$id);
});
Artisan::command('smartcycle:mock-outbox', function () {
    if (! config('kiosk.simulation_enabled') || ! app()->environment(['local', 'testing'])) {
        $this->error('Mock processing is disabled.');

        return 1;
    }
    $this->info('Processed mock receipts: '.app(MockOutboxProcessor::class)->run());
});

Artisan::command('smartcycle:gateway-poll {device} {--watch}', function () {
    $device = DB::table('devices')->where('id', $this->argument('device'))->orWhere('name', $this->argument('device'))->first();
    if (! $device || ! $device->enabled) {
        $this->error('Enabled device not found.');

        return 1;
    }
    do {
        try {
            $this->info('Gateway journal entries processed: '.app(GatewayBridge::class)->poll($device->id));
        } catch (Throwable $e) {
            $this->error($e->getMessage());
            if (! $this->option('watch')) {
                return 1;
            }
        }
        if ($this->option('watch')) {
            sleep(1);
        }
    } while ($this->option('watch'));
});
Artisan::command('smartcycle:gateway-command {device} {action}', function () {
    $device = DB::table('devices')->where('id', $this->argument('device'))->orWhere('name', $this->argument('device'))->first();
    if (! $device || ! $device->enabled) {
        $this->error('Enabled device not found.');

        return 1;
    }
    try {
        $this->line(json_encode(app(GatewayBridge::class)->command($device->id, $this->argument('action'))));
    } catch (Throwable $e) {
        $this->error($e->getMessage());

        return 1;
    }
});

Artisan::command('smartcycle:serial-end {device} {--opening-reviewed} {--actuator-disconnected}', function () {
    abort_unless(SerialEvidence::enabled() && app()->environment(['local', 'testing']) && $this->option('opening-reviewed') && $this->option('actuator-disconnected'), 403, 'Operator review and disconnected actuator are required.');
    $device = DB::table('devices')->where('id', $this->argument('device'))->orWhere('name', $this->argument('device'))->first();
    abort_unless($device && $device->enabled, 404);
    $session = DB::table('kiosk_sessions')->where('active_device_id', $device->id)->first();
    abort_unless($session, 409, 'No diagnostic session.');
    $op = DB::table('bottle_submissions')->where('id', $session->active_operation_id)->first();
    abort_if($op->physical_confirmed || DB::table('local_transactions')->where('submission_id', $op->id)->exists(), 409, 'A transaction requires normal reconciliation.');
    app(GatewayClient::class)->request('/v1/commands', ['commandId' => (string) Str::uuid(), 'operationId' => $op->id, 'action' => 'reviewed_end', 'payload' => ['operatorReviewed' => true, 'actuatorDisconnected' => true]]);
    // Archive a reviewed SENSOR-ONLY session. Never forge reset_complete or a closed-gate assertion.
    DB::transaction(function () use ($session, $op) {
        DB::table('bottle_submissions')->where('id', $op->id)->update(['state' => 'ERROR', 'failure' => 'session_end', 'gate_state' => 'unknown', 'deadline_ms' => null, 'updated_at' => now()]);
        DB::table('kiosk_sessions')->where('id', $session->id)->update(['status' => 'completed', 'active_device_id' => null, 'completed_at' => now(), 'updated_at' => now()]);
    });
    $this->info('Reviewed sensor-only session archived. Events preserved; no gate movement, transaction or points.');
});
