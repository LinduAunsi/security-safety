import { strToU8, zipSync } from 'fflate'

// Excel laporan patroli, dibuat di browser. Tata letak sama dengan versi Flask (app.py):
// sheet "Log" (logo A1, judul C1:K3, header baris 5, data mulai baris 6, foto di kolom K),
// sheet "Rekap Titik" dan "Rekap Petugas".
// ponytail: XML OOXML ditulis langsung dengan fflate (pola src/xlsx.js di Safety Patrol), tanpa library Excel.

const HEADERS = ['Timestamp Server', 'Nama Petugas', 'Kode Titik', 'Nama Titik', 'Status', 'Catatan',
  'Latitude', 'Longitude', 'Jarak Titik (m)', 'Status Radius', 'Foto']
const WIDTHS = [20, 18, 32, 30, 12, 28, 14, 14, 15, 16, 24]
const EMU = 9525 // 1 px = 9525 EMU

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const col = (i) => String.fromCharCode(65 + i)
const cell = (ref, v, s = 0) => {
  const st = s ? ` s="${s}"` : ''
  if (v === null || v === undefined || v === '') return `<c r="${ref}"${st}/>`
  if (typeof v === 'number') return `<c r="${ref}"${st}><v>${v}</v></c>`
  return `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`
}
const row = (r, cells, ht) => `<row r="${r}"${ht ? ` ht="${ht}" customHeight="1"` : ''}>${cells.join('')}</row>`
const sheet = (body, extra = '') =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${body}${extra}</worksheet>`
const plainSheet = (rows) => sheet(`<sheetData>${rows.map((vals, i) => row(i + 1, vals.map((v, c) => cell(`${col(c)}${i + 1}`, v)))).join('')}</sheetData>`)

function areaOf(kode, areas) {
  const k = String(kode || '').trim().toUpperCase()
  if (areas[k]) return areas[k]
  if (k.startsWith('CHK-LUAR-')) return 'Area Luar'
  if (k.startsWith('CHK-DLM-')) return 'Area Dalam'
  if (k.startsWith('CHK-P2-')) return 'Plant 2'
  return 'Lainnya'
}

// Rekap seperti rebuild_summary_sheets: semua titik resmi (urut daftar), lalu kode lain yang muncul di data.
function rekap(rows, checkpoints, areas) {
  const titik = new Map(Object.entries(checkpoints).map(([k, nama]) => [k, { area: areaOf(k, areas), nama, total: 0, aman: 0, temuan: 0 }]))
  const petugas = new Map()
  for (const r of rows) {
    const kode = String(r.kode_titik || '').trim()
    if (!kode) continue
    const temuan = String(r.status || 'Aman').trim().toLowerCase() === 'temuan'
    if (!titik.has(kode)) titik.set(kode, { area: areaOf(kode, areas), nama: String(r.nama_titik || checkpoints[kode] || '-').trim(), total: 0, aman: 0, temuan: 0 })
    const nama = String(r.petugas || '-').trim()
    if (!petugas.has(nama)) petugas.set(nama, { total: 0, aman: 0, temuan: 0 })
    for (const s of [titik.get(kode), petugas.get(nama)]) {
      s.total++
      if (temuan) s.temuan++
      else s.aman++
    }
  }
  return {
    titik: [['Area', 'Kode Titik', 'Nama Titik', 'Total Scan', 'Jumlah Aman', 'Jumlah Temuan'],
      ...[...titik].map(([k, s]) => [s.area, k, s.nama, s.total, s.aman, s.temuan])],
    petugas: [['Nama Petugas', 'Total Scan', 'Aman', 'Temuan'],
      ...[...petugas].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([n, s]) => [n, s.total, s.aman, s.temuan])],
  }
}

function anchor(i, { col: c, row: r, w, h }) {
  const [cx, cy] = [Math.round(w * EMU), Math.round(h * EMU)]
  return `<xdr:oneCellAnchor><xdr:from><xdr:col>${c}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${r}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>`
    + `<xdr:ext cx="${cx}" cy="${cy}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${i + 2}" name="Gambar ${i + 1}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>`
    + `<xdr:blipFill><a:blip r:embed="rId${i + 1}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>`
    + `<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`
}

/**
 * @param {object} p
 * @param {Array<object>} p.rows        data /api/logs (sudah terfilter)
 * @param {Record<string,string>} p.checkpoints  kode → nama titik
 * @param {Record<string,string>} p.areas        kode → area
 * @param {string} p.periodLabel        teks baris C3
 * @param {{bytes: Uint8Array, w: number, h: number, ext: string}|null} p.logo
 * @param {Map<string, {bytes: Uint8Array, w: number, h: number}>} p.photos  foto_path → gambar
 * @returns {Blob}
 */
