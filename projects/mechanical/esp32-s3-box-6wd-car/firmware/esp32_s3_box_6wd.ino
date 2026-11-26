// ============================================================================
// ESP32-S3-BOX 6WD FPV Rover — Wi-Fi drive page + camera view + headlights
// Flash via Arduino IDE / PlatformIO (Board: ESP32S3 Dev Module)
// Library: "Adafruit NeoPixel" (Library Manager)
// Camera: flash rover_cam/rover_cam.ino to the XIAO ESP32S3 Sense.
// ============================================================================

#include <WiFi.h>
#include <WebServer.h>
#include <Adafruit_NeoPixel.h>

// TB6612FNG Motor Driver Pins (connect to ESP32-S3-BOX bottom header GPIOs)
// Left 3x N20 motors wired in parallel -> Channel A
// Right 3x N20 motors wired in parallel -> Channel B
const int PWMA = 10;
const int AIN1 = 11;
const int AIN2 = 12;
const int PWMB = 13;
const int BIN1 = 14;
const int BIN2 = 21;
const int STBY = 47; // BOX-3 dock has no GPIO 47: tie STBY to 3V3 (driving 47 is then harmless)
const int LAMP_PIN = 9; // Dock J5 GPIO 9 -> 330 R -> left lamp DIN, left DOUT -> right DIN

const char* AP_SSID = "S3-BOX-6WD-ROVER";
const char* AP_PASS = "12345678";

// Tuning knobs
const int RAMP_STEP = 15;               // PWM counts per 10 ms: 0 -> 255 in ~170 ms, softens the
                                        // start-up surge of 6x N20 on the power bank
const unsigned long FAILSAFE_MS = 500;  // stop if drive commands stop arriving (Wi-Fi drop, phone locked)

// Lamp colours (R, G, B). WS2812B white is bluish; a touch less blue reads as a warm headlamp.
const uint8_t BEAM[3]  = {255, 236, 200};  // headlight on
const uint8_t DRL[3]   = {0, 34, 70};      // headlight off: soft ice-blue "running light" glow
const uint8_t AMBER[3] = {255, 110, 0};    // turn indicator
const float FADE = 0.12;                   // per 20 ms frame: on/off eases in over ~0.4 s

WebServer server(80);
Adafruit_NeoPixel lamps(2, LAMP_PIN, NEO_GRB + NEO_KHZ800);   // [0] = left, [1] = right
bool headOn = false;

