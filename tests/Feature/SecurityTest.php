<?php

namespace Tests\Feature;

use App\Models\User;
use App\SsoTicket;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\PersonalAccessToken;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

// Aturan akses dan perilaku patroli Security.
// Jalankan: php artisan test   (database patroli_security_test, lihat phpunit.xml)
class SecurityTest extends TestCase
{
    use DatabaseMigrations;

    private User $petugas;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake();
        Http::fake();
        config(['services.sso.secret' => str_repeat('k', 32), 'services.telegram.token' => '', 'services.telegram.chat' => '', 'services.portal.api' => 'http://portal.test/']);
        $this->petugas = User::create(['nik' => '1001', 'name' => 'Budi', 'role' => 'petugas']);
        $this->admin = User::create(['nik' => '2001', 'name' => 'Sari', 'role' => 'admin']);
    }

    /** JPEG kecil yang sah (header FF D8), sebagai data URL seperti dikirim browser. */
    private function fotoJpeg(int $bytes = 2000): string
    {
        return 'data:image/jpeg;base64,'.base64_encode("\xFF\xD8\xFF\xE0".str_repeat('a', $bytes));
    }

    private function scan(array $ubah = [])
    {
        return $this->postJson('/api/scan', [
            'kode_titik' => 'CHK-DLM-01-LOBBY', 'status' => 'Aman', 'catatan' => '', 'lat' => '-6.2', 'lng' => '106.8',
            ...$ubah,
        ]);
    }

    public function test_sso(): void
    {
        $this->postJson('/api/sso', ['tiket' => SsoTicket::make('1001')])->assertOk()->assertJsonStructure(['token']);

        $this->postJson('/api/sso', ['tiket' => 'palsu.abc'])->assertStatus(422);

        // NIK lain: dua tiket ber-NIK sama dalam detik yang sama identik (dan sudah terpakai di atas).
        $sekali = SsoTicket::make('2001');
        $this->postJson('/api/sso', ['tiket' => $sekali])->assertOk();
        $this->postJson('/api/sso', ['tiket' => $sekali])->assertStatus(422);

        $this->postJson('/api/sso', ['tiket' => SsoTicket::make('9999')])->assertStatus(422);

        $this->petugas->update(['active' => false]);
        $this->postJson('/api/sso', ['tiket' => SsoTicket::make('1001')])->assertStatus(422);
    }

    public function test_tanpa_login_ditolak(): void
    {
        foreach (['/api/me', '/api/checkpoints', '/api/status', '/api/logs', '/api/users'] as $url) {
            $this->getJson($url)->assertUnauthorized();
        }
        $this->scan()->assertUnauthorized();
        // Foto diminta <img>/fetch tanpa header Accept JSON: tetap 401, bukan 500 (tidak ada rute login).
        $this->get('/api/photo/photos/2026-12-01/a.jpg')->assertUnauthorized();
    }

    public function test_sesi_habis_setelah_8_jam_tidak_dipakai(): void
    {
        $token = $this->petugas->createToken('sso');
        $me = function () use ($token): int {
            $this->app['auth']->forgetGuards();

            return $this->withToken($token->plainTextToken)->getJson('/api/me')->status();
        };
        $this->assertSame(200, $me());
        PersonalAccessToken::whereKey($token->accessToken->id)->update(['last_used_at' => now()->subMinutes(481)]);
        $this->assertSame(401, $me());
    }

    public function test_petugas_hanya_scan(): void
    {
        Sanctum::actingAs($this->petugas);
        $this->getJson('/api/me')->assertExactJson(['nik' => '1001', 'name' => 'Budi', 'role' => 'petugas']);
        $this->getJson('/api/checkpoints')->assertOk()
            ->assertJsonPath('checkpoints.CHK-DLM-01-LOBBY', 'Patroli Area Lobby')
            ->assertJsonPath('areas.CHK-P2-01-QC-ROOM', 'Plant 2')
            ->assertJsonPath('max_radius_meters', 100);
        $this->getJson('/api/status')->assertOk()->assertJsonStructure(['ok', 'waktu_wib', 'telegram_enabled', 'logo_loaded']);
        $this->scan()->assertOk();

        $this->getJson('/api/logs')->assertForbidden();
        $this->getJson('/api/photo/photos/2026-12-01/a.jpg')->assertForbidden();
        $this->getJson('/api/users')->assertForbidden();
        $this->postJson('/api/users', ['nik' => '3001', 'name' => 'X', 'role' => 'petugas'])->assertForbidden();
    }

    public function test_scan_menyimpan_data_dan_nama_dari_akun(): void
    {
        Sanctum::actingAs($this->petugas);
        $r = $this->scan(['petugas' => 'Nama Palsu', 'foto_base64' => $this->fotoJpeg()])->assertOk()
            ->assertJsonPath('ok', true)->assertJsonPath('radius_status', 'Tidak Diatur')->assertJsonPath('warning', '');
        $this->assertMatchesRegularExpression('/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/', $r->json('waktu'));

        $row = DB::table('patrol_logs')->first();
        $this->assertSame('Budi', $row->petugas);
        $this->assertSame('1001', $row->nik);
        $this->assertSame('Patroli Area Lobby', $row->nama_titik);
        $this->assertSame('-', $row->catatan);
        $this->assertSame(now()->format('Y-m-d'), (string) $row->tanggal);
        $this->assertStringStartsWith('photos/'.now()->format('Y-m-d').'/', $row->foto_path);
        Storage::assertExists($row->foto_path);
    }

    public function test_scan_ditolak_bila_isian_salah(): void
    {
        Sanctum::actingAs($this->petugas);
        $this->scan(['kode_titik' => ''])->assertStatus(422);
        $this->scan(['kode_titik' => 'CHK-TIDAK-ADA'])->assertStatus(422)
            ->assertJsonPath('message', "Kode titik 'CHK-TIDAK-ADA' tidak terdaftar sebagai titik resmi.");
        $this->scan(['status' => 'Bebas'])->assertStatus(422);
        $this->scan(['foto_base64' => 'data:image/png;base64,'.base64_encode('bukan jpeg')])->assertStatus(422);
        $this->scan(['foto_base64' => $this->fotoJpeg(110 * 1024)])->assertStatus(422);
        $this->assertSame(0, DB::table('patrol_logs')->count());
    }

    public function test_radius_dan_telegram_temuan(): void
    {
        config([
            'checkpoints.titik.CHK-DLM-01-LOBBY.coords' => [-6.2, 106.8],
            'services.telegram.token' => 'bot-uji', 'services.telegram.chat' => '123',
        ]);
        Sanctum::actingAs($this->petugas);

        $this->scan(['lat' => '-6.2', 'lng' => '106.8'])->assertJsonPath('radius_status', 'Dalam Radius')->assertJsonPath('jarak_m', '0.0');
        Http::assertNothingSent();

        $r = $this->scan(['lat' => '-6.21', 'lng' => '106.8', 'status' => 'Temuan', 'catatan' => 'Pintu terbuka'])
            ->assertJsonPath('radius_status', 'Di Luar Radius');
        $this->assertStringContainsString('Peringatan GPS', $r->json('warning'));
        Http::assertSent(fn ($req) => str_contains($req->url(), 'api.telegram.org/botbot-uji/sendMessage')
            && $req['chat_id'] === '123' && str_contains($req['text'], 'Budi') && str_contains($req['text'], 'Pintu terbuka'));
    }

    public function test_telegram_gagal_scan_tetap_tersimpan(): void
    {
        config(['services.telegram.token' => 'bot-uji', 'services.telegram.chat' => '123']);
        $this->httpPalsu(fn () => throw new \Illuminate\Http\Client\ConnectionException('mati'));
        Sanctum::actingAs($this->petugas);
        $this->scan(['status' => 'Temuan'])->assertOk();
        $this->assertSame(1, DB::table('patrol_logs')->count());
    }

    // OWASP API8/API10: token bot tidak masuk log; catatan petugas tidak bisa merusak format pesan.
    public function test_telegram_aman_dari_isian_dan_log(): void
    {
        config(['services.telegram.token' => 'RAHASIA-BOT', 'services.telegram.chat' => '123']);
        \Illuminate\Support\Facades\Log::spy();
        $this->httpPalsu(fn () => throw new \Illuminate\Http\Client\ConnectionException('cURL error 6 for https://api.telegram.org/botRAHASIA-BOT/sendMessage'));
        Sanctum::actingAs($this->petugas);
        $this->scan(['status' => 'Temuan'])->assertOk();
        \Illuminate\Support\Facades\Log::shouldHaveReceived('warning')->withArgs(fn ($m) => ! str_contains($m, 'RAHASIA-BOT'));

        $this->httpPalsu(fn () => Http::response(['ok' => true]));
        $this->scan(['status' => 'Temuan', 'catatan' => 'kabel_putus *bahaya* <b>x</b> & `a`'])->assertOk();
        Http::assertSent(fn ($req) => $req['parse_mode'] === 'HTML'
            && str_contains($req['text'], 'kabel_putus *bahaya* &lt;b&gt;x&lt;/b&gt; &amp; `a`'));
    }

    // OWASP API2: sesi punya umur maksimal walau terus dipakai.
    public function test_token_punya_umur_maksimal_12_jam(): void
    {
        $token = $this->petugas->createToken('sso');
        PersonalAccessToken::whereKey($token->accessToken->id)->update(['created_at' => now()->subHours(13), 'last_used_at' => now()]);
        $this->withToken($token->plainTextToken)->getJson('/api/me')->assertUnauthorized();
    }

    // OWASP API8: tidak ada CORS untuk situs lain (SPA dilayani dari origin yang sama).
    public function test_cors_tidak_mengizinkan_situs_lain(): void
    {
        $this->call('OPTIONS', '/api/sso', [], [], [], ['HTTP_ORIGIN' => 'https://evil.example', 'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'POST'])
            ->assertHeaderMissing('Access-Control-Allow-Origin');
    }

    /** Http::fake() di setUp menangkap semua permintaan lebih dulu; ganti dengan pemalsu baru agar callback ini yang dipakai. */
    private function httpPalsu(callable $jawab): void
    {
        Http::swap(new \Illuminate\Http\Client\Factory);
        Http::fake($jawab);
    }

    public function test_admin_riwayat_dengan_filter(): void
    {
        $log = fn ($tgl, $petugas, $status, $kode = 'CHK-DLM-01-LOBBY') => DB::table('patrol_logs')->insert([
            'tanggal' => $tgl, 'waktu' => '08:00:00', 'petugas' => $petugas, 'kode_titik' => $kode, 'nama_titik' => 'x',
            'status' => $status, 'catatan' => '-', 'lat' => '-', 'lng' => '-', 'foto_path' => '',
        ]);
        $log('2026-12-01', 'Budi', 'Aman');
        $log('2026-12-02', 'Andi', 'Temuan', 'CHK-01-GERBANG-UTAMA');   // kode lama, tidak terdaftar lagi
        $log('2026-12-05', 'Budi', 'Temuan');

        Sanctum::actingAs($this->admin);
        $r = $this->getJson('/api/logs?tanggal_mulai=2026-12-01&tanggal_selesai=2026-12-03')->assertOk()
            ->assertJsonPath('total', 2)->assertJsonPath('tanggal_mulai', '2026-12-01')->assertJsonPath('tanggal_selesai', '2026-12-03');
        $this->assertSame(['Area Dalam', 'Lainnya'], array_column($r->json('logs'), 'area'));
        $this->assertSame('2026-12-01', $r->json('logs.0.tanggal'));
        $this->assertSame('08:00:00', $r->json('logs.0.waktu'));
        $this->assertSame('Tidak Diatur', $r->json('logs.0.radius_status'));

        $this->getJson('/api/logs?tanggal_mulai=2026-12-01&tanggal_selesai=2026-12-31&status=temuan')->assertJsonPath('total', 2);
        $this->getJson('/api/logs?tanggal_mulai=2026-12-01&tanggal_selesai=2026-12-31&status=Semua&petugas=bud')->assertJsonPath('total', 2);
        $this->getJson('/api/logs?tanggal=2026-12-05')->assertJsonPath('total', 1);
        $this->getJson('/api/logs?tanggal_mulai=2026-12-05&tanggal_selesai=2026-12-01')->assertStatus(422)
            ->assertJsonPath('message', 'Tanggal akhir tidak boleh lebih kecil dari tanggal mulai.');
    }

    public function test_admin_foto(): void
    {
        Storage::put('photos/2026-12-01/080000_CHK.jpg', 'jpeg');
        Storage::put('rahasia.txt', 'x');
        Sanctum::actingAs($this->admin);
        $this->get('/api/photo/photos/2026-12-01/080000_CHK.jpg')->assertOk();
        $this->getJson('/api/photo/photos/2026-12-01/tidakada.jpg')->assertNotFound();
        $this->getJson('/api/photo/photos/../rahasia.txt')->assertStatus(404);
        $this->getJson('/api/photo/rahasia.txt')->assertStatus(404);
    }

    public function test_admin_kelola_akun(): void
    {
        Sanctum::actingAs($this->admin);
        $this->postJson('/api/users', ['nik' => ' 3001 ', 'name' => 'Rudi', 'role' => 'petugas'])->assertCreated();
        $this->assertTrue(User::where('nik', '3001')->where('active', true)->exists());
        $this->postJson('/api/users', ['nik' => '3001', 'name' => 'Lain', 'role' => 'petugas'])->assertStatus(422);
        $this->postJson('/api/users', ['nik' => '3002', 'name' => 'X', 'role' => 'superadmin'])->assertStatus(422);

        $rudi = User::where('nik', '3001')->first();
        $this->patchJson("/api/users/{$rudi->id}", ['role' => 'admin', 'active' => false])->assertOk();
        $this->assertSame(['admin', false], [$rudi->fresh()->role, $rudi->fresh()->active]);
        $this->assertCount(3, $this->getJson('/api/users')->json());

        // Admin tidak bisa mengunci dirinya sendiri.
        $this->patchJson("/api/users/{$this->admin->id}", ['active' => false])->assertStatus(422);
        $this->patchJson("/api/users/{$this->admin->id}", ['role' => 'petugas'])->assertStatus(422);
    }

    public function test_akun_baru_ikut_didaftarkan_ke_portal(): void
    {
        Sanctum::actingAs($this->admin);

        // Berhasil: portal menerima permintaan bertanda tangan, password tidak disimpan di Security.
        $this->httpPalsu(fn () => Http::response(['baru' => true]));
        $this->postJson('/api/users', ['nik' => '4001', 'name' => 'Sari', 'role' => 'petugas', 'password' => 'rahasia123'])
            ->assertCreated()->assertJson(['nik' => '4001', 'portal_baru' => true]);
        Http::assertSent(function ($req) {
            $d = json_decode($req->body(), true);

            return $req->url() === 'http://portal.test/api/provisi/security'
                && hash_equals(hash_hmac('sha256', $req->body(), str_repeat('k', 32)), $req->header('X-Signature')[0])
                && [$d['nik'], $d['name'], $d['password']] === ['4001', 'Sari', 'rahasia123'] && abs($d['ts'] - time()) <= 2;
        });
        $this->assertArrayNotHasKey('password', User::where('nik', '4001')->firstOrFail()->getAttributes());

        // Portal menolak: akun tidak dibuat di Security, pesan portal diteruskan.
        $this->httpPalsu(fn () => Http::response(['message' => 'Password portal minimal 8 karakter.'], 422));
        $this->postJson('/api/users', ['nik' => '4002', 'name' => 'Tono', 'role' => 'petugas', 'password' => 'x'])
            ->assertStatus(422)->assertJson(['message' => 'Password portal minimal 8 karakter.']);
        $this->assertFalse(User::where('nik', '4002')->exists());

        // Portal mati: akun tidak dibuat.
        $this->httpPalsu(fn () => throw new \Illuminate\Http\Client\ConnectionException('mati'));
        $this->postJson('/api/users', ['nik' => '4003', 'name' => 'Rina', 'role' => 'petugas', 'password' => 'rahasia123'])->assertStatus(503);
        $this->assertFalse(User::where('nik', '4003')->exists());

        // NIK ganda di Security ditolak sebelum menghubungi portal.
        $this->httpPalsu(fn () => Http::response(['baru' => true]));
        $this->postJson('/api/users', ['nik' => '4001', 'name' => 'Lain', 'role' => 'petugas', 'password' => 'rahasia123'])->assertStatus(422);
        Http::assertNothingSent();
    }

    public function test_ubah_nama_dan_nonaktif_ikut_ke_portal(): void
    {
        Sanctum::actingAs($this->admin);

        $this->httpPalsu(fn () => Http::response(['ada' => true]));
        $this->patchJson("/api/users/{$this->petugas->id}", ['name' => 'Budi S', 'active' => false])->assertOk();
        Http::assertSent(function ($req) {
            $d = json_decode($req->body(), true);

            return $req->method() === 'PATCH' && $req->url() === 'http://portal.test/api/provisi/security'
                && hash_equals(hash_hmac('sha256', $req->body(), str_repeat('k', 32)), $req->header('X-Signature')[0])
                && [$d['nik'], $d['name'], $d['active']] === ['1001', 'Budi S', false];
        });
        $this->assertSame(['Budi S', false], [$this->petugas->fresh()->name, $this->petugas->fresh()->active]);

        // Portal menolak (mis. akun itu admin portal): tidak diubah di sini juga.
        $this->httpPalsu(fn () => Http::response(['message' => 'Akun ini admin portal: ubah nama/status lewat menu Kelola portal.'], 422));
        $this->patchJson("/api/users/{$this->petugas->id}", ['active' => true])
            ->assertStatus(422)->assertJson(['message' => 'Akun ini admin portal: ubah nama/status lewat menu Kelola portal.']);
        $this->assertFalse($this->petugas->fresh()->active);

        // Ganti peran saja: urusan Security, portal tidak dihubungi.
        $this->httpPalsu(fn () => Http::response(['ada' => true]));
        $this->patchJson("/api/users/{$this->petugas->id}", ['role' => 'admin'])->assertOk();
        Http::assertNothingSent();
    }

    public function test_migrasi_aman_untuk_tabel_lama(): void
    {
        // Tabel lama dari Flask tetap utuh; kolom nik boleh kosong untuk data lama.
        DB::table('patrol_logs')->insert([
            'tanggal' => '2026-11-27', 'waktu' => '22:00:00', 'petugas' => 'Lama', 'kode_titik' => 'CHK-DLM-01-LOBBY',
            'nama_titik' => 'x', 'status' => 'Aman',
        ]);
        $this->assertNull(DB::table('patrol_logs')->value('nik'));
    }

    public function test_spa_dilayani_untuk_halaman_sso(): void
    {
        // Sebelum npm run build: 503 dengan petunjuk, sama seperti versi Flask.
        $this->get('/sso')->assertStatus(file_exists(public_path('index.html')) ? 200 : 503);
    }
}
