<?php

// Tanpa CORS: SPA dilayani dari origin yang sama (Vite proxy / Laravel), provisioning antar-server tidak lewat browser.
// Situs lain di browser user jadi tidak bisa membaca jawaban API. Tambahkan origin di sini hanya bila memang ada frontend terpisah.
return [
    'paths' => [],
];
