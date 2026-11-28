<?php

namespace App\Services;

use Illuminate\Support\Facades\Validator;

class GatewayProtocol
{
    public function event(array $m, string $session): ?array
    {
        $version = SerialEvidence::enabled() ? 'esp32-usb-events-1' : 'esp32-proposal-1';
        Validator::make($m, ['protocolVersion' => 'required|in:'.$version, 'messageId' => 'required|uuid', 'operationId' => 'required|uuid', 'eventType' => 'required|string', 'timestamp' => 'required|integer|min:0', 'sequence' => 'required|integer|min:1', 'payload' => 'present|array'])->validate();
        abort_unless(count($m) === 7 && is_int($m['timestamp']) && is_int($m['sequence']), 422, 'Invalid gateway envelope.');
        $p = $m['payload'];
        if (SerialEvidence::enabled()) {
            abort_unless(in_array($m['eventType'], ['bottle_detected', 'measurement_received', 'passage_observed', 'device_error']), 403, 'Physical acceptance and gate control are not commissioned.');
            if ($m['eventType'] === 'measurement_received') {
                app(SerialEvidence::class)->weight($p);

                return ['schemaVersion' => 'proposal-1', 'source' => 'usb-serial', 'sessionId' => $session, 'operationId' => $m['operationId'], 'eventId' => $m['messageId'], 'sequence' => $m['sequence'], 'occurredAt' => $m['timestamp'], 'type' => 'measurement_received', 'weightGrams' => $p['weightGrams'], 'evidence' => $p];
            }
        }
        $extra = match ($m['eventType']) {
            'measurement_received' => ['weightGrams' => 'required|numeric|min:0|max:1000000'],
            'validation_rejected' => ['reason' => 'required|in:ineligible,inspection_failed'],
            'device_error' => ['reason' => 'required|in:device_failure,sensor_failure,unstable_weight,communication_timeout,gate_failure,disconnected'],
            'command_ack' => ['commandId' => 'required|uuid', 'commandType' => 'required|in:request_accept,request_reset'],
            'reset_complete' => ['commandId' => 'required|uuid', 'recoveryId' => 'required|uuid', 'openingClear' => 'required|accepted', 'gateClosed' => 'required|accepted', 'mechanismIdle' => 'required|accepted', 'binAvailable' => 'required|accepted'],
            'passage_observed' => ['weightEventRequired' => 'required|accepted'],
            'bottle_detected','validation_accepted','gate_open_confirmed','deposit_confirmed','bottle_removed','bin_full' => [],
            default => abort(422, 'Unsupported gateway event.'),
        };
        Validator::make($p, $extra)->validate();
        abort_unless(count($p) === count($extra), 422, 'Unexpected gateway payload.');
        if ($m['eventType'] === 'measurement_received') {
            abort_unless(is_int($p['weightGrams']) || is_float($p['weightGrams']), 422, 'Numeric grams required.');
        }
        if ($m['eventType'] === 'reset_complete') {
            foreach (['openingClear', 'gateClosed', 'mechanismIdle', 'binAvailable'] as $key) {
                abort_unless($p[$key] === true, 422, 'Explicit safety assertions required.');
            }
        }
        if ($m['eventType'] === 'passage_observed') {
            abort_unless($p['weightEventRequired'] === true, 422);
        }
        $type = $m['eventType'];
        if ($type === 'command_ack') {
            if ($p['commandType'] === 'request_reset') {
                return null;
            } $type = 'accept_command_acknowledged';
            $p = [];
        }
        unset($p['commandId']);

        return ['schemaVersion' => 'proposal-1', 'source' => SerialEvidence::enabled() ? 'usb-serial' : 'mock', 'sessionId' => $session, 'operationId' => $m['operationId'], 'eventId' => $m['messageId'], 'sequence' => $m['sequence'], 'occurredAt' => $m['timestamp'], 'type' => $type, ...$p];
    }
}
