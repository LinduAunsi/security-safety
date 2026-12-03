import base64
from datetime import datetime, timedelta, timezone
import inspect
import io
import json
import math
import os
from pathlib import Path
from threading import Lock
from urllib import parse, request as urlrequest

from flask import Flask, jsonify, request, send_file, send_from_directory
from flask_cors import CORS
from openpyxl import Workbook, load_workbook
from openpyxl.drawing.image import Image as XLImage
from PIL import Image as PILImage

from database import get_logs_by_date, init_db, insert_patrol_log

try:
    from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
    try:
        TZ_WIB = ZoneInfo("Asia/Jakarta")
    except ZoneInfoNotFoundError:
        TZ_WIB = timezone(timedelta(hours=7))
except Exception:
    TZ_WIB = timezone(timedelta(hours=7))

BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIST = BASE_DIR / "frontend" / "dist"
LOG_DIR = BASE_DIR / "logs"
PHOTO_ROOT = LOG_DIR / "photos"
PENDING_FILE = BASE_DIR / "pending_scans.jsonl"

LOG_DIR.mkdir(parents=True, exist_ok=True)
PHOTO_ROOT.mkdir(parents=True, exist_ok=True)
FILE_LOCK = Lock()

app = Flask(__name__, static_folder=str(FRONTEND_DIST), static_url_path="/")
CORS(app)

# Sesuaikan daftar kode dan nama titik resmi perusahaan dengan isi QR Code
VALID_CHECKPOINTS = {
    "CHK-01-GERBANG-UTAMA": "Gerbang Utama",
    "CHK-02-POS-TENGAH": "Pos Tengah",
    "CHK-03-GUDANG-BARANG": "Gudang Barang",
    "CHK-04-AREA-PANEL": "Area Panel Listrik",
}

# Opsional: isi (lat, lon) titik resmi jika ingin validasi jarak GPS.
# Kosongkan / biarkan None jika titik belum diukur koordinatnya.
CHECKPOINT_COORDS: dict[str, tuple[float, float] | None] = {
    "CHK-01-GERBANG-UTAMA": None,
    "CHK-02-POS-TENGAH": None,
    "CHK-03-GUDANG-BARANG": None,
    "CHK-04-AREA-PANEL": None,
}
MAX_RADIUS_METERS = float(os.getenv("PATROL_MAX_RADIUS_M", "100"))

TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
TELEGRAM_CHAT_ID = os.getenv("TELEGRAM_CHAT_ID", "").strip()

LOG_HEADERS = [
    "Timestamp Server",
    "Shift",
    "Nama Petugas",
    "Kode Titik",
    "Nama Titik",
    "Status",
    "Catatan",
    "Latitude",
    "Longitude",
    "Jarak Titik (m)",
    "Status Radius",
    "Foto",
]


def detect_shift_from_dt(dt: datetime) -> str:
    hour = dt.hour
    if 6 <= hour < 14:
        return "Shift 1 (Pagi)"
    if 14 <= hour < 22:
        return "Shift 2 (Siang/Sore)"
    return "Shift 3 (Malam)"


def parse_record_dt(timestamp_str: str | None, fallback_dt: datetime) -> datetime:
    if not timestamp_str:
        return fallback_dt
    try:
        parsed = datetime.strptime(timestamp_str, "%Y-%m-%d %H:%M:%S")
        return parsed.replace(tzinfo=TZ_WIB)
    except ValueError:
        return fallback_dt


