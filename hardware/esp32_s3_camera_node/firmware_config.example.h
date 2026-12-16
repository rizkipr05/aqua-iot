// Template configuration for ESP32-S3 OV2640 Camera Node.
// Run start-aqua-guardian.bat / start-aqua-guardian.sh or `npm run configure`
// to auto-generate firmware_config.h with your Wi-Fi & PC LAN IP.
#pragma once

#define WIFI_SSID "YOUR_WIFI_SSID"
#define WIFI_PASSWORD "YOUR_WIFI_PASSWORD"

#define SERVER_HOST "192.168.1.100"
#define SERVER_PORT 3000
#define TARGET_POND_ID "pond-1"

#define HTTP_IMAGE_UPLOAD_ENABLED true
#define CAMERA_UPLOAD_INTERVAL_MS 15000
#define CAMERA_STREAM_PORT 81
