const express = require("express");
const cors = require("cors");
const XLSX = require("xlsx");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = 3000;
const EXCEL_PATH = path.join(__dirname, "log_patroli.xlsx");

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname)); // melayani index.html

function formatWaktuWIB() {
  return new Date().toLocaleString("sv-SE", { timeZone: "Asia/Jakarta" });
}

app.post("/api/scan", (req, res) => {
  try {
    const { petugas, kode_titik, status, catatan, lat, lng } = req.body;
    const waktuServer = formatWaktuWIB();

    let workbook;
    let worksheet;

    if (fs.existsSync(EXCEL_PATH)) {
      workbook = XLSX.readFile(EXCEL_PATH);
      const sheetName = workbook.SheetNames[0];
      worksheet = workbook.Sheets[sheetName];
    } else {
      workbook = XLSX.utils.book_new();
      worksheet = XLSX.aoa_to_sheet([[
        "Timestamp Server", "Nama Petugas", "Kode Titik", "Status", "Catatan", "Latitude", "Longitude"
      ]]);
      XLSX.utils.book_append_sheet(workbook, worksheet, "Log");
    }

    const barisBaru = [
      waktuServer,
      petugas || "-",
      kode_titik || "-",
      status || "Aman",
      catatan || "-",
      lat || "-",
      lng || "-"
    ];

    XLSX.utils.sheet_add_aoa(worksheet, [barisBaru], { origin: -1 });
    XLSX.writeFile(workbook, EXCEL_PATH);

    res.json({ ok: true, waktu: waktuServer });
  } catch (err) {
    console.error("Error tulis Excel:", err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Server patroli jalan di http://localhost:${PORT}`);
});