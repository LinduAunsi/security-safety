<?php

use App\Models\User;
use App\SsoTicket;
use Illuminate\Support\Facades\Artisan;

// Uji SSO di lokal tanpa portal Safety: php artisan sso:tiket 1001 → buka URL yang dicetak.
Artisan::command('sso:tiket {nik}', function (string $nik) {
    $this->line(rtrim(config('app.url'), '/').'/sso#tiket='.SsoTicket::make($nik));
})->purpose('Buat tiket SSO uji sekali pakai (berlaku 60 detik)');

// Admin pertama (atau mengaktifkan kembali admin): php artisan akun:admin 2001 "Nama Admin"
Artisan::command('akun:admin {nik} {nama}', function (string $nik, string $nama) {
    User::updateOrCreate(['nik' => trim($nik)], ['name' => $nama, 'role' => 'admin', 'active' => true]);
    $this->info("Admin $nik ($nama) siap. Centang akses Safety Security untuk NIK ini di portal Safety.");
})->purpose('Buat atau aktifkan akun admin Security');
