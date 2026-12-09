@echo off
title Safety Security
rem Jalankan dari folder ini. Sebelumnya (sekali / setelah ubah tampilan): npm run build
cd /d "%~dp0"

rem Laravel (tampilan + API) hanya di komputer ini, port 3001.
start "Safety Security - Laravel (3001)" cmd /k "php artisan serve --host=127.0.0.1 --port=3001"

rem HTTPS untuk jaringan kantor di port 3000 (kamera & GPS di HP wajib HTTPS).
rem Alamat ini dipasang di .env portal Safety sebagai URL_SECURITY, mis. https://192.168.2.183:3000
start "Safety Security - HTTPS (3000)" cmd /k "node https.mjs"

echo Safety Security berjalan di https://IP-komputer:3000 . Tutup kedua jendela "Safety Security" untuk menghentikan.
pause
