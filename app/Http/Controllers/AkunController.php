<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\Rule;

// Kelola akun Security (khusus admin). Akun tidak dihapus: namanya tercatat di riwayat, cukup dinonaktifkan.
class AkunController extends Controller
{
    public function index()
    {
        return User::orderBy('name')->get(['id', 'nik', 'name', 'role', 'active']);
    }

    public function store(Request $r): JsonResponse
    {
        $r->merge(['nik' => trim((string) $r->input('nik'))]);
        $d = $r->validate([
            'nik' => ['required', 'string', 'max:30', 'unique:users,nik'],
            'name' => ['required', 'string', 'max:100'],
            'role' => ['required', Rule::in(['petugas', 'admin'])],
            'password' => ['nullable', 'string', 'max:100'],
        ], ['nik.unique' => 'NIK sudah dipakai akun lain.']);

        // Portal dulu: bila portal menolak atau mati, akun tidak dibuat di sini, jadi kedua sistem tetap sama.
        // NIK yang sudah ada di portal hanya dicentang akses Safety Security-nya; password portal tidak diubah.
        $portal = $this->kePortal('post', ['nik' => $d['nik'], 'name' => $d['name'], 'password' => (string) ($d['password'] ?? '')]);
        $user = User::create(Arr::except($d, 'password'))->fresh();

        return response()->json([...$user->only('id', 'nik', 'name', 'role', 'active'), 'portal_baru' => (bool) ($portal['baru'] ?? false)], 201);
    }

    // NIK tidak bisa diubah di sini: NIK adalah kunci yang mencocokkan akun Security dengan akun portal.
    public function update(Request $r, User $user): array
    {
        $d = $r->validate([
            'name' => ['sometimes', 'required', 'string', 'max:100'],
            'role' => ['sometimes', Rule::in(['petugas', 'admin'])],
            'active' => ['sometimes', 'boolean'],
        ]);

        // Admin tidak boleh mengunci dirinya sendiri (nanti tidak ada yang bisa membuka kembali).
        $diriSendiri = $user->is($r->user());
        abort_if($diriSendiri && (($d['active'] ?? true) == false || ($d['role'] ?? 'admin') !== 'admin'), 422,
            'Tidak bisa menonaktifkan atau menurunkan peran akun sendiri.');

        // Nama & status aktif ikut diubah di portal lebih dulu; peran hanya berlaku di Security.
        $kePortal = Arr::only($d, ['name', 'active']);
        if ($kePortal) {
            $this->kePortal('patch', ['nik' => $user->nik, ...$kePortal]);
        }
        $user->update($d);

        return $user->only('id', 'nik', 'name', 'role', 'active');
    }

    /**
     * Kirim ke portal Safety (/api/provisi/security), ditandatangani HMAC-SHA256 dengan kunci SSO yang sama.
     * Gagal / ditolak = abort dengan pesan yang jelas, sehingga perubahan di Security juga tidak jadi.
     *
     * @param  'post'|'patch'  $method
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function kePortal(string $method, array $data): array
    {
        $url = (string) config('services.portal.api');
        abort_if($url === '', 503, 'PORTAL_API_URL belum diisi di .env Security.');

        $body = json_encode([...$data, 'ts' => time()]);
        try {
            // ponytail: kode "security" = kunci kartu ini di config/sistem.php portal.
            $res = Http::withBody($body, 'application/json')->acceptJson()->timeout(5)
                ->withHeaders(['X-Signature' => hash_hmac('sha256', $body, (string) config('services.sso.secret'))])
                ->send(strtoupper($method), rtrim($url, '/').'/api/provisi/security');
        } catch (ConnectionException) {
            abort(503, 'Portal Safety tidak bisa dihubungi. Pastikan portal menyala, lalu coba lagi.');
        }

        abort_if($res->status() === 401, 502, 'Portal menolak: SSO_SECRET Security tidak sama dengan SSO_SECRET_SECURITY portal.');
        abort_unless($res->successful(), $res->status() === 422 ? 422 : 502, $res->json('message') ?: 'Portal Safety gagal menyimpan perubahan akun.');

        return (array) $res->json();
    }
}
