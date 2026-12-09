<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Laravel\Sanctum\HasApiTokens;

/**
 * Akun Security. Tanpa password: masuk hanya lewat SSO dari portal Safety (tiket berisi NIK).
 * role: petugas (scan), admin (+ riwayat, export, QR, kelola akun).
 */
#[Fillable(['nik', 'name', 'role', 'active'])]
class User extends Authenticatable
{
    use HasApiTokens;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['active' => 'boolean'];
    }

    protected function nik(): Attribute
    {
        return Attribute::make(set: fn (?string $value): string => trim((string) $value));
    }
}
