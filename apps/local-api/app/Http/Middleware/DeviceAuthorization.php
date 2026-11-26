<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class DeviceAuthorization
{
    public function handle(Request $request, Closure $next)
    {
        $token = $request->bearerToken();
        $device = $token ? DB::table('devices')->where('token_hash', hash('sha256', $token))->where('enabled', true)->first() : null;
        abort_unless($device, 401, 'Device authorization required.');
        $request->attributes->set('device', $device);

        return $next($request);
    }
}
