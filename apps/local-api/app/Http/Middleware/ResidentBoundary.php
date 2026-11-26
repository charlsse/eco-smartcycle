<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

class ResidentBoundary
{
    public function handle(Request $request, Closure $next)
    {
        abort_unless(app()->environment(['local', 'testing']) && config('resident.enabled'), 503, 'Resident account services are not enabled for this deployment.');
        config(['session.expire_on_close' => true, 'session.http_only' => true]);
        if ($request->isSecure()) {
            config(['session.secure' => true]);
        }
        // Administration is available only from the local machine, never the public tunnel.
        if ($request->is('admin', 'admin/*', 'admin-api/*')) {
            abort_unless(in_array($request->server('REMOTE_ADDR'), ['127.0.0.1', '::1'], true)
                && in_array($request->getHost(), ['127.0.0.1', 'localhost', '[::1]'], true), 403, 'Administration requires local access.');
            if (! $request->isMethod('GET')) {
                abort_unless($request->header('Origin') === $request->getSchemeAndHttpHost(), 403, 'Request origin is not allowed.');
                abort_unless($request->isJson(), 415, 'JSON is required.');
            }
            $response = $next($request);
            $response->headers->set('Cache-Control', 'no-store, private');
            $response->headers->set('Referrer-Policy', 'no-referrer');
            $response->headers->set('X-Content-Type-Options', 'nosniff');
            $response->headers->set('X-Frame-Options', 'DENY');
            $response->headers->set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
            return $response;
        }
        // Same-origin browser API only, independent of CORS and CSRF. No device cookies accepted.
        if (! $request->isMethod('GET')) {
            abort_unless($request->header('Origin') === config('resident.origin'), 403, 'Request origin is not allowed.');
            abort_unless($request->isJson(), 415, 'JSON is required.');
        }
        $response = $next($request);
        $response->headers->set('Cache-Control', 'no-store, private');
        $response->headers->set('Referrer-Policy', 'no-referrer');
        $response->headers->set('X-Content-Type-Options', 'nosniff');

        return $response;
    }
}
