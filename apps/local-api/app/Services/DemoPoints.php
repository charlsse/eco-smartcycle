<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class DemoPoints
{
    public function propose(object $submission, string $eventId): void
    {
        abort_unless($submission->eligibility === 'accepted' && $submission->physical_confirmed, 409, 'Deposit is not eligible for points.');
        $measurement = DB::table('sensor_measurements')->where('submission_id', $submission->id)->orderByDesc('id')->first();
        abort_unless($measurement, 409, 'A measurement is required.');
        $rate = config('kiosk.demo_points_per_bottle');
        $points = filter_var($rate, FILTER_VALIDATE_INT, ['options' => ['min_range' => 0, 'max_range' => 1000000]]);
        $points = $rate === null || $rate === '' || $points === false ? null : $points;
        $physical = SerialEvidence::enabled();
        // The existing central API only accepts mock-kiosk proposals. Never
        // send a real USB deposit through that mock reward contract.
        if ($physical) {
            $points = null;
        }
        $id = (string) Str::uuid();
        DB::table('local_transactions')->insert([
            'id' => $id, 'submission_id' => $submission->id, 'measurement_id' => $measurement->id, 'event_correlation_id' => $eventId,
            'proposed_points' => $points, 'confirmed_points' => null, 'rate_label' => 'DEMONSTRATION ONLY — not an approved conversion rate',
            'status' => $physical || ($points === null && ! config('central.enabled')) ? 'awaiting_rate' : 'pending_confirmation', 'sync_status' => 'pending', 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('sync_outbox')->insert([
            'id' => (string) Str::uuid(), 'transaction_id' => $id, 'status' => $physical || ($points === null && ! config('central.enabled')) ? 'waiting_configuration' : 'pending',
            'payload' => json_encode(['transaction_id' => $id, 'source' => $physical ? 'usb-serial' : 'mock-kiosk', 'proposed_points' => $points], JSON_THROW_ON_ERROR),
            'attempts' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }
}
