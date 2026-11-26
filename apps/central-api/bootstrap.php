<?php

// Independent route table, environment, storage and caches; reuse the locked Laravel runtime.
require_once __DIR__.'/../local-api/vendor/autoload.php';

use App\Exceptions\MobileAlreadyRegistered;
use App\Exceptions\ResidentSmsUnavailable;
use App\Http\Middleware\ResidentBoundary;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

foreach (['services', 'packages', 'config', 'routes', 'events'] as $cache) {
    $key = 'APP_'.strtoupper($cache).'_CACHE';
    putenv($key.'=../central-api/storage/bootstrap/'.$cache.'.php');
    $_ENV[$key] = '../central-api/storage/bootstrap/'.$cache.'.php';
}
$app = Application::configure(basePath: __DIR__.'/../local-api')
    ->withRouting(web: __DIR__.'/routes.php', api: __DIR__.'/device-routes.php', apiPrefix: 'device-api', commands: __DIR__.'/console.php')
    ->withMiddleware(function (Middleware $middleware) {
        // Only the dedicated loopback resident entry may supply scheme/host metadata.
        $middleware->trustProxies(at: ['127.0.0.1'], headers: Request::HEADER_X_FORWARDED_PROTO | Request::HEADER_X_FORWARDED_HOST);
        $middleware->web(prepend: [ResidentBoundary::class]);
    })
    ->withExceptions(function (Exceptions $exceptions) {
        $exceptions->shouldRenderJsonWhen(fn () => true);
        $exceptions->render(function (Throwable $e, Request $request) {
            if ($e instanceof MobileAlreadyRegistered) {
                return response()->json(['error' => ['code' => 'mobile_already_registered', 'message' => $e->getMessage()]], 409);
            }
            if ($e instanceof ResidentSmsUnavailable) {
                return response()->json(['error' => ['code' => 'sms_unavailable', 'message' => $e->getMessage(), 'requestId' => $e->requestId]], 503);
            }
            $status = $e instanceof ValidationException ? 422 : ($e instanceof HttpExceptionInterface ? $e->getStatusCode() : 500);

            return response()->json(['error' => ['message' => $status >= 500 ? 'Account service is unavailable. Please try again later.' : $e->getMessage()]], $status, $e instanceof HttpExceptionInterface ? $e->getHeaders() : []);
        });
    })->create();
$app->useEnvironmentPath(__DIR__);
$app->usePublicPath(__DIR__.'/public');
$app->useStoragePath(__DIR__.'/storage');

return $app;