def compute_radius_info(kode_titik: str, lat_str: str, lng_str: str) -> tuple[str, str]:
    ref = CHECKPOINT_COORDS.get(kode_titik)
    if not ref:
        return "-", "Tidak Diatur"
    try:
        lat1 = float(lat_str)
        lon1 = float(lng_str)
    except (TypeError, ValueError):
        return "-", "GPS Kosong"

    lat2, lon2 = ref
    r_earth = 6371000.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)

    a = (
        math.sin(d_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    )
    meters = r_earth * (2 * math.atan2(math.sqrt(a), math.sqrt(1 - a)))
    dist_rounded = f"{meters:.1f}"
    status_radius = "Di Luar Radius" if meters > MAX_RADIUS_METERS else "Dalam Radius"
    return dist_rounded, status_radius


def send_temuan_telegram(record: dict) -> None:
    if not TELEGRAM_BOT_TOKEN or not TELEGRAM_CHAT_ID:
        return
    if str(record.get("status") or "").strip().lower() != "temuan":
        return

    text = (
        "🚨 *TEMUAN PATROLI KEAMANAN*\n"
        f"• Waktu: `{record.get('timestamp', '-')}` ({record.get('shift', '-')})\n"
        f"• Petugas: *{record.get('petugas', '-')}*\n"
        f"• Titik: *{record.get('nama_titik', '-')}* (`{record.get('kode_titik', '-')}`)\n"
        f"• Catatan: {record.get('catatan', '-')}\n"
        f"• GPS: `{record.get('lat', '-')}, {record.get('lng', '-')}`\n"
        f"• Radius: {record.get('radius_status', '-')}"
        + (f" ({record.get('jarak_m')} m)" if record.get("jarak_m") not in (None, "", "-") else "")
    )

    api_url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage"
    payload = parse.urlencode({
        "chat_id": TELEGRAM_CHAT_ID,
        "text": text,
        "parse_mode": "Markdown",
    }).encode("utf-8")

    try:
        req = urlrequest.Request(api_url, data=payload, method="POST")
        with urlrequest.urlopen(req, timeout=5):
            pass
    except Exception as exc:
        print("TELEGRAM WARN:", repr(exc), flush=True)


def get_daily_excel_path(dt: datetime) -> Path:
    return LOG_DIR / f"log_patroli_{dt.strftime('%Y-%m-%d')}.xlsx"


def save_compressed_photo_from_b64(foto_b64: str, dt: datetime, kode_titik: str) -> str | None:
    if not foto_b64:
        return None

    raw_b64 = foto_b64.split(",", 1)[1] if "," in foto_b64 else foto_b64
    img_bytes = base64.b64decode(raw_b64)

    with PILImage.open(io.BytesIO(img_bytes)) as img:
        if img.mode != "RGB":
            img = img.convert("RGB")

        max_w = 800
        if img.width > max_w:
            new_h = max(1, int(img.height * (max_w / img.width)))
            img = img.resize((max_w, new_h), PILImage.Resampling.LANCZOS)

        day_dir = PHOTO_ROOT / dt.strftime("%Y-%m-%d")
        day_dir.mkdir(parents=True, exist_ok=True)

        stamp = dt.strftime("%H%M%S_%f")
        safe_code = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in kode_titik)
        photo_path = day_dir / f"{stamp}_{safe_code}.jpg"

        img.save(photo_path, format="JPEG", quality=70, optimize=True)

    return str(photo_path.relative_to(LOG_DIR))


def format_log_sheet_layout(ws) -> None:
    col_widths = {
        "A": 20,
        "B": 18,
        "C": 18,
        "D": 22,
        "E": 20,
        "F": 12,
        "G": 28,
        "H": 14,
        "I": 14,
        "J": 15,
        "K": 16,
        "L": 24,
    }
    for col_letter, width in col_widths.items():
        current = ws.column_dimensions[col_letter].width or 0
        if width > current:
            ws.column_dimensions[col_letter].width = width


def rebuild_summary_sheets(wb: Workbook) -> None:
    for sheet_name in ("Rekap", "Rekap Titik", "Rekap Shift & Petugas"):
        if sheet_name in wb.sheetnames:
            del wb[sheet_name]

    log_ws = wb["Log"] if "Log" in wb.sheetnames else None

    cp_ws = wb.create_sheet(title="Rekap Titik")
    cp_ws.append(["Kode Titik", "Nama Titik", "Total Scan", "Jumlah Aman", "Jumlah Temuan"])

    sp_ws = wb.create_sheet(title="Rekap Shift & Petugas")
    sp_ws.append(["Shift", "Nama Petugas", "Total Scan", "Aman", "Temuan"])

    summary_cp = {
        code: {"name": name, "total": 0, "aman": 0, "temuan": 0}
        for code, name in VALID_CHECKPOINTS.items()
    }
    summary_sp: dict[tuple[str, str], dict[str, int]] = {}

    if log_ws:
        for row in log_ws.iter_rows(min_row=2, values_only=True):
            if not row or not row[3]:
                continue
            ts_val = str(row[0] or "").strip()
            shift_val = str(row[1] or "").strip()
            if not shift_val or shift_val == "-":
                try:
                    dt_parsed = datetime.strptime(ts_val, "%Y-%m-%d %H:%M:%S")
                    shift_val = detect_shift_from_dt(dt_parsed)
                except ValueError:
                    shift_val = "Shift Tidak Diketahui"

            petugas_val = str(row[2] or "-").strip()
            code = str(row[3] or "").strip()
            name = str(row[4] or VALID_CHECKPOINTS.get(code, "-")).strip()
            status_val = str(row[5] or "Aman").strip().lower()
            is_temuan = status_val == "temuan"

            if code not in summary_cp:
                summary_cp[code] = {"name": name, "total": 0, "aman": 0, "temuan": 0}
            summary_cp[code]["total"] += 1
            if is_temuan:
                summary_cp[code]["temuan"] += 1
            else:
                summary_cp[code]["aman"] += 1

            sp_key = (shift_val, petugas_val)
            if sp_key not in summary_sp:
                summary_sp[sp_key] = {"total": 0, "aman": 0, "temuan": 0}
            summary_sp[sp_key]["total"] += 1
            if is_temuan:
                summary_sp[sp_key]["temuan"] += 1
            else:
                summary_sp[sp_key]["aman"] += 1

    for code, stats in summary_cp.items():
        cp_ws.append([code, stats["name"], stats["total"], stats["aman"], stats["temuan"]])

    for (shift_name, petugas_name), st in sorted(summary_sp.items()):
        sp_ws.append([shift_name, petugas_name, st["total"], st["aman"], st["temuan"]])