export function buatExcel({ rows, checkpoints, areas, periodLabel, logo, photos }) {
  const images = []
  if (logo) {
    const h = 54
    images.push({ ...logo, col: 0, row: 0, w: Math.max(36, Math.floor(logo.w * (h / Math.max(1, logo.h)))), h })
  }

  const dataRows = rows.map((r, i) => {
    const n = 6 + i
    const foto = String(r.foto_path || '').trim()
    const img = foto && photos.get(foto)
    let ht
    if (img) {
      const w = 140
      const h = Math.max(40, Math.floor(img.h * (w / Math.max(1, img.w))))
      images.push({ ...img, ext: 'jpeg', col: 10, row: n - 1, w, h })
      ht = Math.max(36, Math.floor(h * 0.78) + 6)
    }
    const vals = [`${r.tanggal || ''} ${r.waktu || ''}`.trim(), r.petugas || '-', r.kode_titik || '-', r.nama_titik || '-', r.status || 'Aman',
      r.catatan || '-', r.lat || '-', r.lng || '-', r.jarak_m ?? '-', r.radius_status || 'Tidak Diatur', foto ? '' : '-']
    return row(n, vals.map((v, c) => cell(`${col(c)}${n}`, String(v))), ht)
  })

  const logXml = sheet(
    `<cols>${WIDTHS.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
    + '<sheetData>'
    + row(1, [cell('C1', 'LAPORAN PATROLI KEAMANAN', 1)], 24)
    + row(2, [cell('C2', 'PT YAHATA INDONESIA', 2)], 20)
    + row(3, [cell('C3', periodLabel, 3)], 16)
    + row(4, [], 8)
    + row(5, HEADERS.map((t, c) => cell(`${col(c)}5`, t, 4)), 22)
    + dataRows.join('')
    + '</sheetData><mergeCells count="3"><mergeCell ref="C1:K1"/><mergeCell ref="C2:K2"/><mergeCell ref="C3:K3"/></mergeCells>',
    images.length ? '<drawing r:id="rId1"/>' : '',
  )

  const { titik, petugas } = rekap(rows, checkpoints, areas)
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const rels = (items) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.join('')}</Relationships>`
  const rel = (id, type, target) => `<Relationship Id="${id}" Type="${R}/${type}" Target="${target}"/>`

  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + '<Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="png" ContentType="image/png"/>'
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + [1, 2, 3].map((i) => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + (images.length ? '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' : '')
      + '</Types>',
    '_rels/.rels': rels([rel('rId1', 'officeDocument', 'xl/workbook.xml')]),
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${R}"><sheets>`
      + '<sheet name="Log" sheetId="1" r:id="rId1"/><sheet name="Rekap Titik" sheetId="2" r:id="rId2"/><sheet name="Rekap Petugas" sheetId="3" r:id="rId3"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': rels([1, 2, 3].map((i) => rel(`rId${i}`, 'worksheet', `worksheets/sheet${i}.xml`)).concat(rel('rId4', 'styles', 'styles.xml'))),
    'xl/styles.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      + '<fonts count="5"><font><sz val="11"/><name val="Calibri"/></font>'
      + '<font><b/><sz val="14"/><color rgb="FF1F2937"/><name val="Calibri"/></font>'
      + '<font><b/><sz val="11"/><color rgb="FF374151"/><name val="Calibri"/></font>'
      + '<font><i/><sz val="10"/><color rgb="FF4B5563"/><name val="Calibri"/></font>'
      + '<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>'
      + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
      + '<fill><patternFill patternType="solid"><fgColor rgb="FF1F2937"/><bgColor rgb="FF1F2937"/></patternFill></fill></fills>'
      + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
      + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5">'
      + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
      + [1, 2, 3].map((f) => `<xf numFmtId="0" fontId="${f}" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>`).join('')
      + '<xf numFmtId="0" fontId="4" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
      + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    'xl/worksheets/sheet1.xml': logXml,
    'xl/worksheets/sheet2.xml': plainSheet(titik),
    'xl/worksheets/sheet3.xml': plainSheet(petugas),
  }

  if (images.length) {
    files['xl/worksheets/_rels/sheet1.xml.rels'] = rels([rel('rId1', 'drawing', '../drawings/drawing1.xml')])
    files['xl/drawings/drawing1.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="' + R + '">'
      + images.map((img, i) => anchor(i, img)).join('') + '</xdr:wsDr>'
    files['xl/drawings/_rels/drawing1.xml.rels'] = rels(images.map((img, i) => rel(`rId${i + 1}`, 'image', `../media/image${i + 1}.${img.ext}`)))
    images.forEach((img, i) => { files[`xl/media/image${i + 1}.${img.ext}`] = img.bytes })
  }

  const zipped = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v])))
  return new Blob([zipped], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

// Gambar (Blob) → bytes + ukuran asli, untuk ditempel di Excel.
export async function gambar(blob) {
  const bmp = await createImageBitmap(blob)
  const out = { bytes: new Uint8Array(await blob.arrayBuffer()), w: bmp.width, h: bmp.height }
  bmp.close()
  return out
}
