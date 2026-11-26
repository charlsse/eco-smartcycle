<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

class HealthController extends Controller
{
    public function __invoke(): JsonResponse
    {
        $connected = false;

        try {
            DB::connection()->select('SELECT 1');
            $connected = true;
        } catch (Throwable) {
            // Do not expose database paths, credentials, or exception details.
            Log::warning('Local health check: database unavailable');
        }

        return response()->json([
            'schemaVersion' => '1',
            'service' => 'smartcycle-local-api',
            'status' => $connected ? 'ok' : 'degraded',
            'database' => $connected ? 'connected' : 'unavailable',
        ], $connected ? 200 : 503)->header('Cache-Control', 'no-store');
    }
}
