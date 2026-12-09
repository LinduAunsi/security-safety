<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\SsoTicket;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Throwable;

// Endpoint patroli Security. Alur dan bentuk JSON mengikuti versi Flask (app.py) agar layar petugas tidak berubah.
class SecurityController extends Controller
{
    /** Batas ukuran foto setelah dikompres di browser (~95 KB target, 100 KB batas keras). */
    const MAX_FOTO_BYTES = 100 * 1024;

    // Masuk dari portal Safety tanpa password: tiket berisi NIK (lihat app/SsoTicket.php).
    // Portal menentukan BOLEH MASUK; di sini hanya akun ber-NIK yang aktif yang diterima, tanpa buat akun otomatis.
    public function sso(Request $r): array
    {
        $nik = SsoTicket::nik((string) $r->input('tiket'));
        abort_unless($nik, 422, 'Tiket masuk tidak sah, kedaluwarsa, atau sudah dipakai. Buka lagi dari Safety.');
        $u = User::where('nik', $nik)->where('active', true)->first();
        abort_unless($u, 422, "NIK $nik belum terdaftar atau akunnya nonaktif di Security. Hubungi admin.");

        return ['token' => $u->createToken('sso')->plainTextToken];
    }

    public function logout(Request $r): JsonResponse
    {
        $r->user()->currentAccessToken()->delete();

        return response()->json(null, 204);
    }

    /**
     * @return array{nik: string, name: string, role: string}
     */
    public function me(Request $r): array
    {
        return $r->user()->only('nik', 'name', 'role');
    }

    public function checkpoints(): array
    {
        $titik = collect(config('checkpoints.titik'));

        return [
            'checkpoints' => $titik->map(fn ($t) => $t['nama']),
            'areas' => $titik->map(fn ($t) => $t['area']),
            'coords' => $titik->map(fn ($t) => $t['coords'])->filter(),
            'max_radius_meters' => config('checkpoints.radius_m'),
        ];
    }

    public function status(): array
    {
        return [
            'ok' => true,
            'waktu_wib' => now()->format('Y-m-d H:i:s'),
            'telegram_enabled' => $this->telegramAktif(),
            'logo_loaded' => file_exists(public_path('logo-yahata.png')),
        ];
    }

    public function scan(Request $r): array
    {
        $titik = config('checkpoints.titik');
        $d = $r->validate([
            'kode_titik' => ['required', 'string'],
            'status' => ['nullable', Rule::in(['Aman', 'Temuan'])],
            'catatan' => ['nullable', 'string', 'max:2000'],
            'lat' => ['nullable', 'string', 'max:40'],
            'lng' => ['nullable', 'string', 'max:40'],
            'foto_base64' => ['nullable', 'string'],
        ], ['kode_titik.required' => 'Kode titik wajib di-scan atau diisi.']);
        $kode = trim($d['kode_titik']);
        abort_unless(isset($titik[$kode]), 422, "Kode titik '$kode' tidak terdaftar sebagai titik resmi.");
        $foto = $this->fotoJpeg($d['foto_base64'] ?? '');

        $now = now();
        $lat = trim((string) ($d['lat'] ?? '')) ?: '-';
        $lng = trim((string) ($d['lng'] ?? '')) ?: '-';
        [$jarak, $radius] = $this->radius($kode, $lat, $lng);

        $fotoPath = '';
        if ($foto !== null) {
            $fotoPath = 'photos/'.$now->format('Y-m-d').'/'.$now->format('His_u').'_'.preg_replace('/[^A-Za-z0-9_-]/', '_', $kode).'.jpg';
            Storage::put($fotoPath, $foto);
        }

        $record = [
            'tanggal' => $now->format('Y-m-d'),
            'waktu' => $now->format('H:i:s'),
            'petugas' => $r->user()->name,
            'nik' => $r->user()->nik,
            'kode_titik' => $kode,
            'nama_titik' => $titik[$kode]['nama'],
            'status' => $d['status'] ?? 'Aman',
            'catatan' => trim((string) ($d['catatan'] ?? '')) ?: '-',
            'lat' => $lat,
            'lng' => $lng,
            'foto_path' => $fotoPath,
        ];
        DB::table('patrol_logs')->insert($record);

        if ($record['status'] === 'Temuan') {
            $this->kirimTelegram($record, $jarak, $radius);
        }

        return [
            'ok' => true,
            'waktu' => $now->format('Y-m-d H:i:s'),
            'radius_status' => $radius,
            'jarak_m' => $jarak,
            'warning' => $radius === 'Di Luar Radius' ? "Peringatan GPS: posisi $jarak m dari titik {$record['nama_titik']}." : '',
        ];
    }

