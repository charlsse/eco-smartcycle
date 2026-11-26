<?php

use App\Http\Middleware\ResidentDeviceBoundary;
use App\Services\CentralFailure;
use App\Services\KioskRegistration;
use App\Services\ResidentAuthority;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;

// Separate machine credential boundary. Never mounts local hardware routes.
Route::middleware([ResidentDeviceBoundary::class, 'throttle:120,1,resident-device'])->group(function () {
    Route::post('/registration/otp/{action}', fn (Request $r, KioskRegistration $registration, string $action) => $registration->handle($r->header('X-Device-Id'), $action, $r->all()))->whereIn('action', ['request', 'verify'])->middleware('throttle:20,1,kiosk-registration');
    Route::get('/readiness', function (Request $r, ResidentAuthority $authority) {
        $authority->linkOrigin();

        return ['schemaVersion' => 'central-proposal-1', 'source' => 'mock-central', 'deviceId' => $r->header('X-Device-Id'), 'ready' => true];
    });
    Route::post('/links', function (Request $r, ResidentAuthority $a) {
        abort_unless(($r->all() === [] || (array_keys($r->all()) === ['sessionId'] && Str::isUuid($r->input('sessionId')))) && Str::isUuid($r->header('Idempotency-Key', '')), 422);

        return $a->createLink($r->header('X-Device-Id'), $r->header('Idempotency-Key'), $r->input('sessionId'));
    });
    Route::get('/links/{id}', fn (Request $r, ResidentAuthority $a, string $id) => $a->link($r->header('X-Device-Id'), $id));
    Route::post('/links/{id}/activate', fn (Request $r, ResidentAuthority $a, string $id) => $a->link($r->header('X-Device-Id'), $id, true));
    Route::post('/links/{id}/cancel', function (Request $r, ResidentAuthority $a, string $id) {
        $a->cancelLink($r->header('X-Device-Id'), $id);

        return ['cancelled' => true];
    });
    Route::get('/sessions/{id}/link', fn (Request $r, ResidentAuthority $a, string $id) => $a->sessionLink($r->header('X-Device-Id'), $id));
    Route::post('/transactions', function (Request $r, ResidentAuthority $a) {
        try {
            return $a->submit($r->header('X-Device-Id'), $r->all(), $r->header('Idempotency-Key', ''));
        } catch (CentralFailure $e) {
            if ($e->reason === 'central_pending') {
                return response()->json(['status' => 'pending', 'source' => 'mock-central'], 202);
            }throw $e;
        }
    });
});
