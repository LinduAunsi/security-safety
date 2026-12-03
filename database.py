import os
from datetime import datetime
from zoneinfo import ZoneInfo
import psycopg2
from psycopg2.extras import RealDictCursor

WIB = ZoneInfo("Asia/Jakarta")


def get_connection():
    dsn = os.getenv("DATABASE_URL")
    if dsn:
        return psycopg2.connect(dsn, cursor_factory=RealDictCursor)

    return psycopg2.connect(
        host=os.getenv("PGHOST", "localhost"),
        port=int(os.getenv("PGPORT", "5432")),
        dbname=os.getenv("PGDATABASE", "patroli_security"),
        user=os.getenv("PGUSER", "postgres"),
        password=os.getenv("PGPASSWORD", ""),
        cursor_factory=RealDictCursor,
    )


def init_db() -> None:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS checkpoints (
                    kode_titik TEXT PRIMARY KEY,
                    nama_titik TEXT NOT NULL,
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                """
            )
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS patrol_logs (
                    id SERIAL PRIMARY KEY,
                    tanggal DATE NOT NULL,
                    waktu TIME NOT NULL,
                    petugas TEXT NOT NULL,
                    kode_titik TEXT NOT NULL,
                    nama_titik TEXT NOT NULL,
                    status TEXT NOT NULL,
                    catatan TEXT NOT NULL DEFAULT '',
                    lat TEXT NOT NULL DEFAULT '',
                    lng TEXT NOT NULL DEFAULT '',
                    foto_path TEXT NOT NULL DEFAULT '',
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                """
            )
            cur.execute(
                "CREATE INDEX IF NOT EXISTS idx_patrol_logs_tanggal ON patrol_logs(tanggal);"
            )
            cur.execute(
                "CREATE INDEX IF NOT EXISTS idx_patrol_logs_titik ON patrol_logs(kode_titik);"
            )
        conn.commit()


def insert_patrol_log(
    *,
    petugas: str,
    kode_titik: str,
    nama_titik: str,
    status: str,
    catatan: str = "",
    lat: str = "",
    lng: str = "",
    foto_path: str = "",
) -> dict:
    now = datetime.now(WIB)
    tanggal = now.date()
    waktu = now.time().replace(microsecond=0)

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO patrol_logs (
                    tanggal, waktu, petugas, kode_titik, nama_titik,
                    status, catatan, lat, lng, foto_path, created_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING id, tanggal, waktu;
                """,
                (
                    tanggal,
                    waktu,
                    petugas,
                    kode_titik,
                    nama_titik,
                    status,
                    catatan,
                    lat,
                    lng,
                    foto_path,
                    now,
                ),
            )
            row = cur.fetchone()
        conn.commit()
        return {
            "id": row["id"],
            "tanggal": row["tanggal"].strftime("%Y-%m-%d"),
            "waktu": row["waktu"].strftime("%H:%M:%S"),
        }


def get_logs_by_date(tanggal_str: str) -> list[dict]:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, tanggal, waktu, petugas, kode_titik, nama_titik,
                       status, catatan, lat, lng, foto_path
                FROM patrol_logs
                WHERE tanggal = %s
                ORDER BY id ASC;
                """,
                (tanggal_str,),
            )
            rows = cur.fetchall()
            result = []
            for r in rows:
                item = dict(r)
                item["tanggal"] = item["tanggal"].strftime("%Y-%m-%d")
                item["waktu"] = item["waktu"].strftime("%H:%M:%S")
                result.append(item)
            return result