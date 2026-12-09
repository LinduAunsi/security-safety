// HTTPS untuk jaringan kantor: browser HP hanya mengizinkan kamera (scan QR) dan GPS di halaman HTTPS.
// Menerima https://<IP>:3000 lalu meneruskan ke Laravel di 127.0.0.1:3001 (php artisan serve).
// Sertifikat: storage/ssl/cert.pem + key.pem (cara membuat: README, bagian HTTPS).
// ponytail: sertifikat buatan sendiri = peringatan "tidak aman" sekali per HP; hilang setelah pakai domain sendiri.
import { readFileSync } from 'node:fs'
import http from 'node:http'
import https from 'node:https'

const PORT = Number(process.env.HTTPS_PORT || 3000)
const TARGET = { host: '127.0.0.1', port: Number(process.env.LARAVEL_PORT || 3001) }
const ssl = new URL('./storage/ssl/', import.meta.url)

https
  .createServer({ cert: readFileSync(new URL('cert.pem', ssl)), key: readFileSync(new URL('key.pem', ssl)) }, (req, res) => {
    const headers = { ...req.headers, 'x-forwarded-proto': 'https', 'x-forwarded-for': req.socket.remoteAddress ?? '' }
    const up = http.request({ ...TARGET, method: req.method, path: req.url, headers }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers)
      r.pipe(res)
    })
    up.on('error', () => {
      if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('Laravel (port 3001) belum menyala. Jalankan mulai_sistem.bat.')
    })
    req.pipe(up)
  })
  .listen(PORT, '0.0.0.0', () => console.log(`Safety Security HTTPS: https://<IP-komputer>:${PORT}  ->  http://127.0.0.1:${TARGET.port}`))