def _attach_row_photo_to_excel(ws, row_idx: int, rel_photo: str | None) -> None:
    if not rel_photo:
        return
    abs_photo = LOG_DIR / rel_photo
    if abs_photo.exists():
        try:
            xl_img = XLImage(str(abs_photo))
            target_w = 140
            scale = target_w / max(1, xl_img.width)
            target_h = max(40, int(xl_img.height * scale))
            xl_img.width = target_w
            xl_img.height = target_h

            ws.row_dimensions[row_idx].height = max(36, int(target_h * 0.78) + 6)
            ws.add_image(xl_img, f"L{row_idx}")
        except Exception:
            ws.cell(row=row_idx, column=12, value=rel_photo)


def append_records_to_excel(records: list[dict], dt: datetime) -> None:
    excel_path = get_daily_excel_path(dt)
    if excel_path.exists():
        wb = load_workbook(excel_path)
        ws = wb["Log"] if "Log" in wb.sheetnames else wb.active
        ws.title = "Log"
    else:
        wb = Workbook()
        ws = wb.active
        ws.title = "Log"
        ws.append(LOG_HEADERS)

    format_log_sheet_layout(ws)

    for item in records:
        rel_photo = item.get("foto_rel")
        ws.append([
            item["timestamp"],
            item.get("shift") or detect_shift_from_dt(dt),
            item["petugas"],
            item["kode_titik"],
            item["nama_titik"],
            item["status"],
            item["catatan"],
            item["lat"],
            item["lng"],
            item.get("jarak_m", "-"),
            item.get("radius_status", "Tidak Diatur"),
            "" if rel_photo else "-",
        ])
        _attach_row_photo_to_excel(ws, ws.max_row, rel_photo)

    rebuild_summary_sheets(wb)
    wb.save(excel_path)


def build_excel_bytes_from_db_rows(rows: list[dict]) -> io.BytesIO:
    wb = Workbook()
    ws = wb.active
    ws.title = "Log"
    ws.append(LOG_HEADERS)
    format_log_sheet_layout(ws)

    for r in rows:
        tanggal_str = str(r.get("tanggal") or "").strip()
        waktu_str = str(r.get("waktu") or "").strip()
        timestamp_str = f"{tanggal_str} {waktu_str}".strip()
        rel_photo = str(r.get("foto_path") or "").strip() or None
        kode_titik = str(r.get("kode_titik") or "").strip()
        lat_val = str(r.get("lat") or "-").strip()
        lng_val = str(r.get("lng") or "-").strip()

        try:
            dt_obj = datetime.strptime(timestamp_str, "%Y-%m-%d %H:%M:%S").replace(tzinfo=TZ_WIB)
            shift_label = detect_shift_from_dt(dt_obj)
        except ValueError:
            shift_label = "-"

        jarak_m, radius_status = compute_radius_info(kode_titik, lat_val, lng_val)

        ws.append([
            timestamp_str,
            shift_label,
            str(r.get("petugas") or "-"),
            kode_titik or "-",
            str(r.get("nama_titik") or "-"),
            str(r.get("status") or "Aman"),
            str(r.get("catatan") or "-"),
            lat_val,
            lng_val,
            jarak_m,
            radius_status,
            "" if rel_photo else "-",
        ])
        _attach_row_photo_to_excel(ws, ws.max_row, rel_photo)

    rebuild_summary_sheets(wb)

    buffer = io.BytesIO()
    wb.save(buffer)
    buffer.seek(0)
    return buffer