const char HTML_UI[] PROGMEM = R"rawliteral(
<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">
<title>S3-BOX 6WD</title><style>
body{background:#0b0f17;color:#e5e7eb;font-family:sans-serif;text-align:center;margin:0;padding:12px;user-select:none;-webkit-user-select:none}
#cam{width:100%;max-width:640px;aspect-ratio:4/3;background:#000;border-radius:12px;object-fit:contain}
.pad{display:grid;grid-template-columns:repeat(3,88px);gap:12px;justify-content:center;margin-top:16px}
button{height:80px;border-radius:14px;border:1px solid #334155;background:#1e293b;color:#fff;font-size:18px;font-weight:700;touch-action:none}
button:active{background:#0ea5e9;color:#000}
#lt{font-size:28px}#lt.on{background:#fde68a;box-shadow:0 0 18px #fde68a}
</style></head><body>
<img id="cam" alt="camera offline - tap to retry" onclick="cam()" onerror="setTimeout(cam,2000)">
<div class="pad">
  <button id="lt" title="Headlights">&#128161;</button><button data-l="255" data-r="255">FWD</button><div></div>
  <button data-l="-255" data-r="255">LEFT</button>
  <button data-l="0" data-r="0">STOP</button>
  <button data-l="255" data-r="-255">RIGHT</button>
  <div></div><button data-l="-255" data-r="-255">REV</button><div></div>
</div>
<script>
function cam(){document.getElementById('cam').src='http://192.168.4.200/stream?'+Date.now();}
cam();
let t;
const send=(l,r)=>fetch('/drive?l='+l+'&r='+r).catch(()=>{});
// Repeat while held: the rover stops by itself if these stop arriving.
function go(l,r){clearInterval(t);send(l,r);if(l||r)t=setInterval(()=>send(l,r),150);}
document.querySelectorAll('button[data-l]').forEach(b=>{
  b.onpointerdown=()=>go(+b.dataset.l,+b.dataset.r);
  b.onpointerup=b.onpointerleave=b.onpointercancel=()=>go(0,0);
});
const lt=document.getElementById('lt');
const light=q=>fetch('/light'+q).then(r=>r.text()).then(s=>lt.classList.toggle('on',s=='1')).catch(()=>{});
lt.onclick=()=>light('?on='+(lt.classList.contains('on')?0:1));
light('');
</script>
</body></html>
)rawliteral";

int tgtL = 0, tgtR = 0, curL = 0, curR = 0;
unsigned long lastCmd = 0, lastRamp = 0;

void setMotor(int pwmPin, int in1, int in2, int speed) {
  int mag = constrain(abs(speed), 0, 255);
  if (speed > 0) {
    digitalWrite(in1, HIGH); digitalWrite(in2, LOW);
  } else if (speed < 0) {
    digitalWrite(in1, LOW); digitalWrite(in2, HIGH);
  } else {
    digitalWrite(in1, LOW); digitalWrite(in2, LOW);
  }
  ledcWrite(pwmPin, mag);
}

int stepToward(int cur, int tgt) {
  return cur + constrain(tgt - cur, -RAMP_STEP, RAMP_STEP);
}

void handleDrive() {
  tgtL = constrain(server.arg("l").toInt(), -255, 255);
  tgtR = constrain(server.arg("r").toInt(), -255, 255);
  lastCmd = millis();
  server.send(200, "text/plain", "OK");
}

// ---- Headlights ------------------------------------------------------------
float level[2][3];   // current colour of each lamp, eased toward its target

void setLamp(int i, const uint8_t* target, float k) {
  for (int c = 0; c < 3; c++) level[i][c] += (target[c] - level[i][c]) * k;
  lamps.setPixelColor(i, level[i][0], level[i][1], level[i][2]);
}

void updateLights() {
  static const uint8_t OFF[3] = {0, 0, 0};
  int turn = tgtR - tgtL;                       // > 0 = turning left (right side driving harder)
  bool blinkOn = (millis() / 330) % 2;          // ~1.5 Hz indicator
  for (int i = 0; i < 2; i++) {
    bool indicating = (i == 0) ? turn > 100 : turn < -100;
    if (indicating) setLamp(i, blinkOn ? AMBER : OFF, 1.0);   // crisp blink, no fade
    else setLamp(i, headOn ? BEAM : DRL, FADE);
  }
  lamps.show();
}

void bootAnimation() {
  // Ice-blue wake-up glow, one white flash, then settle into the running light.
  for (int k = 0; k <= 40; k++) {
    for (int i = 0; i < 2; i++) setLamp(i, DRL, 0.15);
    lamps.show(); delay(15);
  }
  for (int i = 0; i < 2; i++) { setLamp(i, BEAM, 1.0); }
  lamps.show(); delay(120);
  for (int k = 0; k <= 30; k++) {
    for (int i = 0; i < 2; i++) setLamp(i, DRL, 0.15);
    lamps.show(); delay(15);
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(AIN1, OUTPUT); pinMode(AIN2, OUTPUT);
  pinMode(BIN1, OUTPUT); pinMode(BIN2, OUTPUT);
  pinMode(STBY, OUTPUT); digitalWrite(STBY, HIGH);

  ledcAttach(PWMA, 20000, 8);
  ledcAttach(PWMB, 20000, 8);

  lamps.begin();
  bootAnimation();

  WiFi.softAP(AP_SSID, AP_PASS);
  server.on("/", []() { server.send_P(200, "text/html", HTML_UI); });
  server.on("/drive", handleDrive);
  server.on("/light", []() {
    if (server.hasArg("on")) headOn = server.arg("on") == "1";
    server.send(200, "text/plain", headOn ? "1" : "0");
  });
  server.begin();
}

void loop() {
  server.handleClient();
  if (millis() - lastCmd > FAILSAFE_MS) tgtL = tgtR = 0;
  if (millis() - lastRamp >= 10) {
    lastRamp = millis();
    curL = stepToward(curL, tgtL);
    curR = stepToward(curR, tgtR);
    setMotor(PWMA, AIN1, AIN2, curL);
    setMotor(PWMB, BIN1, BIN2, curR);
  }
  static unsigned long lastLight = 0;
  if (millis() - lastLight >= 20) {
    lastLight = millis();
    updateLights();
  }
}
