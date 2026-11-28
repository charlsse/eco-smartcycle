<?php

use App\Http\Controllers\HealthController;
use App\Http\Controllers\KioskController;
use App\Http\Controllers\KioskLinkController;
use App\Http\Controllers\KioskRegistrationController;
use App\Http\Middleware\DeviceAuthorization;
use App\Http\Middleware\IdempotentWrite;
use Illuminate\Support\Facades\Route;

Route::get('/health', HealthController::class);

Route::prefix('v1')->middleware(DeviceAuthorization::class)->group(function () {
    Route::get('/health', HealthController::class);
    Route::get('/readiness', [KioskController::class, 'readiness']);
    Route::get('/links/current', [KioskLinkController::class, 'current']);
    Route::get('/links/{id}', [KioskLinkController::class, 'status'])->whereUuid('id');
    Route::get('/sessions/{id}', [KioskController::class, 'status']);
    Route::get('/submissions/{id}', [KioskController::class, 'submission']);
    Route::get('/transactions/{id}', [KioskController::class, 'transaction']);
    Route::get('/sync/pending', [KioskController::class, 'pending']);
    Route::get('/sync/status', [KioskController::class, 'centralStatus']);
    Route::middleware(IdempotentWrite::class)->group(function () {
        Route::post('/registration/otp/{action}', [KioskRegistrationController::class, 'handle'])->whereIn('action', ['request', 'verify'])->middleware('throttle:20,1,kiosk-registration');
        Route::post('/links', [KioskLinkController::class, 'create']);
        Route::post('/links/{id}/activate', [KioskLinkController::class, 'activate'])->whereUuid('id');
        Route::post('/links/{id}/cancel', [KioskLinkController::class, 'cancel'])->whereUuid('id');
        Route::post('/sessions', [KioskController::class, 'create']);
        Route::post('/sessions/{id}/complete', [KioskController::class, 'complete']);
        Route::post('/sessions/{id}/next', [KioskController::class, 'nextBottle']);
        Route::post('/events', [KioskController::class, 'event']);
        Route::post('/submissions/{id}/recovery', [KioskController::class, 'recovery']);
        Route::post('/submissions/{id}/reconnect', [KioskController::class, 'reconnect']);
    });
});