def save_pending(record: dict) -> None:
    with PENDING_FILE.open("a", encoding="utf-8") as f:
        f.write(json.dumps(record, ensure_ascii=False) + "\n")


def count_pending_items() -> int:
    if not PENDING_FILE.exists():
        return 0
    return sum(1 for line in PENDING_FILE.read_text(encoding="utf-8").splitlines() if line.strip())


def _call_insert_patrol_log(payload: dict, dt: datetime) -> None:
    sig = inspect.signature(insert_patrol_log)
    kwargs = dict(payload)
    if "now" in sig.parameters:
        kwargs["now"] = dt
    insert_patrol_log(**kwargs)


def sync_record_to_postgres(record: dict, fallback_dt: datetime) -> bool:
    try:
        dt = parse_record_dt(record.get("timestamp"), fallback_dt)
        _call_insert_patrol_log(
            {
                "petugas": record["petugas"],
                "kode_titik": record["kode_titik"],
                "nama_titik": record["nama_titik"],
                "status": record["status"],
                "catatan": record["catatan"],
                "lat": record["lat"],
                "lng": record["lng"],
                "foto_path": record.get("foto_rel") or "",
            },
            dt,
        )
        return True
    except Exception as exc:
        print("PG ERROR:", repr(exc), flush=True)
        return False


def flush_pending(dt: datetime) -> int:
    if not PENDING_FILE.exists():
        return 0
    lines = PENDING_FILE.read_text(encoding="utf-8").splitlines()
    queued = [json.loads(line) for line in lines if line.strip()]
    if not queued:
        PENDING_FILE.unlink(missing_ok=True)
        return 0

    remaining = []
    excel_by_dt: dict[datetime, list[dict]] = {}

    for item in queued:
        item_dt = parse_record_dt(item.get("timestamp"), dt)
        if not item.get("shift"):
            item["shift"] = detect_shift_from_dt(item_dt)

        if item.get("needs_db", True):
            if sync_record_to_postgres(item, item_dt):
                item["needs_db"] = False
            else:
                remaining.append(item)
                continue

        if item.get("needs_excel", True):
            excel_by_dt.setdefault(item_dt, []).append(item)

    for item_dt, batch in excel_by_dt.items():
        try:
            append_records_to_excel(batch, item_dt)
        except PermissionError:
            for item in batch:
                item["needs_excel"] = True
                remaining.append(item)

    if remaining:
        PENDING_FILE.write_text(
            "\n".join(json.dumps(r, ensure_ascii=False) for r in remaining) + "\n",
            encoding="utf-8",
        )
    else:
        PENDING_FILE.unlink(missing_ok=True)

    return len(remaining)


def fetch_filtered_logs_for_range(
    start_str: str,
    end_str: str,
    status_filter: str = "",
    petugas_filter: str = "",
    shift_filter: str = "",
) -> list[dict]:
    start_dt = datetime.strptime(start_str, "%Y-%m-%d").date()
    end_dt = datetime.strptime(end_str, "%Y-%m-%d").date()
    if end_dt < start_dt:
        raise ValueError("Tanggal akhir tidak boleh lebih kecil dari tanggal mulai.")

    combined: list[dict] = []
    cur = start_dt
    while cur <= end_dt:
        day_rows = get_logs_by_date(cur.strftime("%Y-%m-%d"))
        for r in day_rows:
            item = dict(r)
            item["tanggal"] = item.get("tanggal") or cur.strftime("%Y-%m-%d")
            ts_full = f"{item.get('tanggal', '')} {item.get('waktu', '')}".strip()
            try:
                dt_obj = datetime.strptime(ts_full, "%Y-%m-%d %H:%M:%S").replace(tzinfo=TZ_WIB)
                shift_lbl = detect_shift_from_dt(dt_obj)
            except ValueError:
                shift_lbl = "-"
            item["shift"] = shift_lbl

            jarak_m, radius_status = compute_radius_info(
                str(item.get("kode_titik") or ""),
                str(item.get("lat") or ""),
                str(item.get("lng") or ""),
            )
            item["jarak_m"] = jarak_m
            item["radius_status"] = radius_status
            combined.append(item)
        cur += timedelta(days=1)

    st_low = status_filter.strip().lower()
    ptg_low = petugas_filter.strip().lower()
    sh_low = shift_filter.strip().lower()

    if st_low and st_low != "semua":
        combined = [r for r in combined if str(r.get("status") or "").strip().lower() == st_low]
    if ptg_low:
        combined = [r for r in combined if ptg_low in str(r.get("petugas") or "").strip().lower()]
    if sh_low and sh_low != "semua":
        combined = [r for r in combined if sh_low in str(r.get("shift") or "").strip().lower()]

    return combined


