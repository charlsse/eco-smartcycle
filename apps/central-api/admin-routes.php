<?php

require_once __DIR__.'/AdminController.php';

use Illuminate\Support\Facades\Route;
use SmartCycle\Admin\AdminController;

Route::get('/admin', fn () => response()->file(__DIR__.'/admin/index.html'));
Route::get('/admin/assets/{file}', function (string $file) {
    abort_unless(in_array($file, ['admin.js', 'admin.css'], true), 404);

    return response()->file(__DIR__.'/admin/'.$file, ['Content-Type' => $file === 'admin.js' ? 'text/javascript' : 'text/css']);
});
Route::prefix('admin-api')->middleware('throttle:120,1,admin-all')->group(function () {
    Route::get('/session', [AdminController::class, 'session']);
    Route::get('/maintenance', [AdminController::class, 'maintenance']);
    Route::post('/login', [AdminController::class, 'login'])->middleware('throttle:5,1,admin-login');
    Route::post('/logout', [AdminController::class, 'logout']);
    Route::get('/data', [AdminController::class, 'data']);
    Route::patch('/{kind}/{id}', [AdminController::class, 'update']);
    Route::get('/export', [AdminController::class, 'export']);
});
