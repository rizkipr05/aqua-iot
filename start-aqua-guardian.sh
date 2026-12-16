#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "============================================================"
echo "  AQUA GUARDIAN - ONE-CLICK INSTALL, HARDWARE SETUP & RUN"
echo "============================================================"
echo

if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js tidak ditemukan di PATH."
  echo "Install Node.js LTS (>= 18) terlebih dahulu: https://nodejs.org/"
  exit 1
fi

if ! node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 18 ? 0 : 1)"; then
  echo "[ERROR] Versi Node.js terlalu lama ($(node -v)). Dibutuhkan Node.js >= 18."
  exit 1
fi

echo "[1/4] Memeriksa dan menginstall dependensi npm..."
npm install

echo
echo "[2/4] Konfigurasi Hardware (ESP32 / ESP32-S3) & Database SQLite..."
if [[ "${1:-}" == "--reconfigure" ]]; then
  node hardware/configure.js --reconfigure
else
  node hardware/configure.js --check
fi

APP_PORT="$(node -e "try{const c=require('./hardware/hardware.config.json');console.log(c.server?.port||3000)}catch{console.log(3000)}")"

echo
echo "[3/4] Menyiapkan Dashboard (http://127.0.0.1:${APP_PORT})..."
if command -v xdg-open >/dev/null 2>&1 && [[ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]]; then
  (sleep 2 && xdg-open "http://127.0.0.1:${APP_PORT}" >/dev/null 2>&1 || true) &
elif command -v open >/dev/null 2>&1; then
  (sleep 2 && open "http://127.0.0.1:${APP_PORT}" >/dev/null 2>&1 || true) &
fi

echo "[4/4] Menjalankan Aqua Guardian Server (LAN 0.0.0.0:${APP_PORT})..."
echo "Tekan Ctrl+C untuk menghentikan server."
echo "Untuk konfigurasi ulang hardware: ./start-aqua-guardian.sh --reconfigure"
echo
exec env HOST=0.0.0.0 PORT="$APP_PORT" node server.js --lan
