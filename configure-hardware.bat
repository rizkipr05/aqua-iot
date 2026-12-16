@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js tidak ditemukan. Install Node.js ^>= 18 terlebih dahulu.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Menginstall dependensi npm terlebih dahulu...
  call npm install
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

node hardware\configure.js --reconfigure
echo.
echo Konfigurasi selesai. Jalankan start-aqua-guardian.bat untuk memulai server.
pause
