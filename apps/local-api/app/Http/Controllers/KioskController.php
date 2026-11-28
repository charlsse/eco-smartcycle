<?php

namespace App\Http\Controllers;

use App\Services\CentralClient;
use App\Services\CentralFailure;
use App\Services\CentralSyncWorker;
use App\Services\KioskOperations;
use App\Services\MockCentralService;
use App\Services\SerialEvidence;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class KioskController extends Controller
{
    public function __construct(private KioskOperations $operations) {}

    private function device(Request $r): string
    {
        return $r->attributes->get('device')->id;
    }

    private function simulation(): void
    {
        abort_unless(config('kiosk.simulation_enabled') && app()->environment(['local', 'testing']), 403, 'Simulation writes are disabled.');
    }

    public function readiness(Request $r)
    {
        return response()->json(['ready' => Schema::hasTable('sync_outbox'), 'mode' => SerialEvidence::enabled() ? 'usb-serial-observations' : 'mock-only', 'simulation_enabled' => config('kiosk.simulation_enabled') && app()->environment(['local', 'testing']), 'approved_rate' => false, 'real_sessions_allowed' => false, 'central' => app(CentralSyncWorker::class)->status($this->device($r)), 'hardware' => SerialEvidence::enabled() ? app(SerialEvidence::class)->diagnostics() : null]);
    }

    public function centralStatus(Request $r)
    {
        return response()->json(app(CentralSyncWorker::class)->status($this->device($r)));
    }

    public function create(Request $r)
    {
        if (SerialEvidence::enabled()) {
            abort_unless(app()->environment(['local', 'testing']) && $r->all() === [], 403, 'Only resident QR sessions are allowed in USB mode.');
        } else {
            $this->simulation();
        }
        if ($r->all() === []) {
            $device = $this->device($r);
            $existing = DB::table('kiosk_sessions')->where('active_device_id', $device)->first();
            if (! $existing) {
                if (SerialEvidence::enabled()) {
                    $hardware = app(SerialEvidence::class)->diagnostics();
                    abort_unless($hardware['connection'] === 'connected' && $hardware['calibrated'] && ! $hardware['fault']
                        && is_bool($hardware['presence']) && is_numeric($hardware['raw']) && is_numeric($hardware['distanceCm']), 503, 'Kiosk temporarily unavailable. Please contact the administrator.');
                }
                abort_unless(config('central.enabled') && in_array(config('central.driver'), ['resident-mock', 'resident-https-mock', 'resident-loopback'], true), 503, 'Resident linking authority is not configured.');
                try {
                    // An unidentified USB inspection is local diagnostics only.
                    // Pairing still contacts Central and verifies its admission;
                    // account-service downtime must not hide physical readings.
                    if (! SerialEvidence::enabled()) {
                        app(CentralClient::class)->ready($device);
                    }
                } catch (CentralFailure $e) {
                    throw new HttpResponseException(response()->json(['error' => [
                        'code' => $e->reason,
                        'message' => 'The machine account service is not ready. Check the local services and retry initialization.',
                    ]], 503));
                }
                $id = (string) Str::uuid();
                DB::table('kiosk_sessions')->insert(['id' => $id, 'device_id' => $device, 'active_device_id' => $device, 'resident_ref' => 'unidentified', 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
                $this->operations->createOperation($id);
            }

            return response()->json($this->operations->snapshot($existing->id ?? $id, $device));
        }
        $r->validate(['qr' => ['required', 'string', 'regex:/\ADEMO-[0-9]{3}\z/']]);
        abort_unless(array_keys($r->all()) === ['qr'], 422, 'Only the demo QR field is accepted.');
        $centralAccount = null;
        if (config('central.enabled')) {
            try {
                $centralAccount = app(CentralClient::class)->identify($this->device($r), $r->string('qr')->toString());
                app(CentralSyncWorker::class)->connectivity($this->device($r), 'online');
            } catch (CentralFailure $e) {
                // Do not claim an offline identity or create a new session from cached data.
                throw new HttpResponseException(response()->json(['error' => ['code' => $e->reason, 'message' => 'Mock central identification is unavailable. No new session was started.']], $e->httpStatus === 422 ? 422 : 503));
            }
        }
        $account = app(MockCentralService::class)->identify($r->string('qr')->toString());
        abort_unless($account, 422, 'Unknown demo resident.');
        $device = $this->device($r);
        $existing = DB::table('kiosk_sessions')->where('active_device_id', $device)->first();
        if ($existing) {
            abort_unless($existing->resident_ref === $account['resident_ref'], 409, 'An unresolved session exists.');
            $id = $existing->id;
        } else {
            $id = (string) Str::uuid();
            DB::table('kiosk_sessions')->insert(['id' => $id, 'device_id' => $device, 'active_device_id' => $device, 'resident_ref' => $account['resident_ref'], 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
            $this->operations->createOperation($id);
        }

        return response()->json(['localSessionId' => $id, 'source' => 'mock', 'resident' => ['demoId' => 'DEMO-001', 'firstName' => $account['first_name']], 'balance' => ['points' => $centralAccount['confirmedPoints'] ?? 120, 'confirmation' => 'mock-confirmed'], 'snapshot' => $this->operations->snapshot($id, $device)]);
    }

    public function status(Request $r, string $id)
    {
        return response()->json($this->operations->snapshot($id, $this->device($r)));
    }

    public function complete(Request $r, string $id)
    {
        return response()->json($this->operations->complete($id, $this->device($r)));
    }

    public function nextBottle(Request $r, string $id)
    {
        abort_unless($r->all() === [], 422);

        return response()->json($this->operations->nextBottle($id, $this->device($r)));
    }

    public function recovery(Request $r, string $id)
    {
        abort_if(config('gateway.enabled'), 403, 'Use the trusted gateway recovery command.');
        $this->simulation();

        return response()->json($this->operations->recovery($id, $this->device($r)));
    }

    public function reconnect(Request $r, string $id)
    {
        abort_if(config('gateway.enabled'), 403, 'Gateway connection state is gateway-owned.');
        $this->simulation();
        $op = $this->operations->operation($id, $this->device($r));
        $this->operations->patch($id, ['connected' => true]);

        return response()->json($this->operations->snapshot($op->session_id, $this->device($r)));
    }

    public function event(Request $r)
    {
        abort_if(config('gateway.enabled'), 403, 'Direct simulation events are disabled while the gateway owns the operation.');
        $this->simulation();
        $r->validate(['schemaVersion' => 'required|in:proposal-1', 'source' => 'required|in:mock', 'sessionId' => 'required|uuid', 'operationId' => 'required|uuid', 'eventId' => 'required|uuid', 'sequence' => 'required|integer|min:1|max:2147483647', 'occurredAt' => 'required|integer|min:0', 'type' => 'required|string']);
        $extra = match ($r->input('type')) {
            'measurement_received' => ['weightGrams' => 'required|numeric|min:0|max:1000000'],
            'validation_rejected' => ['reason' => 'required|in:ineligible,inspection_failed'],
            'device_error' => ['reason' => 'required|in:device_failure,sensor_failure,unstable_weight,communication_timeout,gate_failure,disconnected'],
            'reset_complete' => ['recoveryId' => 'required|uuid', 'openingClear' => 'required|accepted', 'gateClosed' => 'required|accepted', 'mechanismIdle' => 'required|accepted', 'binAvailable' => 'required|accepted'],
            default => [],
        };
        $r->validate($extra);
        foreach (['sequence', 'occurredAt'] as $field) {
            abort_unless(is_int($r->input($field)), 422, 'JSON integer required.');
        }
        if ($r->input('type') === 'measurement_received') {
            abort_unless(is_int($r->input('weightGrams')) || is_float($r->input('weightGrams')), 422, 'Weight must be a JSON number in grams.');
        }
        abort_if(array_diff(array_keys($r->all()), ['schemaVersion', 'source', 'sessionId', 'operationId', 'eventId', 'sequence', 'occurredAt', 'type', ...array_keys($extra)]), 422, 'Unexpected event fields.');
        if ($r->input('type') === 'reset_complete') {
            foreach (['openingClear', 'gateClosed', 'mechanismIdle', 'binAvailable'] as $field) {
                abort_unless($r->input($field) === true, 422, 'Explicit boolean safety assertions required.');
            }
        }

        return response()->json($this->operations->event($r->all(), $this->device($r)));
    }

    public function submission(Request $r, string $id)
    {
        $op = DB::table('bottle_submissions')->where('id', $id)->first() ?? abort(404);
        $this->operations->session($op->session_id, $this->device($r));
        $this->operations->expire($op);
        $op = DB::table('bottle_submissions')->where('id', $id)->first();

        return response()->json(['submission' => $op, 'measurements' => DB::table('sensor_measurements')->where('submission_id', $id)->get()]);
    }

    public function transaction(Request $r, string $id)
    {
        $tx = DB::table('local_transactions as t')->join('bottle_submissions as b', 'b.id', '=', 't.submission_id')->join('kiosk_sessions as s', 's.id', '=', 'b.session_id')->where('t.id', $id)->where('s.device_id', $this->device($r))->select('t.*', 'b.session_id', 's.device_id', 's.resident_ref', 'b.eligibility', 'b.rejection_reason', 'b.physical_confirmed')->first() ?? abort(404);

        return response()->json(['transaction' => $tx, 'measurement' => DB::table('sensor_measurements')->where('id', $tx->measurement_id)->first()]);
    }

    public function pending(Request $r)
    {
        $rows = DB::table('sync_outbox as o')->join('local_transactions as t', 't.id', '=', 'o.transaction_id')->join('bottle_submissions as b', 'b.id', '=', 't.submission_id')->join('kiosk_sessions as s', 's.id', '=', 'b.session_id')->where('s.device_id', $this->device($r))->where('o.status', '!=', 'processed')->select('o.*')->get();

        return response()->json(['mode' => 'mock-only', 'pending_count' => $rows->count(), 'items' => $rows]);
    }
}
