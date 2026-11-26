<?php

namespace App\Services;

use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Log;
use PDO;

/** One operator-armed login send; no process-wide SMS mode change and no automatic retry. */
class SupervisedLoginSms
{
    public function send(PDO $db, string $purpose, string $reference, string $phone, string $code): bool
    {
        if (! config('resident.supervised_sms_enabled') || ! app()->environment('local') || config('resident.sms_driver') !== 'mock' || config('session.cookie') !== 'smartcycle_resident_tunnel' || $purpose !== 'login') {
            return false;
        }
        $path = storage_path('framework/supervised-login-sms');
        if (! is_file($path)) {
            return false;
        }
        $file = fopen($path, 'r+');
        abort_unless($file && flock($file, LOCK_EX), 503);
        try {
            $grant = json_decode(Crypt::decryptString(stream_get_contents($file)), true, flags: JSON_THROW_ON_ERROR);
            if (($grant['state'] ?? '') !== 'armed' || ($grant['expiresAt'] ?? 0) <= time() || ! hash_equals($grant['phoneHash'], hash('sha256', $phone))) {
                return false;
            }
            // Persist consumption BEFORE network I/O. A failed/uncertain send cannot reuse this grant.
            $grant['state'] = 'consumed';
            $grant['reference'] = $reference;
            rewind($file);
            ftruncate($file, 0);
            fwrite($file, Crypt::encryptString(json_encode($grant, JSON_THROW_ON_ERROR)));
            fflush($file);
        } finally {
            flock($file, LOCK_UN);
            fclose($file);
        }
        $original = ['resident.sms_real_enabled' => config('resident.sms_real_enabled'), 'resident.textbee_operator_confirmed' => config('resident.textbee_operator_confirmed')];
        try {
            config(['resident.sms_real_enabled' => true, 'resident.textbee_operator_confirmed' => true]);
            $sms = app(TextBeeSms::class);
            Log::info('Supervised login SMS preflight', ['reference' => $reference, 'driver' => config('resident.sms_driver'), 'configurationCached' => app()->configurationIsCached(), 'readiness' => $sms->readiness()]);
            $connection = $sms->connectivity();
            if (! $connection['ready']) {
                Log::warning('Supervised login SMS rejected before submission', ['reference' => $reference, 'stage' => 'device_preflight', 'reason' => $connection['reason'], 'httpStatus' => $connection['httpStatus'] ?? null, 'authorizationConsumed' => true, 'submissionAttempted' => false]);
                abort(503, 'Supervised SMS device preflight failed.');
            }
            app(TextBeeSms::class)->send($db, $reference, $phone, $code);
        } finally {
            config($original);
        }

        return true;
    }
}
