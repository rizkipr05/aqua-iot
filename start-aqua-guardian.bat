@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"

echo ============================================================
echo   AQUA GUARDIAN - ONE-CLICK INSTALL, HARDWARE SETUP ^& RUN
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js tidak ditemukan di PATH.
  echo Silakan install Node.js LTS ^(v18 atau lebih baru^) dari:
  echo   https://nodejs.org/
  echo Lalu jalankan ulang file batch ini.
  pause
  exit /b 1
)

node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 18 ? 0 : 1)"
if errorlevel 1 (
  echo [ERROR] Versi Node.js terlalu lama. Dibutuhkan Node.js ^>= 18.
  node -v
  pause
  exit /b 1
)

echo [1/4] Memeriksa dan menginstall dependensi npm...
call npm install
if errorlevel 1 (
  echo [ERROR] Gagal menjalankan npm install.
  pause
  exit /b 1
)

echo.
echo [2/4] Konfigurasi Hardware ^(ESP32 / ESP32-S3^) ^& Database SQLite...
if "%~1"=="--reconfigure" (
  node hardware\configure.js --reconfigure
) else (
  node hardware\configure.js --check
)
if errorlevel 1 (
  echo [ERROR] Konfigurasi hardware gagal.
  pause
  exit /b 1
)

set "APP_PORT=3000"
for /f "usebackq delims=" %%P in (`node -e "try{const c=require('./hardware/hardware.config.json');console.log(c.server?.port||3000)}catch{console.log(3000)}"`) do set "APP_PORT=%%P"

echo.
echo [3/4] Membuka Dashboard di browser ^(http://127.0.0.1:%APP_PORT%^)...
start "" /b cmd /c "timeout /t 2 /nobreak >nul && start http://127.0.0.1:%APP_PORT%"

echo [4/4] Menjalankan Aqua Guardian Server ^(LAN 0.0.0.0:%APP_PORT%^)...
echo Tekan Ctrl+C untuk menghentikan server.
echo Untuk ubah konfigurasi hardware kapan saja, jalankan: configure-hardware.bat
echo.
set "HOST=0.0.0.0"
set "PORT=%APP_PORT%"
node server.js --lan

if errorlevel 1 (
  echo.
  echo [ERROR] Server berhenti dengan error.
  pause
  exit /b 1
)
