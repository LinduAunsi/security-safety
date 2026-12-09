# Safety Security — PT Yahata Fastener Indonesia

Patroli titik keamanan dengan scan barcode/QR. Bagian dari portal **Safety** (bersama Safety Patrol).
Masuk hanya lewat portal Safety (SSO); tidak ada form login sendiri.

- **Petugas**: scan QR titik, status Aman/Temuan, foto bukti (dikompres < 100 KB di HP), GPS + cek radius.
- **Admin**: + riwayat patroli (filter tanggal/status/petugas), Export Excel (logo, foto, Rekap Titik, Rekap Petugas), cetak QR titik, kelola akun.
- Status **Temuan** dikirim ke Telegram bila `TELEGRAM_BOT_TOKEN` dan `TELEGRAM_CHAT_ID` diisi.
- Sesi habis setelah 60 menit tidak dipakai atau saat browser ditutup → login ulang dari portal Safety.

Stack: Laravel 13 + Sanctum, PostgreSQL, React 19 + Vite 8 (sama dengan Safety Patrol).

## Pasang

PHP yang dipakai harus punya ekstensi `pdo_pgsql`, `mbstring`, `fileinfo` (mis. PHP Laragon).

```sh
composer install
copy .env.example .env        # isi DB_*, SSO_SECRET, VITE_SUPERAPPS_URL, TELEGRAM_*
php artisan key:generate
php artisan migrate           # aman untuk database lama: tabel patrol_logs yang sudah ada tidak diubah, hanya ditambah kolom nik
php artisan akun:admin <nik> "<nama>"
npm install
npm run build
```

- `SSO_SECRET` = nilai `SSO_SECRET_SECURITY` di `.env` portal Safety (minimal 32 karakter).
- Di portal Safety: isi `URL_SECURITY` (mis. `https://192.168.2.106:3000`) dan centang akses **Safety Security** untuk NIK yang boleh masuk.
- Setiap NIK juga harus punya akun aktif di sini (menu **AKUN**, khusus admin). Akun yang dibuat lewat menu AKUN ikut
  didaftarkan ke portal (peran user, akses Safety Security tercentang) lewat `PORTAL_API_URL` = backend Laravel portal,
  mis. `http://127.0.0.1:8001`. Portal mati = akun tidak dibuat, supaya kedua sistem tetap sama.
- **Jangan** jalankan `php artisan migrate:fresh` di database produksi: perintah itu menghapus semua tabel, termasuk data patroli.

## Jalankan

`mulai_sistem.bat` → Laravel di `127.0.0.1:3001` + `node https.mjs` (HTTPS di `0.0.0.0:3000`), dibuka lewat jaringan kantor
sebagai `https://<IP>:3000`. HTTPS wajib: tanpa itu browser HP memblokir kamera (scan QR) dan GPS.

Sertifikat ada di `storage/ssl/` (buatan sendiri, berlaku sampai 2029). HP menampilkan peringatan sekali:
**Lanjutan → Lanjutkan ke situs**. IP komputer berubah = buat ulang sertifikat (ganti IP-nya):

```sh
"C:\Program Files\Git\usr\bin\openssl.exe" req -x509 -newkey rsa:2048 -nodes -days 825 -keyout storage/ssl/key.pem -out storage/ssl/cert.pem -subj "/CN=Safety Security" -addext "subjectAltName=IP:192.168.2.183,IP:127.0.0.1,DNS:localhost" -addext "extendedKeyUsage=serverAuth"
```

Pengembangan: `php artisan serve` (port 8000) + `npm run dev` (port 5175, `/api` diteruskan ke 8000).
Uji SSO tanpa portal: `php artisan sso:tiket <nik>` lalu buka URL yang dicetak.

## Data

- Tabel `patrol_logs` (dari versi Flask): data lama tetap; nama petugas lama tanpa NIK.
- Foto bukti: `storage/app/private/photos/YYYY-MM-DD/*.jpg` (path di database: `photos/...`).
- Titik patroli dan koordinatnya: `config/checkpoints.php`; radius: `PATROL_MAX_RADIUS_M`.
- File Excel harian di `logs/` tidak ditulis lagi (Export Excel dari menu riwayat menggantikannya); file lama dibiarkan.

## Tes

```sh
php artisan test              # database patroli_security_test (lihat phpunit.xml)
```
