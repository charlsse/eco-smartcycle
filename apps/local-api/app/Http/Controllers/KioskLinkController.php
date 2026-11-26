<?php

namespace App\Http\Controllers;

use App\Services\CentralClient;
use App\Services\CentralFailure;
use App\Services\KioskOperations;
use App\Services\SerialEvidence;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class KioskLinkController extends Controller
{
    private function inspected(object $op): bool
    {
        if (SerialEvidence::enabled()) {
            if (config('gateway.manual_passage')) {
                return $op->connected && in_array($op->state, ['WAITING', 'DETECTED', 'INSPECTING'], true);
            }
            // Calibrated inspection permits account pairing only, never material
            // acceptance, servo control or a reward transaction.
            return $op->state === 'INSPECTING' && $op->connected
                && DB::table('sensor_measurements')->where('submission_id', $op->id)->exists();
        }

        return $op->state === 'ELIGIBLE' && $op->connected && $op->gate_state === 'closed';
    }

    private function request(Request $r, string $path, ?array $body = null): array
    {
        abort_unless(app()->environment(['local', 'testing']) && (config('kiosk.simulation_enabled') || SerialEvidence::enabled()) && in_array(config('central.driver'), ['resident-mock', 'resident-https-mock', 'resident-loopback'], true), 403, 'Resident linking is disabled.');
        try {
            return app(CentralClient::class)->request($r->attributes->get('device')->id, $path, $body, $r->header('Idempotency-Key'));
        } catch (CentralFailure $e) {
            abort($e->httpStatus >= 400 ? $e->httpStatus : 503, 'Resident linking is unavailable.');
        }
    }

    public function create(Request $r)
    {
        abort_unless($r->all() === [], 422);
        $device = $r->attributes->get('device')->id;
        $session = DB::table('kiosk_sessions')->where('active_device_id', $device)->first();
        abort_unless($session && $session->resident_ref === 'unidentified' && $session->status === 'active', 409, 'Start bottle inspection first.');
        $op = app(KioskOperations::class)->operation($session->active_operation_id, $device);
        abort_unless($this->inspected($op), 409, 'Bottle inspection is required before identification.');

        return $this->request($r, '/links', ['sessionId' => $session->id]);
    }

    public function current(Request $r)
    {
        $session = DB::table('kiosk_sessions')->where('active_device_id', $r->attributes->get('device')->id)->first();
        if (! $session || $session->resident_ref === 'unidentified') {
            return response()->json(['link' => null]);
        }
        abort_unless(str_starts_with($session->resident_ref, 'resident:'), 409, 'An unresolved legacy session requires the original identification mode.');

        return ['link' => $this->request($r, '/sessions/'.$session->id.'/link')];
    }

    public function status(Request $r, string $id)
    {
        return $this->request($r, '/links/'.$id);
    }

    public function cancel(Request $r, string $id)
    {
        return $this->request($r, '/links/'.$id.'/cancel', []);
    }

    public function activate(Request $r, string $id)
    {
        abort_unless($r->all() === [], 422);
        $device = $r->attributes->get('device')->id;
        // Check local ownership before activating the authority's admission lease.
        $existing = DB::table('kiosk_sessions')->where('active_device_id', $device)->first();
        abort_unless($existing && $existing->status === 'active', 409, 'No active inspected session.');
        $op = app(KioskOperations::class)->operation($existing->active_operation_id, $device);
        abort_unless($this->inspected($op), 409, 'Bottle must remain inspected before linking.');
        $status = $this->request($r, '/links/'.$id);
        abort_if($existing && $existing->id !== $status['sessionId'], 409, 'An unresolved machine session exists.');
        $link = $this->request($r, '/links/'.$id.'/activate', []);
        $ops = app(KioskOperations::class);
        $session = $link['sessionId'];
        $old = DB::table('kiosk_sessions')->where('id', $session)->first();
        if ($old) {
            abort_unless($old->device_id === $device && $old->status !== 'completed', 409, 'Session has ended.');
            DB::table('kiosk_sessions')->where('id', $session)->update(['resident_ref' => $link['residentRef'], 'updated_at' => now()]);
            $ops->patch($op->id, ['deadline_ms' => $ops->ms() + config('kiosk.event_timeout_ms')]);
        } else {
            DB::table('kiosk_sessions')->insert(['id' => $session, 'device_id' => $device, 'active_device_id' => $device, 'resident_ref' => $link['residentRef'], 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
            $ops->createOperation($session);
        }

        return ['source' => 'mock', 'resident' => ['demoId' => $link['residentRef'], 'firstName' => $link['firstName']], 'balance' => ['points' => $link['confirmedPoints'], 'confirmation' => 'mock-confirmed'], 'snapshot' => $ops->snapshot($session, $device)];
    }
}