@app.get("/api/checkpoints")
def checkpoints():
    return jsonify({
        "checkpoints": VALID_CHECKPOINTS,
        "coords": {k: v for k, v in CHECKPOINT_COORDS.items() if v is not None},
        "max_radius_meters": MAX_RADIUS_METERS,
    })


@app.get("/api/status")
def system_status():
    now_wib = datetime.now(TZ_WIB)
    return jsonify({
        "ok": True,
        "waktu_wib": now_wib.strftime("%Y-%m-%d %H:%M:%S"),
        "shift": detect_shift_from_dt(now_wib),
        "pending_count": count_pending_items(),
        "telegram_enabled": bool(TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID),
    })


@app.post("/api/pending/flush")
def manual_flush_pending():
    try:
        now_wib = datetime.now(TZ_WIB)
        with FILE_LOCK:
            sisa = flush_pending(now_wib)
        return jsonify({"ok": True, "remaining": sisa})
    except Exception as exc:
        return jsonify({"ok": False, "error": str(exc)}), 500


@app.get("/api/photo/<path:rel_path>")
def get_patrol_photo(rel_path: str):
    try:
        safe_rel = Path(rel_path)
        if safe_rel.is_absolute() or ".." in safe_rel.parts:
            return jsonify({"ok": False, "error": "Path foto tidak valid."}), 400

        target = (LOG_DIR / safe_rel).resolve()
        photos_root = PHOTO_ROOT.resolve()
        if photos_root not in target.parents and target != photos_root:
            return jsonify({"ok": False, "error": "Akses foto ditolak."}), 403

        if not target.exists() or not target.is_file():
            return jsonify({"ok": False, "error": "Foto tidak ditemukan."}), 404

        return send_file(target, mimetype="image/jpeg")
    except Exception as exc:
        return jsonify({"ok": False, "error": str(exc)}), 500


@app.get("/api/logs")
def get_logs():
    try:
        now_wib = datetime.now(TZ_WIB)
        today_str = now_wib.strftime("%Y-%m-%d")
        tanggal_str = (request.args.get("tanggal") or "").strip()
        start_str = (request.args.get("tanggal_mulai") or tanggal_str or today_str).strip()
        end_str = (request.args.get("tanggal_selesai") or tanggal_str or start_str).strip()
        status_filter = (request.args.get("status") or "").strip()
        petugas_filter = (request.args.get("petugas") or "").strip()
        shift_filter = (request.args.get("shift") or "").strip()

        rows = fetch_filtered_logs_for_range(
            start_str=start_str,
            end_str=end_str,
            status_filter=status_filter,
            petugas_filter=petugas_filter,
            shift_filter=shift_filter,
        )

        return jsonify({
            "ok": True,
            "tanggal": start_str,
            "tanggal_mulai": start_str,
            "tanggal_selesai": end_str,
            "total": len(rows),
            "pending_count": count_pending_items(),
            "logs": rows,
        })
    except ValueError as exc:
        return jsonify({"ok": False, "error": str(exc)}), 400
    except Exception as exc:
        return jsonify({"ok": False, "error": str(exc)}), 500


