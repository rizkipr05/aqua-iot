/**
 * Aqua Guardian - ESP32 Main Controller Node
 * Sensors  : DS18B20 (Water Temp), Analog Turbidity (NTU), BH1750 (Lux), Float Switch
 * Actuator : Servo Motor Automatic Fish Feeder
 * HMI      : TJC Serial Touch Screen (UART2)
 *
 * Required Arduino Libraries:
 *  - OneWire
 *  - DallasTemperature
 *  - BH1750 (claws/BH1750)
 *  - ESP32Servo
 *  - ArduinoJson (v7 or v6)
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <BH1750.h>
#include <ESP32Servo.h>
#include <ArduinoJson.h>

#if __has_include("firmware_config.h")
  #include "firmware_config.h"
#else
  #include "firmware_config.example.h"
#endif

OneWire oneWire(PIN_DS18B20);
DallasTemperature ds18b20(&oneWire);
BH1750 lightMeter;
Servo feederServo;
HardwareSerial TjcSerial(2);

unsigned long lastTelemetryMs = 0;
unsigned long lastFeederPollMs = 0;
long lastHandledFeederEventId = -1;
bool bh1750Ready = false;

String buildApiUrl(const String& path) {
  return String("http://") + SERVER_HOST + ":" + String(SERVER_PORT) + path;
}

void sendTjcCommand(const String& cmd) {
  if (!TJC_HMI_SYNC_ENABLED) return;
  TjcSerial.print(cmd);
  TjcSerial.write(0xFF);
  TjcSerial.write(0xFF);
  TjcSerial.write(0xFF);
}

void syncTjcDisplay(float tempC, float turbidityNtu, float lux, int waterLevel) {
  if (!TJC_HMI_SYNC_ENABLED) return;
  sendTjcCommand("tTemp.txt=\"" + String(tempC, 1) + " C\"");
  sendTjcCommand("tTurb.txt=\"" + String(turbidityNtu, 1) + " NTU\"");
  sendTjcCommand("tLux.txt=\"" + String(lux, 0) + " lux\"");
  sendTjcCommand(String("tLevel.txt=\"") + (waterLevel == 1 ? "NORMAL" : "LOW") + "\"");
}

float readTurbidityNtu() {
  long adcSum = 0;
  const int samples = 10;
  for (int i = 0; i < samples; i++) {
    adcSum += analogRead(PIN_TURBIDITY_ADC);
    delay(5);
  }
  float avgAdc = adcSum / (float)samples;
  float voltage = avgAdc * (3.3f / 4095.0f);
  // Typical analog turbidity calibration curve (adjust for your voltage divider & probe)
  float ntu = -1120.4f * voltage * voltage + 5742.3f * voltage - 4352.9f;
  if (voltage >= 2.5f) ntu = 0.0f;
  if (ntu < 0.0f) ntu = 0.0f;
  if (ntu > 45.0f) ntu = 45.0f;
  return ntu;
}

void actuateServoFeeder(int angle, int portionGrams) {
  int safeAngle = constrain(angle, 15, 180);
  int cycles = max(1, (portionGrams + 4) / 5);
  Serial.printf("[Feeder] Dispensing %dg (%d cycle(s) @ %d deg)\n", portionGrams, cycles, safeAngle);
  for (int i = 0; i < cycles; i++) {
    feederServo.write(safeAngle);
    delay(450);
    feederServo.write(0);
    delay(350);
  }
  sendTjcCommand("tFeeder.txt=\"FED " + String(portionGrams) + "g\"");
}

void postTelemetry(float tempC, float turbidityNtu, float lux, int waterLevel) {
  if (WiFi.status() != WL_CONNECTED) return;

  HTTPClient http;
  http.begin(buildApiUrl("/api/telemetry"));
  http.addHeader("Content-Type", "application/json");
  http.setTimeout(5000);

  JsonDocument doc;
  doc["pondId"] = TARGET_POND_ID;
  doc["temperature"] = roundf(tempC * 10.0f) / 10.0f;
  doc["turbidity"] = roundf(turbidityNtu * 10.0f) / 10.0f;
  doc["light"] = roundf(lux);
  doc["waterLevel"] = waterLevel;
  doc["source"] = "sensor";

  String body;
  serializeJson(doc, body);
  int code = http.POST(body);
  if (code > 0) {
    Serial.printf("[Telemetry] POST %d -> %s\n", code, body.c_str());
  } else {
    Serial.printf("[Telemetry] POST error: %s\n", http.errorToString(code).c_str());
  }
  http.end();
}

void pollRemoteFeeder() {
  if (!AUTO_FEEDER_ENABLED || WiFi.status() != WL_CONNECTED) return;

  HTTPClient http;
  http.begin(buildApiUrl(String("/api/ponds/") + TARGET_POND_ID + "/feeder"));
  http.setTimeout(4000);

  int code = http.GET();
  if (code == 200) {
    String payload = http.getString();
    JsonDocument doc;
    if (deserializeJson(doc, payload) == DeserializationError::Ok) {
      JsonArray events = doc["events"].as<JsonArray>();
      if (!events.isNull() && events.size() > 0) {
        JsonObject latest = events[0];
        long eventId = latest["id"] | -1;
        const char* source = latest["triggerSource"] | "";
        if (lastHandledFeederEventId == -1) {
          // Baseline on first boot so historical events do not trigger servo
          lastHandledFeederEventId = eventId;
        } else if (eventId > lastHandledFeederEventId) {
          lastHandledFeederEventId = eventId;
          if (String(source) != "esp32") {
            int angle = latest["servoAngle"] | DEFAULT_SERVO_ANGLE;
            int grams = latest["portionGrams"] | DEFAULT_PORTION_GRAMS;
            actuateServoFeeder(angle, grams);
          }
        }
      }
    }
  }
  http.end();
}

void ensureWifiConnected() {
  if (WiFi.status() == WL_CONNECTED) return;
  Serial.printf("Connecting to Wi-Fi SSID: %s", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 15000) {
    delay(500);
    Serial.print(".");
  }
  Serial.println();
  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("Wi-Fi connected! ESP32 IP: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("Wi-Fi connection timeout, will retry.");
  }
}

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("\n=== Aqua Guardian ESP32 Node Booting ===");

  pinMode(PIN_FLOAT_SWITCH, INPUT_PULLUP);
  analogReadResolution(12);

  ds18b20.begin();
  Wire.begin(PIN_BH1750_SDA, PIN_BH1750_SCL);
  bh1750Ready = lightMeter.begin(BH1750::CONTINUOUS_HIGH_RES_MODE);
  if (!bh1750Ready) {
    Serial.println("[Warning] BH1750 not detected on I2C; check wiring.");
  }

  feederServo.attach(PIN_SERVO_FEEDER);
  feederServo.write(0);

  if (TJC_HMI_SYNC_ENABLED) {
    TjcSerial.begin(9600, SERIAL_8N1, PIN_TJC_RX, PIN_TJC_TX);
  }

  ensureWifiConnected();
}

void loop() {
  ensureWifiConnected();
  unsigned long now = millis();

  if (now - lastTelemetryMs >= TELEMETRY_INTERVAL_MS) {
    lastTelemetryMs = now;

    ds18b20.requestTemperatures();
    float tempC = ds18b20.getTempCByIndex(0);
    if (tempC == DEVICE_DISCONNECTED_C || tempC < -10.0f) {
      tempC = 26.0f; // Fallback if sensor temporarily disconnected
    }

    float turbidityNtu = readTurbidityNtu();
    float lux = bh1750Ready ? lightMeter.readLightLevel() : 420.0f;
    if (lux < 0.0f) lux = 0.0f;

    // INPUT_PULLUP: LOW (closed to GND) = Normal level (1), HIGH = Low water (0)
    int waterLevel = (digitalRead(PIN_FLOAT_SWITCH) == LOW) ? 1 : 0;

    syncTjcDisplay(tempC, turbidityNtu, lux, waterLevel);
    postTelemetry(tempC, turbidityNtu, lux, waterLevel);
  }

  if (now - lastFeederPollMs >= 4000) {
    lastFeederPollMs = now;
    pollRemoteFeeder();
  }

  delay(50);
}
