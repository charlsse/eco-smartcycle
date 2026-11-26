<?php

use App\Http\Controllers\ResidentController;
use Illuminate\Support\Facades\Route;

require __DIR__.'/admin-routes.php';

// No local-api, event, gateway, device or transaction-ingestion routes are registered here.
Route::prefix('resident-api')->middleware('throttle:90,1,resident-all')->group(function () {
    Route::get('/session', [ResidentController::class, 'session']);
    Route::post('/otp/request', [ResidentController::class, 'requestOtp'])->middleware('throttle:10,1,resident-otp-request');
    Route::post('/otp/verify', [ResidentController::class, 'verifyOtp'])->middleware('throttle:20,1,resident-otp-verify');
    Route::post('/login', [ResidentController::class, 'login'])->middleware('throttle:10,1,resident-password');
    Route::post('/password', [ResidentController::class, 'password'])->middleware('throttle:5,1,resident-password-update');
    Route::post('/logout', [ResidentController::class, 'logout']);
    Route::get('/dashboard', [ResidentController::class, 'dashboard']);
    Route::get('/transactions/{id}', [ResidentController::class, 'transaction']);
    Route::patch('/profile', [ResidentController::class, 'profile']);
    Route::post('/links/claim', [ResidentController::class, 'claim'])->middleware('throttle:10,1,resident-action-2');
    Route::post('/redemptions', [ResidentController::class, 'redeem'])->middleware('throttle:5,1,resident-action-3');
});