    public function logs(Request $r): array
    {
        $d = $r->validate([
            'tanggal' => ['nullable', 'date_format:Y-m-d'],
            'tanggal_mulai' => ['nullable', 'date_format:Y-m-d'],
            'tanggal_selesai' => ['nullable', 'date_format:Y-m-d'],
            'status' => ['nullable', 'string'],
            'petugas' => ['nullable', 'string'],
        ]);
        $mulai = $d['tanggal_mulai'] ?? $d['tanggal'] ?? now()->format('Y-m-d');
        $selesai = $d['tanggal_selesai'] ?? $d['tanggal'] ?? $mulai;
        abort_if($selesai < $mulai, 422, 'Tanggal akhir tidak boleh lebih kecil dari tanggal mulai.');

        $status = strtolower(trim((string) ($d['status'] ?? '')));
        $petugas = trim((string) ($d['petugas'] ?? ''));

        $rows = DB::table('patrol_logs')
            ->select('id', 'tanggal', 'waktu', 'petugas', 'nik', 'kode_titik', 'nama_titik', 'status', 'catatan', 'lat', 'lng', 'foto_path')
            ->whereBetween('tanggal', [$mulai, $selesai])
            ->when($status !== '' && $status !== 'semua', fn ($q) => $q->whereRaw('lower(btrim(status)) = ?', [$status]))
            ->when($petugas !== '', fn ($q) => $q->whereRaw('petugas ilike ?', ['%'.addcslashes($petugas, '%_\\').'%']))
            ->orderBy('tanggal')->orderBy('id')
            ->get()
            ->map(function ($row) {
                [$row->jarak_m, $row->radius_status] = $this->radius($row->kode_titik, $row->lat, $row->lng);
                $row->area = $this->area($row->kode_titik);
                $row->waktu = substr((string) $row->waktu, 0, 8);

                return $row;
            });

        return [
            'ok' => true,
            'tanggal' => $mulai,
            'tanggal_mulai' => $mulai,
            'tanggal_selesai' => $selesai,
            'total' => $rows->count(),
            'logs' => $rows,
        ];
    }

    // Foto bukti, hanya di bawah photos/ (path relatif sama dengan versi Flask: photos/YYYY-MM-DD/...).
    public function photo(string $path): BinaryFileResponse
    {
        abort_unless(str_starts_with($path, 'photos/') && ! str_contains($path, '..') && Storage::exists($path), 404, 'Foto tidak ditemukan.');

        return response()->file(Storage::path($path), ['Content-Type' => 'image/jpeg']);
    }

    /** Isi JPEG dari data URL/base64; null bila tidak ada foto. Selain JPEG kecil ditolak. */
    private function fotoJpeg(string $b64): ?string
    {
        if (trim($b64) === '') {
            return null;
        }
        $raw = base64_decode(str_contains($b64, ',') ? explode(',', $b64, 2)[1] : $b64, true);
        abort_unless($raw !== false && str_starts_with($raw, "\xFF\xD8"), 422, 'Foto harus berformat JPEG.');
        abort_if(strlen($raw) > self::MAX_FOTO_BYTES, 422, 'Ukuran foto terlalu besar (maks. 100 KB setelah dikompres).');

        return $raw;
    }

