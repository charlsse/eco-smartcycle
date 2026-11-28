<?php

namespace App\Http\Middleware;

use App\Services\SerialEvidence;
use Closure;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

class IdempotentWrite
{
    public function handle(Request $request, Closure $next)
    {
        if (SerialEvidence::enabled()) {
            return Cache::lock('hardware:'.$request->attributes->get('device')->id, 30)
                ->block(5, fn () => $this->handleLocked($request, $next));
        }

        return $this->handleLocked($request, $next);
    }

    private function handleLocked(Request $request, Closure $next)
    {
        $key = $request->header('Idempotency-Key');
        abort_unless(is_string($key) && preg_match('/\A[a-zA-Z0-9-]{1,100}\z/', $key), 422, 'A valid Idempotency-Key is required.');
        $device = $request->attributes->get('device')->id;
        $fingerprint = hash('sha256', $request->method().'|'.$request->path().'|'.$request->getContent());

        return DB::transaction(function () use ($request, $next, $key, $device, $fingerprint) {
            // Acquire SQLite's writer lock before any read-modify-write operation.
            DB::table('devices')->where('id', $device)->update(['updated_at' => now()]);
            $old = DB::table('api_requests')->where('device_id', $device)->where('key', $key)->first();
            if ($old) {
                abort_unless(hash_equals($old->fingerprint, $fingerprint), 409, 'Idempotency key was reused with a different request.');

                return response()->json(json_decode($old->response, true), $old->http_status)->header('Idempotency-Replayed', 'true');
            }
            $response = $next($request);
            // Laravel's routing pipeline renders exceptions before returning here.
            // Throw the rendered response to force rollback, then preserve its status/body.
            if ($response->getStatusCode() >= 400) {
                throw new HttpResponseException($response);
            }
            if ($response->getStatusCode() < 400) {
                DB::table('api_requests')->insert([
                    'device_id' => $device, 'key' => $key, 'fingerprint' => $fingerprint,
                    'response' => $response->getContent(), 'http_status' => $response->getStatusCode(), 'created_at' => now(), 'updated_at' => now(),
                ]);
            }

            return $response;
        }, 3);
    }
}
