<?php

use Illuminate\Database\QueryException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // Tidak ada halaman login (masuk lewat portal Safety): tamu di /api selalu dapat 401 JSON, bukan redirect.
        $middleware->redirectGuestsTo('/');
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request): bool => $request->is('api/*') || $request->expectsJson(),
        );

        $exceptions->render(function (QueryException $e, Request $request): ?JsonResponse {
            if (! $request->is('api/*') && ! $request->expectsJson()) {
                return null;
            }

            $sqlState = (string) ($e->errorInfo[0] ?? $e->getCode());

            $message = match ($sqlState) {
                '23505' => str_contains($e->getMessage(), 'nik') ? 'NIK sudah dipakai akun lain.' : 'Data sudah dipakai.',
                '23514', '23502', '22P02' => 'Isian tidak valid atau belum lengkap.',
                default => null,
            };

            if ($message === null) {
                return null;
            }

            return response()->json(['message' => $message], 422);
        });
    })->create();
