// Template configuration for ESP32 Aquarium Node.
// Run start-aqua-guardian.bat / start-aqua-guardian.sh or `npm run configure`
// to auto-generate firmware_config.h with your Wi-Fi & PC LAN IP.
#pragma once

#define WIFI_SSID "YOUR_WIFI_SSID"
#define WIFI_PASSWORD "YOUR_WIFI_PASSWORD"

#define SERVER_HOST "192.168.1.100"
#define SERVER_PORT 3000
#define TARGET_POND_ID "pond-1"
#define TELEMETRY_INTERVAL_MS 3500

#define MQTT_ENABLED true
#define MQTT_BROKER_HOST "192.168.1.100"
#define MQTT_BROKER_PORT 1883

#define PIN_DS18B20 4
#define PIN_TURBIDITY_ADC 34
#define PIN_BH1750_SDA 21
#define PIN_BH1750_SCL 22
#define PIN_FLOAT_SWITCH 27
#define PIN_SERVO_FEEDER 13
#define PIN_TJC_RX 16
#define PIN_TJC_TX 17

#define AUTO_FEEDER_ENABLED true
#define TJC_HMI_SYNC_ENABLED true
#define DEFAULT_SERVO_ANGLE 90
#define DEFAULT_PORTION_GRAMS 5
