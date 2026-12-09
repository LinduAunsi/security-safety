<?php

use App\Http\Controllers\AkunController as A;
use App\Http\Controllers\SecurityController as S;
use Illuminate\Support\Facades\Route;

Route::post('/sso', [S::class, 'sso'])->middleware('throttle:10,1');

Route::middleware('auth:sanctum')->group(function () {
    Route::get('/me', [S::class, 'me']);
    Route::post('/logout', [S::class, 'logout']);
    Route::get('/checkpoints', [S::class, 'checkpoints']);
    Route::get('/status', [S::class, 'status']);
    Route::post('/scan', [S::class, 'scan']);

    Route::middleware('can:admin')->group(function () {
        Route::get('/logs', [S::class, 'logs']);
        Route::get('/photo/{path}', [S::class, 'photo'])->where('path', '.*');
        Route::get('/users', [A::class, 'index']);
        Route::post('/users', [A::class, 'store']);
        Route::patch('/users/{user}', [A::class, 'update'])->whereNumber('user');
    });
});