    /**
     * Jarak ke titik (haversine) dan status radius, sama seperti compute_radius_info di versi Flask.
     *
     * @return array{0: string, 1: string}
     */
    private function radius(string $kode, string $lat, string $lng): array
    {
        $ref = config("checkpoints.titik.$kode.coords");
        if (! $ref) {
            return ['-', 'Tidak Diatur'];
        }
        if (! is_numeric($lat) || ! is_numeric($lng)) {
            return ['-', 'GPS Kosong'];
        }
        [$phi1, $phi2] = [deg2rad((float) $lat), deg2rad($ref[0])];
        $dPhi = deg2rad($ref[0] - (float) $lat);
        $dLambda = deg2rad($ref[1] - (float) $lng);
        $a = sin($dPhi / 2) ** 2 + cos($phi1) * cos($phi2) * sin($dLambda / 2) ** 2;
        $meter = 6371000.0 * 2 * atan2(sqrt($a), sqrt(1 - $a));

        return [number_format($meter, 1, '.', ''), $meter > config('checkpoints.radius_m') ? 'Di Luar Radius' : 'Dalam Radius'];
    }

    // Area dari daftar titik; kode lama yang tidak terdaftar lagi ditebak dari awalan kodenya.
    private function area(string $kode): string
    {
        $kode = strtoupper(trim($kode));

        return config("checkpoints.titik.$kode.area") ?? match (true) {
            str_starts_with($kode, 'CHK-LUAR-') => 'Area Luar',
            str_starts_with($kode, 'CHK-DLM-') => 'Area Dalam',
            str_starts_with($kode, 'CHK-P2-') => 'Plant 2',
            default => 'Lainnya',
        };
    }

    private function telegramAktif(): bool
    {
        return filled(config('services.telegram.token')) && filled(config('services.telegram.chat'));
    }

    // Gagal kirim tidak membatalkan scan: data sudah tersimpan, kegagalan cukup dicatat di log.
    private function kirimTelegram(array $rec, string $jarak, string $radius): void
    {
        if (! $this->telegramAktif()) {
            return;
        }
        // HTML + escape: catatan/nama berisi _ * ` < > tidak merusak pesan (Markdown yang rusak ditolak Telegram, alarm hilang).
        $e = fn ($s) => htmlspecialchars((string) $s, ENT_NOQUOTES);
        $text = "🚨 <b>TEMUAN PATROLI KEAMANAN</b>\n"
            ."• Waktu: <code>{$e($rec['tanggal'])} {$e($rec['waktu'])}</code>\n"
            ."• Petugas: <b>{$e($rec['petugas'])}</b>\n"
            .'• Area: <b>'.$e($this->area($rec['kode_titik']))."</b>\n"
            ."• Titik: <b>{$e($rec['nama_titik'])}</b> (<code>{$e($rec['kode_titik'])}</code>)\n"
            ."• Catatan: {$e($rec['catatan'])}\n"
            ."• GPS: <code>{$e($rec['lat'])}, {$e($rec['lng'])}</code>\n"
            ."• Radius: $radius".($jarak !== '-' ? " ($jarak m)" : '');
        $token = (string) config('services.telegram.token');

        try {
            $res = Http::asForm()->timeout(5)->post("https://api.telegram.org/bot$token/sendMessage", [
                'chat_id' => config('services.telegram.chat'),
                'text' => $text,
                'parse_mode' => 'HTML',
            ]);
            if ($res->failed()) {
                Log::warning('Telegram menolak pesan: HTTP '.$res->status().' '.$res->body());
            }
        } catch (Throwable $ex) {
            // Pesan error HTTP memuat URL lengkap, termasuk token bot: jangan sampai tercatat di log.
            Log::warning('Telegram gagal: '.str_replace($token, '[token]', $ex->getMessage()));
        }
    }
}