@app.get("/api/export/excel")
def export_excel_from_db():
    try:
        now_wib = datetime.now(TZ_WIB)
        today_str = now_wib.strftime("%Y-%m-%d")
        tanggal_str = (request.args.get("tanggal") or "").strip()
        start_str = (request.args.get("tanggal_mulai") or tanggal_str or today_str).strip()
        end_str = (request.args.get("tanggal_selesai") or tanggal_str or start_str).strip()
        status_filter = (request.args.get("status") or "").strip()
        petugas_filter = (request.args.get("petugas") or "").strip()
        shift_filter = (request.args.get("shift") or "").strip()

        rows = fetch_filtered_logs_for_range(
            start_str=start_str,
            end_str=end_str,
            status_filter=status_filter,
            petugas_filter=petugas_filter,
            shift_filter=shift_filter,
        )

        excel_buffer = build_excel_bytes_from_db_rows(rows)
        filename = (
            f"log_patroli_db_{start_str}.xlsx"
            if start_str == end_str
            else f"log_patroli_db_{start_str}_sd_{end_str}.xlsx"
        )

        return send_file(
            excel_buffer,
            as_attachment=True,
            download_name=filename,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
    except ValueError as exc:
        return jsonify({"ok": False, "error": str(exc)}), 400
    except Exception as exc:
        return jsonify({"ok": False, "error": str(exc)}), 500


@app.post("/api/scan")
def scan():
    try:
        data = request.get_json(force=True) or {}
        petugas = str(data.get("petugas") or "").strip()
        kode_titik = str(data.get("kode_titik") or "").strip()
        status = str(data.get("status") or "Aman").strip()
        catatan = str(data.get("catatan") or "").strip() or "-"
        lat = str(data.get("lat") or "").strip() or "-"
        lng = str(data.get("lng") or "").strip() or "-"
        foto_b64 = str(data.get("foto_base64") or "").strip()

        if not petugas:
            return jsonify({"ok": False, "error": "Nama petugas wajib diisi."}), 400
        if not kode_titik:
            return jsonify({"ok": False, "error": "Kode titik wajib di-scan atau diisi."}), 400
        if kode_titik not in VALID_CHECKPOINTS:
            return jsonify({
                "ok": False,
                "error": f"Kode titik '{kode_titik}' tidak terdaftar sebagai titik resmi."
            }), 400

        now_wib = datetime.now(TZ_WIB)
        waktu_server = now_wib.strftime("%Y-%m-%d %H:%M:%S")
        shift_label = detect_shift_from_dt(now_wib)
        nama_titik = VALID_CHECKPOINTS[kode_titik]
        jarak_m, radius_status = compute_radius_info(kode_titik, lat, lng)

        foto_rel = save_compressed_photo_from_b64(foto_b64, now_wib, kode_titik)

        record = {
            "timestamp": waktu_server,
            "shift": shift_label,
            "petugas": petugas,
            "kode_titik": kode_titik,
            "nama_titik": nama_titik,
            "status": status,
            "catatan": catatan,
            "lat": lat,
            "lng": lng,
            "jarak_m": jarak_m,
            "radius_status": radius_status,
            "foto_rel": foto_rel,
            "needs_db": True,
            "needs_excel": True,
        }

        warnings = []
        if radius_status == "Di Luar Radius":
            warnings.append(f"Peringatan GPS: posisi {jarak_m} m dari titik {nama_titik}.")

        with FILE_LOCK:
            flush_pending(now_wib)

            db_ok = sync_record_to_postgres(record, now_wib)
            record["needs_db"] = not db_ok
            if not db_ok:
                warnings.append("Koneksi PostgreSQL sedang bermasalah; data diamankan ke antrean.")

            try:
                append_records_to_excel([record], now_wib)
                record["needs_excel"] = False
            except PermissionError:
                record["needs_excel"] = True
                warnings.append("File Excel sedang dibuka. Data diamankan ke antrean dan masuk otomatis saat file ditutup.")

            if record["needs_db"] or record["needs_excel"]:
                save_pending(record)
                send_temuan_telegram(record)
                return jsonify({
                    "ok": True,
                    "waktu": waktu_server,
                    "shift": shift_label,
                    "radius_status": radius_status,
                    "jarak_m": jarak_m,
                    "pending_count": count_pending_items(),
                    "warning": " ".join(warnings),
                })

        send_temuan_telegram(record)

        return jsonify({
            "ok": True,
            "waktu": waktu_server,
            "shift": shift_label,
            "radius_status": radius_status,
            "jarak_m": jarak_m,
            "pending_count": count_pending_items(),
            "warning": " ".join(warnings) if warnings else "",
        })
    except Exception as exc:
        return jsonify({"ok": False, "error": str(exc)}), 500


@app.route("/", defaults={"path": ""})
@app.route("/<path:path>")
def serve_react(path):
    index_file = FRONTEND_DIST / "index.html"
    if not index_file.exists():
        return (
            "Folder frontend/dist belum ditemukan. Jalankan `npm run build` di folder frontend terlebih dahulu.",
            503,
        )
    if path:
        target = FRONTEND_DIST / path
        if target.is_file():
            return send_from_directory(FRONTEND_DIST, path)
    return send_from_directory(FRONTEND_DIST, "index.html")


if __name__ == "__main__":
    init_db()
    from waitress import serve
    serve(app, host="0.0.0.0", port=3000)