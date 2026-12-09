<?php

// Titik patroli resmi (3 area: Area Luar, Area Dalam, Plant 2). Kode = isi QR yang ditempel di lokasi.
// coords: [lat, lng] untuk cek radius; null = belum diatur (status radius "Tidak Diatur").
return [
    'radius_m' => (float) env('PATROL_MAX_RADIUS_M', 100),

    'titik' => [
        'CHK-LUAR-01-GARDU-PLN' => ['nama' => 'Patroli Area Gardu PLN', 'area' => 'Area Luar', 'coords' => null],
        'CHK-LUAR-02-PARKING-KR2-KARYAWAN' => ['nama' => 'Patroli Area Parking KR2 Karyawan', 'area' => 'Area Luar', 'coords' => null],
        'CHK-LUAR-03-INCOMING-PLANT-2' => ['nama' => 'Patroli Area Incoming Plant 2', 'area' => 'Area Luar', 'coords' => null],
        'CHK-LUAR-04-KANTIN-MUSHOLLA' => ['nama' => 'Patroli Area Kantin / Musholla', 'area' => 'Area Luar', 'coords' => null],
        'CHK-LUAR-05-PARKING-KRU-DELIVERY' => ['nama' => 'Patroli Area Parking Kru Delivery', 'area' => 'Area Luar', 'coords' => null],
        'CHK-DLM-01-LOBBY' => ['nama' => 'Patroli Area Lobby', 'area' => 'Area Dalam', 'coords' => null],
        'CHK-DLM-02-MEET-LT2' => ['nama' => 'Patroli Area R.Meet lt 2', 'area' => 'Area Dalam', 'coords' => null],
        'CHK-DLM-03-KOMPRESSOR-ROOM' => ['nama' => 'Patroli Area Compressor Room', 'area' => 'Area Dalam', 'coords' => null],
        'CHK-DLM-04-OFFICE-DEPAN' => ['nama' => 'Patroli Area Office Depan', 'area' => 'Area Dalam', 'coords' => null],
        'CHK-P2-01-QC-ROOM' => ['nama' => 'Patroli Area QC Room', 'area' => 'Plant 2', 'coords' => null],
        'CHK-P2-02-MESIN-SORTIR' => ['nama' => 'Patroli Area Mesin Sortir', 'area' => 'Plant 2', 'coords' => null],
    ],
];
