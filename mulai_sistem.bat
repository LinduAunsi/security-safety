@echo off
title Patroli Security System
cd /d "D:\YAHATA\Sistem Security Barcode"

start "Flask Waitress Server" cmd /k "python app.py"
timeout /t 2 /nobreak >nul
start "Cloudflare Tunnel" cmd /k "cloudflared tunnel --url http://localhost:3000"

echo Server dan Cloudflare Tunnel sudah dijalankan di jendela terpisah.
echo Buka jendela "Cloudflare Tunnel" untuk menyalin URL https://...trycloudflare.com
pause