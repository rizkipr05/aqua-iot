# Aqua Guardian - ESP32 & ESP32-S3 Aquarium IoT Platform (Frontend + Node.js SQLite Backend)

**Aqua Guardian** adalah aplikasi web monitoring akuarium berbasis IoT (Internet of Things) yang terintegrasi penuh antara **Frontend (HTML/CSS/Vanilla JS)** dan **Backend REST API (Node.js + Express + sqlite3)**.

Database SQLite (`data/aqua_guardian.db`) otomatis diinisialisasi dan di-seed saat server dijalankan, menyimpan data unit akuarium, parameter baku mutu, log telemetri sensor real-time/simulasi, hasil kalibrasi/sampling manual, insiden/peringatan otomatis, event Servo Fish Feeder, snapshot kamera OV2640, panduan SOP, serta pengaturan node ESP32 secara persisten.

---

## 🔧 Arsitektur Perangkat Keras (16 Komponen)

1. **Main Controller:**
   - `1. ESP32` — Controller utama pembacaan sensor, aktuator servo feeder, TJC HMI, & komunikasi MQTT
   - `2. ESP32-S3` — Controller khusus kamera OV2640 & HTTP Image Upload
2. **Sensors (Environmental Monitoring):**
   - `3. DS18B20 – Water Temperature Sensor` (°C)
   - `4. Turbidity Sensor (Analog/Industrial-grade)` (NTU)
   - `5. BH1750 – Ambient Light Sensor` (lux)
   - `6. Float Switch – Water Level Sensor` (`1` = Normal, `0` = Low Level)
3. **Actuator:**
   - `7. Servo Motor – Automatic Fish Feeder`
4. **Human–Machine Interface (HMI):**
   - `8. TJC Serial Touch Screen (Tao Jing Chi)`
5. **Camera & Imaging Module:**
   - `9. OV2640 Camera Module`
6. **Communication & Networking Components:**
   - `10. Wi-Fi Module (built into ESP32)`
   - `11. MQTT Communication Interface`
   - `12. HTTP Image Upload Interface`
7. **Other Supporting Components:**
   - `13. Power Supply Module`
   - `14. Connecting Wires / Jumper Wires`
   - `15. PCB / Circuit Board`
   - `16. Aquarium Device Enclosure (Casing)`

---

## 🌟 Fitur Utama

1. **Light Water Telemetry Studio UI (`index.html`):**
   - Diagram telemetri radial interaktif dengan Water Quality Index (WQI) 0–100.
   - Pemilih unit akuarium: *Main Display Aquarium*, *Planted Aquascape Tank*, dan *Quarantine & Fry Tank*.
   - Status koneksi **ESP32 Wi-Fi / MQTT** dengan cadence sinkronisasi yang dapat diatur (`1.5s`, `3.5s`, `8.0s`).
2. **4 Parameter Sensor Akuarium:**
   - **Water Temp (`DS18B20`)** (°C)
   - **Turbidity (`Analog/Industrial`)** (NTU)
   - **Ambient Light (`BH1750`)** (lux)
   - **Water Level (`Float Switch`)** (`1` Normal / `0` Low)
3. **Kontrol Akuarium & Kamera (`System & Operations`):**
   - Kontrol **Servo Motor – Automatic Fish Feeder** (atur gram porsi & picu feeding manual).
   - Pratinjau & uji **OV2640 Camera Module** via **HTTP Image Upload Interface** (`ESP32-S3`).
   - Pengaturan **MQTT Communication Interface**, **TJC Serial Touch Screen (Tao Jing Chi)** sync, dan **Float Switch Low-Level Alarm**.
4. **Visualisasi Grafik Multi-Rentang:**
   - Pustaka **Chart.js** via CDN dengan **Fallback SVG mandiri**.
   - Rentang waktu **1H**, **24H**, **7D**, dan **30D** beserta statistik **Min**, **Max**, **Mean**, dan **Current**.
5. **Halaman Terpisah & Modular:**
   - `index.html`, `detail.html`, `alerts.html`, dan `guide.html`.

---

## 📂 Struktur Berkas Proyek

```text
aqua iot/
├── index.html                   # Dashboard utama (SPA terintegrasi)
├── detail.html                  # Halaman detail parameter & analitik sensor
├── alerts.html                  # Halaman log notifikasi & riwayat peringatan
├── guide.html                   # Halaman panduan baku mutu SOP perikanan
│
├── css/
│   ├── variables.css            # Variabel warna aquatic, token desain, typography
│   ├── base.css                 # Reset, layout container, buttons, badges, toast
│   ├── navbar.css               # Topbar header & WeChat MP bottom tab bar
│   ├── dashboard.css            # Kartu sensor, WQI circular gauge, banner kolam
│   ├── charts.css               # Styling grafik Chart.js, chips selector, statistik
│   ├── detail.css               # Tampilan detail hero, SOP callout, tabel log
│   ├── alerts.css               # Kartu notifikasi peringatan & filter status
│   └── guide.css                # Panduan baku mutu lingkungan budidaya & checklist
│
├── js/
│   ├── icons.js                 # Pustaka vector SVG icons (Lucide / Feather style)
│   ├── utils.js                 # Kalkulator WQI, format angka/waktu, & ekspor CSV
│   ├── mockData.js              # Fallback data lokal jika backend sedang offline
│   ├── api.js                   # Klien REST API untuk terhubung ke backend SQLite
│   ├── charts.js                # Wrapper grafik responsif & fallback SVG
│   ├── dashboard.js             # View controller kartu sensor & KPI dashboard
│   ├── detail.js                # View controller hero detail & tabel telemetri
│   ├── alerts.js                # View controller daftar notifikasi & toggle resolve
│   ├── guide.js                 # View controller SOP & artikel panduan
│   └── app.js                   # Master coordinator, router & sinkronisasi SQLite
│
├── backend/
│   ├── database.js              # Skema SQLite (sqlite3), koneksi WAL, query & alarm
│   ├── seed.js                  # Seeder idempoten kolam, parameter, historis, alert, & SOP
│   ├── server.js                # Server Express & REST API (/api/* + static frontend)
│   └── test_api.js              # Automated unit & integration tests (node --test)
│
├── data/
│   └── aqua_guardian.db         # Database SQLite persisten (otomatis dibuat saat start)
│
├── package.json                 # Konfigurasi Node.js & dependensi (express, cors, sqlite3)
├── server.js                    # Entrypoint menjalankan frontend + backend SQLite
├── wechat-miniprogram/          # Kode WeChat Mini Program (project.config.json, app.json, dll)
├── WECHAT_CONVERSION_GUIDE.md   # Buku panduan lengkap konversi ke WeChat
└── README.md                    # Dokumentasi proyek
```

