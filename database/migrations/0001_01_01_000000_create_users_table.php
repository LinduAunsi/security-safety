<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

// Akun Security. Tanpa password/email: masuk hanya lewat SSO portal Safety (tiket berisi NIK).
// Akun tidak dihapus (namanya tercatat di riwayat), cukup active = false.
return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared(<<<'SQL'
create table users (
  id bigint generated always as identity primary key,
  nik text not null unique check (nik <> '' and nik = btrim(nik)),
  name text not null check (btrim(name) <> ''),
  role text not null default 'petugas' check (role in ('petugas', 'admin')),
  active boolean not null default true,
  remember_token varchar(100),
  created_at timestamp(0),
  updated_at timestamp(0)
);
SQL);
    }

    public function down(): void
    {
        DB::unprepared('drop table users');
    }
};
