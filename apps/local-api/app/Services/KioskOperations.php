<?php

namespace App\Services;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class KioskOperations
{
    public function ms(): int
    {
        return (int) floor(microtime(true) * 1000);
    }

    public function session(string $id, string $device): object
    {
        return DB::table('kiosk_sessions')->where('id', $id)->where('device_id', $device)->first() ?? abort(404, 'Session not found.');
    }

    public function operation(string $id, string $device): object
    {
        $op = DB::table('bottle_submissions')->where('id', $id)->first() ?? abort(404, 'Submission not found.');
        $session = $this->session($op->session_id, $device);
        abort_unless($session->active_operation_id === $id && $session->status !== 'completed', 409, 'Operation is no longer active.');
        $this->expire($op);

        return DB::table('bottle_submissions')->where('id', $id)->first();
    }

    public function createOperation(string $session): string
    {
        $id = (string) Str::uuid();
        DB::table('bottle_submissions')->insert(['id' => $id, 'session_id' => $session, 'connected' => ! config('gateway.enabled'), 'gate_state' => config('gateway.enabled') ? 'unknown' : 'closed', 'started_ms' => $this->ms(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('kiosk_sessions')->where('id', $session)->update(['active_operation_id' => $id, 'updated_at' => now()]);

        return $id;
    }

    public function expire(object $op): void
    {
        if ($op->deadline_ms !== null && $op->deadline_ms <= $this->ms()) {
            DB::table('bottle_submissions')->where('id', $op->id)->where('deadline_ms', '<=', $this->ms())->update([
                'state' => 'ERROR', 'failure' => 'timeout', 'gate_state' => 'unknown', 'recovery_id' => null, 'deadline_ms' => null, 'updated_at' => now(),
            ]);
        }
    }

    public function snapshot(string $sessionId, string $device): array
    {
        return DB::transaction(fn () => $this->readSnapshot($sessionId, $device), 3);
    }

    private function readSnapshot(string $sessionId, string $device): array
    {
        $session = $this->session($sessionId, $device);
        $op = DB::table('bottle_submissions')->where('id', $session->active_operation_id)->first();
        $this->expire($op);
        $op = DB::table('bottle_submissions')->where('id', $op->id)->first();
        if (config('gateway.enabled') && $op->connected && $session->status !== 'completed') {
            $link = DB::table('gateway_links')->where('device_id', $device)->first();
            if (! $link || ! $link->last_seen_at || Carbon::parse($link->last_seen_at)->lt(now()->subSeconds(8))) {
                $this->patch($op->id, ['state' => 'ERROR', 'failure' => 'disconnected', 'connected' => false, 'gate_state' => 'unknown', 'deadline_ms' => null, 'recovery_id' => null]);
                $op = DB::table('bottle_submissions')->where('id', $op->id)->first();
            }
        }
        $measurement = DB::table('sensor_measurements')->where('submission_id', $op->id)->orderByDesc('id')->first();
        $transactions = DB::table('local_transactions as t')->join('bottle_submissions as b', 'b.id', '=', 't.submission_id')->where('b.session_id', $sessionId)->orderBy('t.created_at')->orderBy('b.started_ms')->orderBy('t.id')->select('t.*')->get();

        return ['session' => $session, 'bottle' => [
            'phase' => $op->state, 'sessionId' => $sessionId, 'operationId' => $op->id, 'connected' => (bool) $op->connected,
            'gate' => $op->gate_state, 'count' => DB::table('bottle_submissions')->where('session_id', $sessionId)->where('physical_confirmed', true)->count(),
            'passageObserved' => DB::table('operation_events')->where('submission_id', $op->id)->where('type', 'passage_observed')->exists(),
            'inspectionCanContinue' => SerialEvidence::enabled() && config('gateway.manual_passage') && $op->state === 'INSPECTING' && (bool) $op->connected,
            'weightGrams' => $measurement?->weight_grams, 'removalConfirmed' => (bool) $op->removal_confirmed, 'recoveryId' => $op->recovery_id,
            'failure' => $op->failure, 'deadline' => $op->deadline_ms, 'lastEvent' => null,
        ], 'sequence' => $op->last_sequence, 'transactions' => $transactions, 'central' => app(CentralSyncWorker::class)->status($device)];
    }

    public function nextBottle(string $id, string $device): array
    {
        return DB::transaction(function () use ($id, $device) {
            abort_unless(SerialEvidence::enabled() && config('gateway.manual_passage'), 403);
            $session = $this->session($id, $device);
            abort_unless($session->status === 'active', 409);
            $op = $this->operation($session->active_operation_id, $device);
            abort_unless($op->state === 'INSPECTING' && ! $op->physical_confirmed && DB::table('operation_events')->where('submission_id', $op->id)->where('type', 'passage_observed')->exists(), 409, 'A recorded observation is required.');
            app(SerialEvidence::class)->authorized($session);
            app(GatewayClient::class)->request('/v1/commands', ['commandId' => (string) Str::uuid(), 'operationId' => $op->id, 'action' => 'finish_manual_passage', 'payload' => (object) []]);
            $this->createOperation($id);

            return $this->snapshot($id, $device);
        });
    }

    public function reviewedEnd(string $device, bool $openingReviewed, bool $actuatorDisconnected): void
    {
        abort_unless(SerialEvidence::enabled() && app()->environment(['local', 'testing']) && $openingReviewed && $actuatorDisconnected, 403, 'Operator review is required.');
        Cache::lock('hardware:'.$device, 30)->block(5, function () use ($device) {
            $session = DB::table('kiosk_sessions')->where('active_device_id', $device)->first() ?? abort(409, 'No active session.');
            $op = DB::table('bottle_submissions')->where('id', $session->active_operation_id)->first();
            abort_if($op->physical_confirmed || DB::table('local_transactions')->where('submission_id', $op->id)->exists(), 409, 'A transaction requires normal reconciliation.');
            app(GatewayClient::class)->request('/v1/commands', ['commandId' => (string) Str::uuid(), 'operationId' => $op->id, 'action' => 'reviewed_end', 'payload' => ['operatorReviewed' => true, 'actuatorDisconnected' => true]]);
            DB::transaction(function () use ($session, $op) {
                $this->patch($op->id, ['state' => 'ERROR', 'failure' => 'session_end', 'gate_state' => 'unknown', 'deadline_ms' => null]);
                $this->finish($session->id);
            });
        });
    }

    public function complete(string $id, string $device): array
    {
        $session = $this->session($id, $device);
        if ($session->status === 'completed') {
            return $this->snapshot($id, $device);
        }
        $op = $this->operation($session->active_operation_id, $device);
        if (SerialEvidence::enabled() && $op->state === 'WAITING') {
            app(GatewayClient::class)->request('/v1/commands', ['commandId' => (string) Str::uuid(), 'operationId' => $op->id, 'action' => 'release_operation', 'payload' => (object) []]);
            $this->finish($id);

            return $this->snapshot($id, $device);
        }
        if (SerialEvidence::enabled() && config('gateway.manual_passage') && $op->state === 'INSPECTING' && DB::table('operation_events')->where('submission_id', $op->id)->where('type', 'passage_observed')->exists()) {
            app(GatewayClient::class)->request('/v1/commands', ['commandId' => (string) Str::uuid(), 'operationId' => $op->id, 'action' => 'finish_manual_passage', 'payload' => (object) []]);
            $this->finish($id);

            return $this->snapshot($id, $device);
        }
        if ((! config('gateway.enabled') && $op->state === 'WAITING') || $op->safe_reset_confirmed) {
            $this->finish($id);
        } else {
            DB::table('kiosk_sessions')->where('id', $id)->update(['status' => 'completion_requested', 'updated_at' => now()]);
            $this->patch($op->id, ['state' => 'ERROR', 'failure' => 'session_end', 'gate_state' => 'unknown', 'deadline_ms' => null, 'recovery_id' => null]);
        }

        return $this->snapshot($id, $device);
    }

    private function finish(string $id): void
    {
        DB::table('kiosk_sessions')->where('id', $id)->update(['status' => 'completed', 'active_device_id' => null, 'completed_at' => now(), 'updated_at' => now()]);
    }

    public function patch(string $id, array $values): void
    {
        DB::table('bottle_submissions')->where('id', $id)->update([...$values, 'updated_at' => now()]);
    }

    public function recovery(string $id, string $device): array
    {
        $op = $this->operation($id, $device);
        abort_unless($op->connected && (in_array($op->state, ['ERROR', 'DEPOSIT_CONFIRMED']) || ($op->state === 'WAITING_REMOVAL' && $op->removal_confirmed)), 409, 'Recovery is not safe in this state.');
        $this->patch($id, ['recovery_id' => (string) Str::uuid(), 'deadline_ms' => $this->ms() + config('kiosk.event_timeout_ms')]);

        return $this->snapshot($op->session_id, $device);
    }

    public function event(array $event, string $device): array
    {
        $hash = hash('sha256', json_encode($event, JSON_THROW_ON_ERROR));
        $session = $this->session($event['sessionId'], $device);
        $old = DB::table('operation_events')->where('id', $event['eventId'])->first();
        if ($old) {
            abort_unless($old->submission_id === $event['operationId'] && hash_equals($old->payload_hash, $hash), 409, 'Event ID conflict.');

            return $this->snapshot($session->id, $device);
        }
        $op = $this->operation($event['operationId'], $device);
        abort_unless($op->session_id === $session->id, 409, 'Event session mismatch.');
        abort_unless($event['sequence'] > $op->last_sequence && $event['occurredAt'] >= $op->started_ms && $event['occurredAt'] >= $this->ms() - 15000 && $event['occurredAt'] <= $this->ms() + 2000, 409, 'Stale or unordered event.');
        abort_unless($op->connected || $event['type'] === 'device_error', 409, 'Device is disconnected.');
        $type = $event['type'];
        if (SerialEvidence::enabled()) {
            abort_unless(($event['source'] ?? null) === 'usb-serial' && in_array($type, ['bottle_detected', 'measurement_received', 'passage_observed', 'device_error']), 403, 'Physical acceptance is not commissioned.');
            if ($type === 'measurement_received') {
                app(SerialEvidence::class)->weight($event['evidence'] ?? []);
            }
            if ($type === 'passage_observed') {
                app(SerialEvidence::class)->passage($session, $op);
                // Passage is an observation only. Material, collection and gate feedback
                // have not been commissioned; manual mode must not promote this evidence.
            }
        }
        $state = $op->state;
        $patch = [];
        switch ($type) {
            case 'bottle_detected': abort_unless($state === 'WAITING' && $session->status === 'active', 409, 'Detection is not permitted.');
                $patch = ['state' => 'DETECTED'];
                break;
            case 'measurement_received': abort_unless(in_array($state, ['DETECTED', 'INSPECTING']), 409, 'Measurement is not permitted.');
                $patch = ['state' => 'INSPECTING'];
                break;
            case 'passage_observed': abort_unless(SerialEvidence::enabled() && $state === 'INSPECTING', 409, 'Measured inspection is required.');
                break;
            case 'validation_accepted': abort_unless($state === 'INSPECTING', 409, 'Inspection is required.');
                abort_unless(DB::table('sensor_measurements')->where('submission_id', $op->id)->exists(), 409, 'Measured weight is required.');
                $patch = ['state' => 'ELIGIBLE', 'eligibility' => 'accepted'];
                break;
            case 'validation_rejected': abort_unless(in_array($state, ['DETECTED', 'INSPECTING']), 409, 'Rejection is not permitted.');
                $patch = ['state' => 'REJECTED', 'eligibility' => 'rejected', 'rejection_reason' => $event['reason']];
                break;
            case 'accept_command_acknowledged': abort_unless($state === 'ELIGIBLE', 409, 'Eligibility is required.');
                abort_if($session->resident_ref === 'unidentified' || $session->status !== 'active', 403, 'Resident authentication is required.');
                $patch = ['state' => 'GATE_OPERATING', 'gate_state' => 'acknowledged'];
                break;
            case 'gate_open_confirmed': abort_unless($state === 'GATE_OPERATING' && $op->gate_state === 'acknowledged', 409, 'Command acknowledgment is required.');
                $patch = ['gate_state' => 'open'];
                break;
            case 'deposit_confirmed':
                abort_unless($state === 'GATE_OPERATING' && $op->gate_state === 'open' && $op->eligibility === 'accepted', 409, 'Eligible physical deposit is required.');
                abort_if($op->physical_confirmed, 409, 'Deposit already confirmed.');
                $patch = ['state' => 'DEPOSIT_CONFIRMED', 'physical_confirmed' => true, 'eligibility' => 'accepted'];
                break;
            case 'bottle_removed': abort_unless(in_array($state, ['REJECTED', 'WAITING_REMOVAL']) && ! $op->removal_confirmed, 409, 'Removal is not permitted.');
                $patch = ['state' => 'WAITING_REMOVAL', 'removal_confirmed' => true];
                break;
            case 'bin_full': $patch = ['state' => 'ERROR', 'failure' => 'bin_full', 'gate_state' => 'unknown', 'recovery_id' => null];
                break;
            case 'device_error': $patch = ['state' => 'ERROR', 'failure' => $event['reason'], 'gate_state' => 'unknown', 'recovery_id' => null, 'connected' => $event['reason'] !== 'disconnected'];
                break;
            case 'reset_complete':
                abort_unless($op->recovery_id && hash_equals($op->recovery_id, $event['recoveryId']) && (in_array($state, ['ERROR', 'DEPOSIT_CONFIRMED']) || ($state === 'WAITING_REMOVAL' && $op->removal_confirmed)), 409, 'Safe recovery confirmation is required.');
                $patch = ['safe_reset_confirmed' => true, 'state' => 'WAITING', 'gate_state' => 'closed', 'failure' => null, 'recovery_id' => null];
                break;
            default: abort(422, 'Unknown event.');
        }
        DB::table('operation_events')->insert(['id' => $event['eventId'], 'submission_id' => $op->id, 'sequence' => $event['sequence'], 'type' => $type, 'payload_hash' => $hash, 'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_ms' => $event['occurredAt'], 'created_at' => now(), 'updated_at' => now()]);
        $this->patch($op->id, [...$patch, 'last_sequence' => $event['sequence'], 'deadline_ms' => in_array($type, ['bin_full', 'device_error', 'reset_complete', 'deposit_confirmed', 'passage_observed']) ? null : $this->ms() + ($type === 'validation_accepted' ? 180000 : config('kiosk.event_timeout_ms'))]);
        if ($type === 'measurement_received') {
            DB::table('sensor_measurements')->insert(['submission_id' => $op->id, 'event_id' => $event['eventId'], 'weight_grams' => $event['weightGrams'], 'unit' => 'g', 'measurement_data' => json_encode(['weight' => $event['weightGrams'], 'unit' => 'g', 'source' => $event['source'] === 'usb-serial' ? 'usb-serial' : 'simulated', ...($event['source'] === 'usb-serial' ? ['evidence' => $event['evidence']] : [])]), 'created_at' => now(), 'updated_at' => now()]);
        }
        if ($type === 'deposit_confirmed') {
            app(DemoPoints::class)->propose(DB::table('bottle_submissions')->where('id', $op->id)->first(), $event['eventId']);
        }
        if ($type === 'reset_complete') {
            if ($session->status === 'completion_requested' || $session->resident_ref === 'unidentified' || str_starts_with($session->resident_ref, 'resident:')) {
                $this->finish($session->id);
            } else {
                $this->createOperation($session->id);
            }
        }

        return $this->snapshot($session->id, $device);
    }
}