---

## 🗄️ REST API & Integrasi SQLite

Backend berjalan menggunakan **Node.js (Express)** dan **`sqlite3`** (N-API) dengan mode WAL & foreign keys aktif:

- `GET /api/health` — Status database SQLite & jumlah baris per tabel.
- `GET /api/bootstrap` — Memuat data awal lengkap (`ponds`, `parameters`, `alerts`, `guidelines`, `settings`, `feederEvents`, `cameraSnapshots`, `hardwareComponents`).
- `GET /api/hardware` — Daftar 16 komponen arsitektur perangkat keras ESP32 & ESP32-S3.
- `GET /api/ponds` & `GET /api/ponds/:pondId` — Data unit akuarium beserta pembacaan terbaru & delta 1 jam.
- `GET /api/ponds/:pondId/history?range=1h|24h|7d|30d` — Seri historis teragregasi langsung dari SQLite.
- `GET /api/ponds/:pondId/readings?limit=50` — Log pembacaan sensor mentah terbaru.
- `GET /api/ponds/:pondId/export.csv?range=24h` — Ekspor CSV langsung dari data SQLite.
- `POST /api/telemetry` — Endpoint ingest telemetri sensor perangkat keras IoT (+ evaluasi alarm otomatis).
- `POST /api/ponds/:pondId/telemetry/tick` — Simulasi pembaruan sensor yang disimpan ke SQLite.
- `POST /api/ponds/:pondId/sampling` — Simpan hasil kalibrasi/sampling manual (`manual_samplings` + `telemetry_readings`).
- `GET /api/ponds/:pondId/feeder` & `POST /api/ponds/:pondId/feed` — Log & pemicu Servo Motor Automatic Fish Feeder.
- `GET /api/ponds/:pondId/camera/latest` & `POST /api/ponds/:pondId/camera/upload` — Snapshot OV2640 Camera Module via HTTP Image Upload Interface (ESP32-S3).
- `GET /api/alerts`, `POST /api/alerts`, `PATCH /api/alerts/:alertId` — Manajemen & resolusi log insiden di SQLite.
- `GET /api/settings`, `PATCH /api/settings` — Simpan konfigurasi node ESP32, MQTT, TJC HMI, feeder, kamera, & interval simulasi di SQLite.

---

## 🚀 Cara Menjalankan

1. Pastikan **Node.js (>= 18)** dan **npm** tersedia (`node -v`).
2. Install dependensi backend dari direktori root proyek:
   ```bash
   npm install
   ```
3. Jalankan server terintegrasi:
   ```bash
   npm start
   ```
   (Opsional: atur `HOST=0.0.0.0 PORT=8080 npm start` untuk custom host/port).
4. Buka browser dan akses `http://127.0.0.1:3000` (juga mendukung `detail.html`, `alerts.html`, dan `guide.html`).
5. Untuk menjalankan automated tests:
   ```bash
   npm test
   ```

---

## ⚡ One-Click Install, Konfigurasi Hardware & Jalankan (Windows / Linux)

Untuk langsung install dependensi, mengatur konfigurasi hardware (**ESP32 & ESP32-S3**), menyinkronkan SQLite, dan menjalankan server di LAN:

- **Windows:** klik dua kali `start-aqua-guardian.bat` (atau jalankan `configure-hardware.bat` untuk konfigurasi ulang hardware).
- **Linux / macOS:** jalankan `./start-aqua-guardian.sh` (gunakan `./start-aqua-guardian.sh --reconfigure` untuk konfigurasi ulang).
- **Via npm:** `npm run configure` lalu `npm run start:hardware`.

Skrip akan otomatis mendeteksi IP LAN PC, menghasilkan file header `firmware_config.h` untuk:
- `hardware/esp32_aquarium_node/esp32_aquarium_node.ino` (DS18B20, Turbidity, BH1750, Float Switch, Servo Feeder, TJC HMI)
- `hardware/esp32_s3_camera_node/esp32_s3_camera_node.ino` (OV2640 HTTP upload + MJPEG stream port 81)

Jika `arduino-cli` dan port serial USB terdeteksi, wizard juga dapat langsung melakukan compile & upload ke board ESP32/ESP32-S3.
