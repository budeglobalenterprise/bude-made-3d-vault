// ============================================================================
// ESP32-S3-BOX 6WD FPV Rover — XIAO ESP32S3 Sense MJPEG camera
// Joins the S3-BOX's Wi-Fi and streams at http://192.168.4.200/stream
// Arduino IDE board: "XIAO_ESP32S3", Tools -> PSRAM: "OPI PSRAM" (frame buffers live there)
// Works with the Sense's OV2640 / OV3660 / OV5640 modules (sensor is auto-detected).
// ============================================================================

#include <WiFi.h>
#include <WebServer.h>
#include "esp_camera.h"

const char* AP_SSID = "S3-BOX-6WD-ROVER";
const char* AP_PASS = "12345678";
const IPAddress CAM_IP(192, 168, 4, 200);   // static, outside the AP's DHCP range

// Mount knobs: flip these if the picture is upside down / mirrored in the pocket.
const bool VFLIP   = false;
const bool HMIRROR = false;

WebServer server(80);
unsigned long lastTry = 0;

void handleStream() {
  // ponytail: one viewer at a time (the loop holds the server); move to esp_http_server for more.
  WiFiClient c = server.client();
  c.print("HTTP/1.1 200 OK\r\nContent-Type: multipart/x-mixed-replace; boundary=frame\r\n\r\n");
  while (c.connected()) {
    camera_fb_t* fb = esp_camera_fb_get();
    if (!fb) continue;
    c.printf("--frame\r\nContent-Type: image/jpeg\r\nContent-Length: %u\r\n\r\n", fb->len);
    c.write(fb->buf, fb->len);
    c.print("\r\n");
    esp_camera_fb_return(fb);
  }
}

void setup() {
  Serial.begin(115200);

  // XIAO ESP32S3 Sense DVP pins (Seeed wiki, "Camera" pin table)
  camera_config_t cfg = {};
  cfg.pin_pwdn = -1;  cfg.pin_reset = -1;  cfg.pin_xclk = 10;
  cfg.pin_sccb_sda = 40;  cfg.pin_sccb_scl = 39;
  cfg.pin_d7 = 48;  cfg.pin_d6 = 11;  cfg.pin_d5 = 12;  cfg.pin_d4 = 14;
  cfg.pin_d3 = 16;  cfg.pin_d2 = 18;  cfg.pin_d1 = 17;  cfg.pin_d0 = 15;
  cfg.pin_vsync = 38;  cfg.pin_href = 47;  cfg.pin_pclk = 13;
  cfg.xclk_freq_hz = 20000000;
  cfg.ledc_timer = LEDC_TIMER_0;
  cfg.ledc_channel = LEDC_CHANNEL_0;
  cfg.pixel_format = PIXFORMAT_JPEG;
  cfg.frame_size = FRAMESIZE_VGA;        // laggy? drop to FRAMESIZE_QVGA
  cfg.jpeg_quality = 12;                 // 10 = sharper/bigger ... 20 = softer/faster
  cfg.fb_count = 2;
  cfg.fb_location = CAMERA_FB_IN_PSRAM;
  cfg.grab_mode = CAMERA_GRAB_LATEST;    // always send the newest frame = least lag
  if (esp_camera_init(&cfg) != ESP_OK) {
    Serial.println("Camera init failed - check the Sense board is seated and PSRAM is enabled");
    return;
  }
  sensor_t* s = esp_camera_sensor_get();
  s->set_vflip(s, VFLIP);
  s->set_hmirror(s, HMIRROR);

  WiFi.mode(WIFI_STA);
  WiFi.config(CAM_IP, IPAddress(192, 168, 4, 1), IPAddress(255, 255, 255, 0));
  WiFi.setSleep(false);                  // modem sleep causes big latency spikes in the stream
  WiFi.begin(AP_SSID, AP_PASS);

  server.on("/stream", handleStream);
  server.begin();
}

void loop() {
  // Both boards power up together; keep retrying until the S3-BOX's AP is up.
  if (WiFi.status() != WL_CONNECTED && millis() - lastTry > 5000) {
    lastTry = millis();
    WiFi.reconnect();
  }
  server.handleClient();
}
