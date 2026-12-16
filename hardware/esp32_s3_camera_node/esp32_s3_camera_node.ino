/**
 * Aqua Guardian - ESP32-S3 OV2640 Camera Node
 * - Captures SVGA JPEG frames via OV2640 and uploads to POST /api/ponds/<pondId>/camera/upload
 * - Hosts MJPEG live stream on http://<ESP32-S3-IP>:81/stream for the dashboard Live Feed
 *
 * Board: ESP32S3 Dev Module (enable PSRAM: OPI PSRAM)
 * Default pins target ESP32-S3-EYE / Freenove ESP32-S3 WROOM CAM.
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <WebServer.h>
#include "esp_camera.h"
#include "mbedtls/base64.h"

#if __has_include("firmware_config.h")
  #include "firmware_config.h"
#else
  #include "firmware_config.example.h"
#endif

// ESP32-S3 WROOM / Freenove OV2640 Pinout
#define PWDN_GPIO_NUM  -1
#define RESET_GPIO_NUM -1
#define XCLK_GPIO_NUM  15
#define SIOD_GPIO_NUM  4
#define SIOC_GPIO_NUM  5
#define Y9_GPIO_NUM    16
#define Y8_GPIO_NUM    17
#define Y7_GPIO_NUM    18
#define Y6_GPIO_NUM    12
#define Y5_GPIO_NUM    10
#define Y4_GPIO_NUM    8
#define Y3_GPIO_NUM    9
#define Y2_GPIO_NUM    11
#define VSYNC_GPIO_NUM 6
#define HREF_GPIO_NUM  7
#define PCLK_GPIO_NUM  13

WebServer streamServer(CAMERA_STREAM_PORT);
unsigned long lastUploadMs = 0;

bool initCamera() {
  camera_config_t config;
  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer = LEDC_TIMER_0;
  config.pin_d0 = Y2_GPIO_NUM;
  config.pin_d1 = Y3_GPIO_NUM;
  config.pin_d2 = Y4_GPIO_NUM;
  config.pin_d3 = Y5_GPIO_NUM;
  config.pin_d4 = Y6_GPIO_NUM;
  config.pin_d5 = Y7_GPIO_NUM;
  config.pin_d6 = Y8_GPIO_NUM;
  config.pin_d7 = Y9_GPIO_NUM;
  config.pin_xclk = XCLK_GPIO_NUM;
  config.pin_pclk = PCLK_GPIO_NUM;
  config.pin_vsync = VSYNC_GPIO_NUM;
  config.pin_href = HREF_GPIO_NUM;
  config.pin_sccb_sda = SIOD_GPIO_NUM;
  config.pin_sccb_scl = SIOC_GPIO_NUM;
  config.pin_pwdn = PWDN_GPIO_NUM;
  config.pin_reset = RESET_GPIO_NUM;
  config.xclk_freq_hz = 20000000;
  config.pixel_format = PIXFORMAT_JPEG;
  config.grab_mode = CAMERA_GRAB_LATEST;

  if (psramFound()) {
    config.frame_size = FRAMESIZE_SVGA; // 800x600
    config.jpeg_quality = 14;
    config.fb_count = 2;
    config.fb_location = CAMERA_FB_IN_PSRAM;
  } else {
    config.frame_size = FRAMESIZE_VGA;
    config.jpeg_quality = 18;
    config.fb_count = 1;
    config.fb_location = CAMERA_FB_IN_DRAM;
  }

  esp_err_t err = esp_camera_init(&config);
  if (err != ESP_OK) {
    Serial.printf("OV2640 init failed with error 0x%x\n", err);
    return false;
  }
  return true;
}

void handleMjpegStream() {
  WiFiClient client = streamServer.client();
  String header = "HTTP/1.1 200 OK\r\n"
                  "Content-Type: multipart/x-mixed-replace; boundary=frame\r\n"
                  "Access-Control-Allow-Origin: *\r\n\r\n";
  client.print(header);

  while (client.connected()) {
    camera_fb_t* fb = esp_camera_fb_get();
    if (!fb) break;

    client.printf("--frame\r\nContent-Type: image/jpeg\r\nContent-Length: %u\r\n\r\n", fb->len);
    client.write(fb->buf, fb->len);
    client.print("\r\n");
    esp_camera_fb_return(fb);
    delay(60);
  }
}

void uploadSnapshot() {
  if (!HTTP_IMAGE_UPLOAD_ENABLED || WiFi.status() != WL_CONNECTED) return;

  camera_fb_t* fb = esp_camera_fb_get();
  if (!fb) {
    Serial.println("[Camera] Failed to capture frame");
    return;
  }

  size_t outLen = 0;
  size_t b64MaxLen = ((fb->len + 2) / 3) * 4 + 4;
  unsigned char* b64Buf = (unsigned char*)malloc(b64MaxLen);
  if (!b64Buf) {
    esp_camera_fb_return(fb);
    Serial.println("[Camera] Out of memory allocating base64 buffer");
    return;
  }

  int rc = mbedtls_base64_encode(b64Buf, b64MaxLen, &outLen, fb->buf, fb->len);
  size_t rawBytes = fb->len;
  esp_camera_fb_return(fb);

  if (rc != 0) {
    free(b64Buf);
    Serial.println("[Camera] Base64 encoding failed");
    return;
  }
  b64Buf[outLen] = '\0';

  String url = String("http://") + SERVER_HOST + ":" + String(SERVER_PORT) +
               "/api/ponds/" + String(TARGET_POND_ID) + "/camera/upload";

  String payload;
  payload.reserve(outLen + 180);
  payload += "{\"controller\":\"ESP32-S3\",\"cameraModule\":\"OV2640\",";
  payload += "\"resolution\":\"SVGA (800x600)\",\"sizeBytes\":";
  payload += String((unsigned long)rawBytes);
  payload += ",\"imageBase64\":\"";
  payload += (const char*)b64Buf;
  payload += "\"}";
  free(b64Buf);

  HTTPClient http;
  http.begin(url);
  http.addHeader("Content-Type", "application/json");
  http.setTimeout(8000);
  int code = http.POST(payload);
  Serial.printf("[Camera] Upload HTTP %d (%lu bytes)\n", code, (unsigned long)rawBytes);
  http.end();
}

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("\n=== Aqua Guardian ESP32-S3 OV2640 Node Booting ===");

  initCamera();

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.printf("Connecting to Wi-Fi %s", WIFI_SSID);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println();
  Serial.print("Stream ready: http://");
  Serial.print(WiFi.localIP());
  Serial.printf(":%d/stream\n", CAMERA_STREAM_PORT);

  streamServer.on("/stream", HTTP_GET, handleMjpegStream);
  streamServer.begin();
}

void loop() {
  streamServer.handleClient();
  unsigned long now = millis();
  if (now - lastUploadMs >= CAMERA_UPLOAD_INTERVAL_MS) {
    lastUploadMs = now;
    uploadSnapshot();
  }
}
