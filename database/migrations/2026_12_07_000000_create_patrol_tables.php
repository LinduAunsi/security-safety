<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

// Tabel patroli dari versi Flask (database.py), dibuat hanya bila belum ada agar data lama tetap utuh.
// Kolom nik ditambahkan; data lama nik-nya kosong (dulu petugas hanya mengetik nama).
return new class extends Migration
{
    public function up(): void
    {
        DB::unprepared(<<<'SQL'
create table if not exists checkpoints (
  kode_titik text primary key,
  nama_titik text not null,
  updated_at timestamptz not null default now()
);

create table if not exists patrol_logs (
  id serial primary key,
  tanggal date not null,
  waktu time not null,
  petugas text not null,
  kode_titik text not null,
  nama_titik text not null,
  status text not null,
  catatan text not null default '',
  lat text not null default '',
  lng text not null default '',
  foto_path text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_patrol_logs_tanggal on patrol_logs(tanggal);
create index if not exists idx_patrol_logs_titik on patrol_logs(kode_titik);

alter table patrol_logs add column if not exists nik text;
SQL);
    }

    // Hanya membuang kolom tambahan; data patroli tidak pernah dihapus oleh rollback.
    public function down(): void
    {
        DB::unprepared('alter table patrol_logs drop column if exists nik');
    }
};
