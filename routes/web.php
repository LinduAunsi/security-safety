<?php

use Illuminate\Support\Facades\Route;

// Aplikasi React hasil `npm run build` (public/index.html) untuk semua halaman selain /api.
Route::get('/{any?}', function () {
    $index = public_path('index.html');
    abort_unless(file_exists($index), 503, 'Tampilan belum di-build. Jalankan `npm run build` terlebih dahulu.');

    return response()->file($index);
})->where('any', '^(?!api/).*');
