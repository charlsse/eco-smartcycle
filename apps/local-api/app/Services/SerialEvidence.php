<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;

/** Independent backend checks for sensor observations; never grants material or gate approval. */
class SerialEvidence
{
    public static function enabled(): bool
    {
        return config('gateway.enabled') && config('gateway.driver') === 'usb-serial';
    }

    public function configuration(): array
    {
        $path = config('gateway.calibration_file');
        abort_unless(is_string($path) && is_file($path), 409, 'Reviewed calibration is required.');
        $c = json_decode(file_get_contents($path), true, 16, JSON_THROW_ON_ERROR);
        abort_unless(is_array($c) && ($c['reviewed'] ?? false) === true && is_string($c['id'] ?? null), 409, 'Reviewed calibration is required.');
        foreach (['tareRaw', 'countsPerGram', 'maxSpreadGrams', 'minGrams', 'maxGrams', 'passageBlockedCm', 'passageClearCm'] as $key) {
            abort_unless(isset($c[$key]) && (is_int($c[$key]) || is_float($c[$key])) && is_finite((float) $c[$key]), 409, 'Invalid calibration.');
        }
        abort_unless(abs($c['countsPerGram']) > 0.000001 && abs($c['tareRaw']) < 8388607 && $c['maxSpreadGrams'] > 0 && $c['maxSpreadGrams'] <= 5 && $c['minGrams'] > 0 && $c['maxGrams'] > $c['minGrams'] && $c['maxGrams'] <= 1000 && $c['passageBlockedCm'] >= 2 && $c['passageClearCm'] > $c['passageBlockedCm'] && $c['passageClearCm'] <= 400, 409, 'Invalid calibration.');

        return $c;
    }

    public function weight(array $p): void
    {
        abort_unless(count($p) === 6, 422, 'Stable calibration evidence required.');
        $c = $this->configuration();
        foreach (['weightGrams', 'rawMean', 'rawSpread', 'sampleCount', 'stableMs'] as $key) {
            abort_unless(isset($p[$key]) && (is_int($p[$key]) || is_float($p[$key])) && is_finite((float) $p[$key]), 422, 'Numeric evidence required.');
        }
        abort_unless(($p['calibrationId'] ?? null) === $c['id'] && is_int($p['sampleCount']) && $p['sampleCount'] >= 8 && $p['sampleCount'] <= 24 && is_int($p['stableMs']) && $p['stableMs'] >= 750 && $p['stableMs'] <= 1800, 422, 'Stable calibration evidence required.');
        $grams = ($p['rawMean'] - $c['tareRaw']) / $c['countsPerGram'];
        abort_unless(abs($p['rawMean']) < 8388607 && $p['rawSpread'] >= 0 && $c['maxSpreadGrams'] >= $p['rawSpread'] / abs($c['countsPerGram']) && $grams >= $c['minGrams'] && $grams <= $c['maxGrams'] && abs($grams - $p['weightGrams']) < 0.001, 422, 'Unstable or invalid calibrated weight.');
    }

    public function authorized(object $session): int
    {
        abort_unless($session->status === 'active' && str_starts_with($session->resident_ref, 'resident:'), 403, 'A QR-linked resident session is required.');
        $link = app(CentralClient::class)->request($session->device_id, '/sessions/'.$session->id.'/link');
        abort_unless(($link['source'] ?? null) === 'mock-central' && ($link['status'] ?? null) === 'active' && ($link['sessionId'] ?? null) === $session->id && ($link['residentRef'] ?? null) === $session->resident_ref && ($link['accountStatus'] ?? null) === 'active' && is_int($link['admissionUntil'] ?? null) && $link['admissionUntil'] > time(), 403, 'Linked resident admission has expired or is unavailable.');

        return min($link['admissionUntil'] * 1000, (int) floor(microtime(true) * 1000) + 5000);
    }

    public function passage(object $session, object $operation): void
    {
        $this->authorized($session);
        $measurement = DB::table('sensor_measurements')->where('submission_id', $operation->id)->orderByDesc('id')->first();
        abort_unless($measurement, 409, 'Stable calibrated measurement is required before passage.');
        $evidence = json_decode($measurement->measurement_data, true, flags: JSON_THROW_ON_ERROR);
        abort_unless(($evidence['source'] ?? null) === 'usb-serial', 409, 'Serial measurement is required.');
        $this->weight($evidence['evidence']);
        abort_if(DB::table('operation_events')->where('submission_id', $operation->id)->where('type', 'passage_observed')->exists(), 409, 'Passage has already been observed.');
    }

    public function diagnostics(): array
    {
        try {
            $s = app(GatewayClient::class)->request('/v1/status');
            abort_unless(($s['mode'] ?? null) === 'usb-serial-1' && is_array($s['diagnostics'] ?? null), 503);
            $d = $s['diagnostics'];
            $sensors = is_array($d['sensors'] ?? null) ? $d['sensors'] : [];

            // No COM identity, journal paths, credentials, resident data or arbitrary gateway fields in browser responses.
            return ['mode' => 'usb-serial', 'connection' => $s['connection'] === 'connected' ? 'connected' : 'disconnected', 'calibrated' => ($d['calibrated'] ?? false) === true, 'servoEnabled' => false, 'rewardsEnabled' => false, 'fault' => is_string($d['fault'] ?? null) ? substr($d['fault'], 0, 64) : null, 'presence' => is_bool($sensors['presence'] ?? null) ? $sensors['presence'] : null, 'raw' => is_int($sensors['raw'] ?? null) ? $sensors['raw'] : null, 'weightGrams' => is_numeric($sensors['weightGrams'] ?? null) ? (float) $sensors['weightGrams'] : null, 'distanceCm' => is_numeric($sensors['distanceCm'] ?? null) ? (float) $sensors['distanceCm'] : null, 'passage' => in_array($sensors['passage'] ?? null, ['waiting', 'blocked', 'observed']) ? $sensors['passage'] : 'waiting'];
        } catch (\Throwable) {
            return ['mode' => 'usb-serial', 'connection' => 'disconnected', 'calibrated' => false, 'servoEnabled' => false, 'rewardsEnabled' => false, 'fault' => 'bridge_unavailable'];
        }
    }
}
