// Semua data lewat API Laravel (app/, routes/api.php). Token di sessionStorage: hilang saat tab/browser
// ditutup. Server menolak token yang 60 menit tidak dipakai → kembali ke portal Safety untuk login ulang.
const KEY = 'token'
const store = sessionStorage
const auth = () => ({ Authorization: `Bearer ${store.getItem(KEY)}` })

// Portal Safety (pintu masuk). Produksi: isi VITE_SUPERAPPS_URL saat build. Dev: host sama, port 5174.
export const PORTAL = import.meta.env.VITE_SUPERAPPS_URL || `${location.protocol}//${location.hostname}:5174`

export async function api(path, { body, method = body ? 'POST' : 'GET' } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    body: body && JSON.stringify(body),
    headers: { Accept: 'application/json', ...auth(), ...(body && { 'Content-Type': 'application/json' }) },
  })
  if (res.status === 401 && store.getItem(KEY)) {
    store.removeItem(KEY)
    location.href = PORTAL
  }
  if (res.status === 204) return null
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message || data.error || `Server error (${res.status})`)
  return data
}

export const hasToken = () => !!store.getItem(KEY)

// Masuk dari portal Safety. Token lama dibuang dulu: tiket gagal = keluar, bukan tetap memakai akun sebelumnya.
export async function loginSso(tiket) {
  store.removeItem(KEY)
  const { token } = await api('/sso', { body: { tiket } })
  store.setItem(KEY, token)
}

export function logout() {
  api('/logout', { method: 'POST' }).catch(() => {}).finally(() => {
    store.removeItem(KEY)
    location.href = PORTAL
  })
}

// Foto bukti privat: diambil dengan token. Hasil: Blob (untuk <img> lewat URL lokal dan untuk Excel).
export async function photoBlob(fotoPath) {
  const path = String(fotoPath || '').replace(/\\/g, '/').replace(/^logs\//i, '').replace(/^\/+/, '')
  if (!path) return null
  const res = await fetch(`/api/photo/${path.split('/').map(encodeURIComponent).join('/')}`, { headers: auth() })
  if (!res.ok) return null
  return res.blob()
}

// Kompres foto di browser sampai <= ~95 KB, urutan percobaan sama dengan versi Flask (lebar maks, kualitas).
const PERCOBAAN = [[520, 0.5], [520, 0.4], [480, 0.4], [480, 0.32], [420, 0.3]]
const MAX_BYTES = 97_280

export async function kompresFoto(file) {
  const bmp = await createImageBitmap(file)
  let dataUrl = ''
  for (const [maxW, q] of PERCOBAAN) {
    const k = Math.min(1, maxW / bmp.width)
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.max(1, Math.round(bmp.height * k)) })
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height)
    dataUrl = c.toDataURL('image/jpeg', q)
    if (bytesOf(dataUrl) <= MAX_BYTES) break
  }
  bmp.close()
  return { dataUrl, kb: Math.round(bytesOf(dataUrl) / 1024) }
}

const bytesOf = (dataUrl) => Math.floor(((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4)
