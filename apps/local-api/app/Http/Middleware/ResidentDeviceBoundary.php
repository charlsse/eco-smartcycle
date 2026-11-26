<?php

namespace App\Http\Middleware;

use App\Services\ResidentAuthority;
use Closure;
use Illuminate\Http\Request;

class ResidentDeviceBoundary
{
    public function handle(Request $r, Closure $next)
    {
        abort_unless(config('resident.remote_device_api') && app()->environment(['local', 'testing']), 503);
        abort_if($r->headers->has('Origin') || $r->headers->has('Cookie'), 403);
        abort_unless($r->isMethod('GET') || $r->isJson(), 415);
        abort_if(strlen($r->getContent()) > 16384, 413);
        app(ResidentAuthority::class)->authorizeDevice($r->header('X-Device-Id', ''), $r->bearerToken() ?? '');
        $response = $next($r);
        $response->headers->set('Cache-Control', 'no-store');

        return $response;
    }
}
