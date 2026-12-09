import { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import QRCode from "qrcode";
import "./App.css";
import { api, kompresFoto, logout, photoBlob } from "./api";
import { buatExcel, gambar } from "./xlsx";

function getTodayWIB() {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback ke tanggal lokal
  }
  return new Date().toISOString().slice(0, 10);
}

// Foto bukti privat: diambil dengan token lalu ditampilkan lewat URL lokal (blob).
function AuthImg({ path, onOpen, ...props }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let url = "";
    let active = true;
    photoBlob(path).then((b) => {
      if (b && active) setSrc((url = URL.createObjectURL(b)));
    });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);
  if (!src) return null;
  return <img src={src} onClick={() => onOpen?.(src)} {...props} />;
}

// Bingkai modal: klik latar atau tombol Tutup untuk menutup. Di HP tampil hampir layar penuh.
function Modal({ title, onClose, actions = null, className = "", children }) {
  return (
    <div className="lightbox-backdrop" onClick={onClose}>
      <div className={`modal-card ${className}`} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head no-print">
          <strong className="modal-title">{title}</strong>
          <div className="modal-actions">
            {actions}
            <button type="button" className="btn-outline" onClick={onClose}>Tutup</button>
          </div>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

// Kelola akun Security (admin): NIK, nama, peran, aktif. Akun tidak dihapus, cukup dinonaktifkan.
function AkunModal({ me, onClose }) {
  const [users, setUsers] = useState([]);
  const kosong = { nik: "", name: "", role: "petugas", password: "" };
  const [form, setForm] = useState(kosong);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const load = () => api("/users").then(setUsers, (e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const run = (p) => { setErr(""); setOk(""); return p.then(load, (e) => setErr(e.message)); };

  return (
    <Modal title="Akun Security" onClose={onClose} className="modal-wide">
      <p className="sub">
        Akun baru otomatis didaftarkan ke portal Safety (menu Kelola) dengan akses Safety Security tercentang, jadi bisa
        langsung login di portal. Password hanya untuk login portal; bila NIK sudah ada di portal, kosongkan saja.
        Ubah nama dan nonaktif/aktifkan juga ikut berlaku di portal.
      </p>
      <form
        className="akun-form"
        onSubmit={(e) => {
          e.preventDefault();
          run(api("/users", { body: form }).then((u) => {
            setForm(kosong);
            setOk(u.portal_baru
              ? `${u.name} dibuat. Login portal: NIK ${u.nik} dengan password tadi.`
              : `${u.name} dibuat. NIK ${u.nik} sudah ada di portal: akses Safety Security dicentang, password portal tidak diubah.`);
          }));
        }}
      >
        <div><label htmlFor="akNik">NIK</label><input id="akNik" required inputMode="numeric" value={form.nik} onChange={(e) => setForm({ ...form, nik: e.target.value })} /></div>
        <div><label htmlFor="akNama">Nama</label><input id="akNama" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
        <div>
          <label htmlFor="akRole">Peran</label>
          <select id="akRole" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="petugas">Petugas</option>
            <option value="admin">Admin</option>
          </select>
        </div>
        <div>
          <label htmlFor="akPass">Password portal</label>
          <input id="akPass" type="password" autoComplete="new-password" placeholder="min. 8 karakter" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </div>
        <button type="submit" className="btn-secondary">Tambah akun</button>
      </form>
      {err && <div className="status-msg error">{err}</div>}
      {ok && <div className="status-msg success">{ok}</div>}

      <div className="akun-list">
        {users.map((u) => (
          <div className={u.active ? "akun-row" : "akun-row off"} key={u.id}>
            <div className="akun-info">
              <strong>{u.name}</strong>
              <span className="sub">NIK {u.nik}{u.nik === me.nik ? " • Anda" : ""}</span>
            </div>
            <span className={u.active ? "log-badge aman" : "log-badge temuan"}>{u.active ? "Aktif" : "Nonaktif"}</span>
            <div className="akun-actions">
              <select
                aria-label={`Peran ${u.name}`}
                value={u.role}
                disabled={u.nik === me.nik}
                onChange={(e) => run(api(`/users/${u.id}`, { method: "PATCH", body: { role: e.target.value } }))}
              >
                <option value="petugas">Petugas</option>
                <option value="admin">Admin</option>
              </select>
              <button
                type="button"
                className="btn-outline"
                onClick={() => {
                  const name = window.prompt(`Nama baru untuk ${u.name} (ikut diubah di portal Safety):`, u.name)?.trim();
                  if (name && name !== u.name) run(api(`/users/${u.id}`, { method: "PATCH", body: { name } }));
                }}
              >
                Ubah nama
              </button>
              {u.nik !== me.nik && (
                <button type="button" className="btn-outline" onClick={() => run(api(`/users/${u.id}`, { method: "PATCH", body: { active: !u.active } }))}>
                  {u.active ? "Nonaktifkan" : "Aktifkan"}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}

function CompanyLogo({ className = "", style = {}, alt = "Logo PT Yahata Indonesia" }) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  return (
    <img
      src="/logo-yahata.png"
      alt={alt}
      className={className}
      style={{ objectFit: "contain", ...style }}
      onError={() => setHidden(true)}
    />
  );
}

// me: akun yang login (nik, name, role). Petugas = halaman scan (HP); admin = dasbor riwayat, export, QR, akun.
export default function App({ me }) {
  const isAdmin = me.role === "admin";
  const [kodeTitik, setKodeTitik] = useState("");
  const [status, setStatus] = useState("Aman");
  const [catatan, setCatatan] = useState("");
  const [fotoBase64, setFotoBase64] = useState("");
  const [fotoInfo, setFotoInfo] = useState("");
  const [gps, setGps] = useState({ lat: "", lng: "", text: "Mencari GPS..." });

  const [checkpoints, setCheckpoints] = useState({});
  const [areas, setAreas] = useState({});
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState(null);

  // State riwayat (admin), rentang tanggal & QR generator
  const todayStr = getTodayWIB();
  const [startDate, setStartDate] = useState(() => todayStr);
  const [endDate, setEndDate] = useState(() => todayStr);
  const [filterStatus, setFilterStatus] = useState("Semua");
  const [filterPetugas, setFilterPetugas] = useState("");
  const [logs, setLogs] = useState([]);
  const [exporting, setExporting] = useState(false);
  const [showAkun, setShowAkun] = useState(false);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logsError, setLogsError] = useState("");
  const [previewPhoto, setPreviewPhoto] = useState(null);
  const [showQrModal, setShowQrModal] = useState(false);
  const [qrImages, setQrImages] = useState({});

  const scannerRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!showQrModal) return;
    const entries = Object.keys(checkpoints);
    if (!entries.length) return;

    let active = true;
    Promise.all(
      entries.map(async (code) => {
        const url = await QRCode.toDataURL(code, {
          width: 240,
          margin: 2,
          errorCorrectionLevel: "M",
          color: {
            dark: "#0f172a",
            light: "#ffffff",
          },
        });
        return [code, url];
      })
    )
      .then((pairs) => {
        if (active) {
          setQrImages(Object.fromEntries(pairs));
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [showQrModal, checkpoints]);

  async function muatRiwayat(tglMulai = startDate, tglSelesai = endDate, st = filterStatus, ptg = filterPetugas) {
    setLoadingLogs(true);
    setLogsError("");
    try {
      const qs = new URLSearchParams({
        tanggal_mulai: tglMulai,
        tanggal_selesai: tglSelesai || tglMulai,
      });
      if (st && st !== "Semua") qs.set("status", st);
      if (ptg && ptg.trim()) qs.set("petugas", ptg.trim());

      const data = await api(`/logs?${qs.toString()}`);
      setLogs(Array.isArray(data.logs) ? data.logs : []);
    } catch (err) {
      setLogsError(err.message || "Gagal memuat riwayat.");
    } finally {
      setLoadingLogs(false);
    }
  }

  function ambilGps() {
    if (!navigator.geolocation) {
      setGps({ lat: "", lng: "", text: "GPS tidak didukung" });
      return;
    }
    setGps((prev) => ({ ...prev, text: "Mencari GPS..." }));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        setGps({ lat, lng, text: `${lat}, ${lng}` });
      },
      () => {
        setGps({ lat: "", lng: "", text: "GPS tidak aktif / ditolak" });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  }

  async function startScanner() {
    setCameraError("");
    if (scannerRef.current?.isScanning) {
      setScanning(true);
      return;
    }

    try {
      const html5Qr = scannerRef.current || new Html5Qrcode("reader");
      scannerRef.current = html5Qr;
      setScanning(true);

      await html5Qr.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          setKodeTitik(decodedText.trim());
          stopScanner();
        },
        () => {}
      );
    } catch (err) {
      setScanning(false);
      setCameraError(err?.message || "Kamera gagal dibuka. Periksa izin kamera browser/HTTPS.");
    }
  }

  async function stopScanner() {
    const inst = scannerRef.current;
    setScanning(false);
    if (inst) {
      try {
        if (inst.isScanning) {
          await inst.stop();
        }
        await inst.clear();
      } catch {
        // abaikan error saat menutup kamera
      } finally {
        scannerRef.current = null;
      }
    }
  }

  useEffect(() => {
    api("/checkpoints")
      .then((data) => {
        if (data?.checkpoints) setCheckpoints(data.checkpoints);
        if (data?.areas) setAreas(data.areas);
      })
      .catch(() => {});

    if (isAdmin) return undefined; // admin tidak scan: kamera & GPS tidak dinyalakan

    ambilGps();
    const timer = setTimeout(() => {
      startScanner();
    }, 250);

    return () => {
      clearTimeout(timer);
      stopScanner();
    };
  }, []);

  useEffect(() => {
    if (isAdmin) muatRiwayat(startDate, endDate, filterStatus, filterPetugas);
  }, [startDate, endDate, filterStatus, filterPetugas]);

  function handleFoto(e) {
    const file = e.target.files?.[0];
    if (!file) {
      setFotoBase64("");
      setFotoInfo("");
      return;
    }

    // Dikompres di browser sampai <= ~95 KB (server menolak foto > 100 KB).
    kompresFoto(file)
      .then(({ dataUrl, kb }) => {
        setFotoBase64(dataUrl);
        setFotoInfo(`${file.name} (~${kb} KB)`);
      })
      .catch(() => {
        setFotoBase64("");
        setFotoInfo("");
        setMsg({ type: "error", text: "Foto tidak bisa dibaca. Coba ambil ulang." });
      });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setMsg(null);

    const titik = kodeTitik.trim();
    if (!titik) {
      setMsg({ type: "error", text: "Kode titik wajib di-scan atau diisi." });
      return;
    }

    setSubmitting(true);

    try {
      const data = await api("/scan", {
        body: {
          kode_titik: titik,
          status,
          catatan: catatan.trim(),
          lat: gps.lat,
          lng: gps.lng,
          foto_base64: fotoBase64,
        },
      });

      setMsg(
        data.warning
          ? { type: "warning", text: `Tercatat (${titik}) • ${data.warning}` }
          : { type: "success", text: `Tercatat (${titik}) • ${data.waktu || ""}` }
      );

      setCatatan("");
      setFotoBase64("");
      setFotoInfo("");
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (err) {
      setMsg({ type: "error", text: err.message || "Koneksi server bermasalah saat mengirim data." });
    } finally {
      setSubmitting(false);
    }
  }

  // Excel dibuat di browser dari riwayat yang tampil (filter sama), lengkap dengan logo dan foto.
  async function exportExcel() {
    setExporting(true);
    setMsg(null);
    try {
      const mulai = startDate;
      const selesai = endDate || startDate;
      const logo = await fetch("/logo-yahata.png")
        .then((r) => (r.ok ? r.blob() : null))
        .then((b) => (b ? gambar(b) : null))
        .then((g) => (g ? { ...g, ext: "png" } : null))
        .catch(() => null);
      const photos = new Map();
      for (const path of new Set(logs.map((r) => String(r.foto_path || "").trim()).filter(Boolean))) {
        const blob = await photoBlob(path);
        if (blob) photos.set(path, await gambar(blob).catch(() => null));
      }
      for (const [k, v] of photos) if (!v) photos.delete(k);

      const blob = buatExcel({
        rows: logs,
        checkpoints,
        areas,
        periodLabel: mulai === selesai ? `Tanggal Laporan: ${mulai}` : `Periode Laporan: ${mulai} s/d ${selesai}`,
        logo,
        photos,
      });
      const a = Object.assign(document.createElement("a"), {
        href: URL.createObjectURL(blob),
        download: mulai === selesai ? `log_patroli_db_${mulai}.xlsx` : `log_patroli_db_${mulai}_sd_${selesai}.xlsx`,
      });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (err) {
      setMsg({ type: "error", text: `Export gagal: ${err.message}` });
    } finally {
      setExporting(false);
    }
  }

  const namaTitik = checkpoints[kodeTitik.trim()] || "";
  const canSend = Boolean(kodeTitik.trim() && !submitting);

  const visitedCodes = new Set(logs.map((r) => String(r.kode_titik || "").trim()).filter(Boolean));
  const checkpointEntries = Object.entries(checkpoints);
  const totalCheckpoints = checkpointEntries.length;
  const visitedCount = checkpointEntries.filter(([code]) => visitedCodes.has(code)).length;
  const temuanCount = logs.filter((r) => String(r.status || "").trim().toLowerCase() === "temuan").length;
  const periode = endDate && endDate !== startDate ? `${startDate} s/d ${endDate}` : startDate;
  const gpsOk = Boolean(gps.lat && gps.lng);

  return (
    <div className="app-shell">
      <header className="topbar no-print">
        <div className={isAdmin ? "topbar-inner wide" : "topbar-inner"}>
          <div className="brand">
            <CompanyLogo className="brand-logo" />
            <div className="brand-text">
              <span className="brand-kicker">SAFETY SECURITY</span>
              <h1>{isAdmin ? "Dasbor Patroli" : "Scan Checkpoint"}</h1>
            </div>
          </div>
          <nav className="topbar-actions" aria-label="Menu">
            <span className="user-chip" title={`NIK ${me.nik}`}>
              {me.name}
              <small>{isAdmin ? "Admin" : "Petugas"}</small>
            </span>
            {isAdmin && (
              <>
                <button type="button" className="nav-btn" onClick={() => setShowQrModal(true)}>QR Titik</button>
                <button type="button" className="nav-btn" onClick={() => setShowAkun(true)}>Akun</button>
              </>
            )}
            <button type="button" className="nav-btn" onClick={logout}>Keluar</button>
          </nav>
        </div>
      </header>

      {!isAdmin && (
        <main className="container">
          <section className="telemetry-grid" aria-label="Status scan">
            <div className="telemetry-item">
              <span className="telemetry-label">Titik aktif</span>
              <span className={namaTitik ? "telemetry-value active" : "telemetry-value muted"}>
                {namaTitik || (kodeTitik.trim() ? kodeTitik.trim() : "Belum dipilih")}
              </span>
            </div>
            <div className="telemetry-item">
              <span className="telemetry-label">
                <span className={gpsOk ? "dot ok" : "dot"} aria-hidden="true" /> GPS
              </span>
              <span className="telemetry-value mono">{gps.text}</span>
            </div>
          </section>

          <form className="card" onSubmit={handleSubmit}>
            <div className="step-header">
              <span className="step-num">1</span>
              <div>
                <h2>Scan QR Titik</h2>
                <p className="sub">Arahkan kamera ke label QR, atau ketik kodenya.</p>
              </div>
            </div>

            <div className="camera-actions">
              <button type="button" className="btn-secondary" onClick={scanning ? stopScanner : startScanner}>
                {scanning ? "Tutup Kamera" : "Buka Kamera QR"}
              </button>
              <button type="button" className="btn-outline" onClick={ambilGps}>
                Refresh GPS
              </button>
            </div>

            {cameraError && <div className="alert-banner">{cameraError}</div>}

            <div className="scanner-frame" style={{ display: scanning ? "block" : "none" }}>
              <div id="reader" />
            </div>

            <label htmlFor="kodeTitik">Kode checkpoint</label>
            <input
              id="kodeTitik"
              type="text"
              autoCapitalize="characters"
              placeholder="Contoh: CHK-DLM-01-LOBBY"
              value={kodeTitik}
              onChange={(e) => setKodeTitik(e.target.value)}
            />

            <div className="step-header step-gap">
              <span className="step-num">2</span>
              <div>
                <h2>Kondisi & Dokumentasi</h2>
                <p className="sub">Pilih status, ambil foto bukti, tulis catatan.</p>
              </div>
            </div>

            <span className="field-label" id="stLabel">Status pemeriksaan</span>
            <div className="status-toggle" role="group" aria-labelledby="stLabel">
              <button
                type="button"
                aria-pressed={status === "Aman"}
                className={status === "Aman" ? "toggle-btn aman selected" : "toggle-btn aman"}
                onClick={() => setStatus("Aman")}
              >
                Aman / Normal
              </button>
              <button
                type="button"
                aria-pressed={status === "Temuan"}
                className={status === "Temuan" ? "toggle-btn temuan selected" : "toggle-btn temuan"}
                onClick={() => setStatus("Temuan")}
              >
                Ada Temuan
              </button>
            </div>

            <label htmlFor="foto">Foto bukti</label>
            <div className="upload-box">
              <input ref={fileInputRef} id="foto" type="file" accept="image/*" capture="environment" onChange={handleFoto} />
              <div className="upload-hint">Ambil dari kamera atau galeri — otomatis dikompres.</div>
              {fotoBase64 && (
                <div className="preview-box">
                  <img src={fotoBase64} alt="Preview foto patroli" />
                  <span className="compress-badge">Siap kirim: {fotoInfo}</span>
                </div>
              )}
            </div>

            <label htmlFor="catatan">Catatan lapangan</label>
            <textarea
              id="catatan"
              rows={2}
              placeholder="Detail kondisi, temuan, atau tindakan singkat (opsional)..."
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
            />

            <button type="submit" className="btn-submit" disabled={!canSend}>
              {submitting ? "Mengirim..." : "Kirim Laporan Patroli"}
            </button>

            {msg && <div className={`status-msg ${msg.type}`} role="status">{msg.text}</div>}
          </form>
        </main>
      )}

      {isAdmin && (
        <main className="container wide">
          <section className="stat-grid" aria-label="Ringkasan">
            <div className="stat">
              <span className="stat-label">Total laporan</span>
              <span className="stat-value">{logs.length}</span>
            </div>
            <div className="stat aman">
              <span className="stat-label">Aman</span>
              <span className="stat-value">{logs.length - temuanCount}</span>
            </div>
            <div className="stat temuan">
              <span className="stat-label">Temuan</span>
              <span className="stat-value">{temuanCount}</span>
            </div>
            <div className="stat">
              <span className="stat-label">Titik ter-scan</span>
              <span className="stat-value">
                {visitedCount}
                <small>/{totalCheckpoints}</small>
              </span>
            </div>
          </section>

          <section className="card">
            <div className="section-head">
              <div>
                <h2>Riwayat Patroli</h2>
                <p className="sub">Periode {periode}</p>
              </div>
              <button type="button" className="btn-export" onClick={exportExcel} disabled={exporting || loadingLogs || logs.length === 0}>
                {exporting ? "Membuat Excel..." : "Export Excel"}
              </button>
            </div>

            <div className="filter-bar">
              <div>
                <label htmlFor="tglMulai">Dari tanggal</label>
                <input
                  id="tglMulai"
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setStartDate(val);
                    if (!endDate || endDate < val) setEndDate(val);
                  }}
                />
              </div>
              <div>
                <label htmlFor="tglSelesai">Sampai tanggal</label>
                <input id="tglSelesai" type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
              </div>
              <div>
                <label htmlFor="st">Status</label>
                <select id="st" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
                  <option value="Semua">Semua</option>
                  <option value="Aman">Aman</option>
                  <option value="Temuan">Temuan</option>
                </select>
              </div>
              <div>
                <label htmlFor="ptg">Nama petugas</label>
                <input id="ptg" type="search" placeholder="Cari nama..." value={filterPetugas} onChange={(e) => setFilterPetugas(e.target.value)} />
              </div>
              <button type="button" className="btn-secondary" onClick={() => muatRiwayat()} disabled={loadingLogs}>
                {loadingLogs ? "Memuat..." : "Muat ulang"}
              </button>
            </div>

            {totalCheckpoints > 0 && (
              <div className="coverage-box">
                <div className="coverage-header">
                  <span>Cakupan titik</span>
                  <span>{visitedCount}/{totalCheckpoints} ter-scan</span>
                </div>
                <div className="coverage-bar" aria-hidden="true">
                  <span style={{ width: `${(visitedCount / totalCheckpoints) * 100}%` }} />
                </div>
                <div className="coverage-chips">
                  {checkpointEntries.map(([code, name]) => {
                    const done = visitedCodes.has(code);
                    return (
                      <span key={code} className={done ? "cp-chip done" : "cp-chip pending"} title={code}>
                        {done ? "✓" : "•"} {name}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {msg && <div className={`status-msg ${msg.type}`} role="status">{msg.text}</div>}
            {logsError && <div className="status-msg error">{logsError}</div>}

            {!loadingLogs && !logsError && logs.length === 0 && (
              <div className="empty-box">Belum ada laporan patroli untuk filter yang dipilih.</div>
            )}

            {logs.length > 0 && (
              <div className="log-grid">
                {logs.map((row, idx) => {
                  const temuan = String(row.status || "").toLowerCase() === "temuan";
                  const outOfRadius = row.radius_status === "Di Luar Radius";
                  const judul = row.nama_titik || row.kode_titik;
                  return (
                    <article className={temuan ? "log-card has-temuan" : "log-card"} key={row.id ?? `${row.tanggal}-${row.waktu}-${row.kode_titik}-${idx}`}>
                      <div className="log-thumb-wrap">
                        {row.foto_path ? (
                          <AuthImg
                            className="log-thumb"
                            path={row.foto_path}
                            alt={`Bukti ${judul}`}
                            onOpen={(src) => setPreviewPhoto({ src, title: `${row.waktu} — ${judul} (${row.petugas})` })}
                          />
                        ) : (
                          <span className="log-thumb-empty">Tanpa foto</span>
                        )}
                      </div>
                      <div className="log-body">
                        <div className="log-row-top">
                          <strong className="log-row-title">{judul}</strong>
                          <span className={temuan ? "log-badge temuan" : "log-badge aman"}>{row.status}</span>
                        </div>
                        <div className="log-meta">
                          <span className="mono">{row.tanggal && row.tanggal !== startDate ? `${row.tanggal} ` : ""}{row.waktu}</span>
                          {" • "}
                          {row.petugas}
                        </div>
                        {row.catatan && row.catatan !== "-" && <div className="log-note">{row.catatan}</div>}
                        {row.lat && row.lng && row.lat !== "-" && row.lng !== "-" && (
                          <div className={outOfRadius ? "log-gps warn" : "log-gps"}>
                            {row.lat}, {row.lng}
                            {outOfRadius && row.jarak_m !== "-" ? ` • ${row.jarak_m} m dari titik` : ""}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </main>
      )}

      {previewPhoto && (
        <Modal title={previewPhoto.title} onClose={() => setPreviewPhoto(null)} className="modal-photo">
          <img className="preview-full" src={previewPhoto.src} alt={previewPhoto.title} />
        </Modal>
      )}

      {showAkun && <AkunModal me={me} onClose={() => setShowAkun(false)} />}

      {showQrModal && (
        <Modal
          title="Label QR Checkpoint"
          onClose={() => setShowQrModal(false)}
          className="modal-wide qr-print"
          actions={<button type="button" className="btn-secondary" onClick={() => window.print()}>Cetak</button>}
        >
          <div className="qr-grid">
            {checkpointEntries.map(([code, name]) => (
              <div className="qr-tile" key={code}>
                <CompanyLogo style={{ height: 22, maxWidth: 84 }} />
                {qrImages[code] ? (
                  <img src={qrImages[code]} alt={`QR ${code}`} />
                ) : (
                  <div className="empty-box qr-wait">Membuat QR...</div>
                )}
                <strong>{name}</strong>
                <span>{code}</span>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
