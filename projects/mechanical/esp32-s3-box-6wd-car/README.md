# 🚙 ESP32-S3-BOX Rocker-Bogie FPV Rover

> **A Mars-rover-style 6-wheel rover you print yourself.** Rockers, bogies and a differential bar keep all six wheels on the ground over bumps. Six N20 motors drive bought 43 mm wheels. An ESP32-S3-BOX-3 on its DOCK sits on the nose, a XIAO ESP32S3 Sense streams FPV video, and a Mi Power Bank slides in from the rear. Every printed part bolts together with M3 hardware.

## ✨ What's special

- **Rocker-bogie suspension.** Each side has a rocker (front wheel) and a bogie (mid + rear wheel). A seesaw differential bar on the deck links the two rockers: when one side climbs, the other side pushes down and the body takes the average angle.
- **Checked before you print.** [export.mjs](export.mjs) exports every STL and fails the build if two moving parts collide anywhere in their full travel (rockers ±20°, bogies ±25°), if a part doesn't fit a 220 mm bed, or if a fit rule in the SCAD breaks.
- **One source of truth.** The 3D viewer loads the same STLs and reads every size from [rover.json](rover.json), which the export writes from [rover_6wd.scad](rover_6wd.scad). It always shows what you'll print.
- **Inspired by** the [JPL Open Source Rover](https://open-source-rover.readthedocs.io/), Sawppy, and the [Papaya Pathfinder Mini](https://hackaday.io/project/204911-papaya-pathfinder-open-source-esp32-rover) (rocker-bogie on N20s). The geometry here is drawn from scratch for these parts.

## 🛒 Buy

| Qty | Part | Notes |
| :--- | :--- | :--- |
| 6 | **N20 metal-gear motor**, 6 V, 100–150 RPM | `12 × 10 mm` gearbox, `3 mm` D-shaft. Solder ~15 cm leads before fitting |
| 6 | **43 mm rubber wheel for N20** (`3 mm` D hub) | Measure the width; the design assumes `19 mm` |
| 1 | **ESP32-S3-BOX-3 + its DOCK** | Brain, Wi-Fi AP, drive page. The SENSOR dock isn't used: its radar takes GPIO 21 and it has no free pin header |
| 1 | **Seeed XIAO ESP32S3 Sense** | FPV camera |
| 1 | **TB6612FNG dual motor driver** | Left 3× N20 on channel A, right 3× N20 on channel B |
| 1 | **Mi Power Bank 3i 10000 mAh** | ≈ `148 × 74 × 15.3 mm`, 5 V for everything |
| 1 | **USB-A → USB-C cable**, short | Bank → DOCK |
| 1 | **Old USB-A cable, cut** (red = 5 V, black = GND) | Bank → motor bus, camera, lamps |
| 1 | **1000 µF 10 V** + **100 µF 10 V** electrolytic | Across TB6612 `VM`/`GND` and XIAO `5V`/`GND` |
| 2 | **WS2812B 10 mm round LED module** | Headlights |
| 1 | **330 Ω resistor** | In series with the lamp data line |
| — | Foam tape (1–2 mm), small zip ties | Bank pad, camera, wire runs |

### M3 hardware

| Qty | Part | Where |
| :--- | :--- | :--- |
| 12 | M3 × 8 | Motor caps, straight into the pod (no nut) |
| 4 | M3 × 10 | Deck to body, straight into the bosses |
| 6 | M3 × 16 socket head | Body pivots (2), bogie pivots (2), link-to-rocker (2) |
| 2 | M3 × 20 | Link-to-bar |
| 1 | M3 × 25 | Diff bar pivot |
| 9 | M3 nyloc nut | One on every bolt above |
| ~20 | M3 washer | Two at every moving joint (the design leaves a 1 mm gap) |

## 📏 Measure first

Set these at the top of [rover_6wd.scad](rover_6wd.scad), then run the export. Everything resizes around them.

| Knob | What | Default |
| :--- | :--- | :--- |
| `n20_w`, `n20_h` | N20 gearbox + 0.2 mm | `12.2`, `10.2` |
| `n20_len` | Back of the motor can to the gearbox face | `24.5` |
| `wheel_d`, `wheel_w` | Your wheels | `43`, `19` |
| `bank_l/w/h` | Your power bank | `147.8 × 73.9 × 15.3` |
| `box_w`, `box_d` | BOX-3 on its DOCK: width and depth + clearance | `65`, `20` |
| `cam_lens_z` | Camera lens height in the body | `18` |

## 🖨️ Print

PETG or PLA, 0.2 mm layers, 4 walls, 25–30 % infill. Print the parts as exported; no supports are needed.

| File | Print | Notes |
| :--- | :--- | :--- |
| [fit_test.stl](fit_test.stl) | **1, first** | ~15 min. One motor pod + cap, the body's nyloc trap and the rocker's head pocket |
| [body.stl](body.stl) | 1 | Floor down |
| [deck.stl](deck.stl) | 1 | With the BOX-3 cradle and the diff bar clevis |
| [rocker_L.stl](rocker_L.stl), [rocker_R.stl](rocker_R.stl) | 1 each | Plate down, pod up |
| [bogie_L.stl](bogie_L.stl), [bogie_R.stl](bogie_R.stl) | 1 each | Plate down, pods up |
| [diff_bar.stl](diff_bar.stl) | 1 | |
| [diff_links_x2.stl](diff_links_x2.stl) | 1 plate | Both links |
| [motor_caps_x6.stl](motor_caps_x6.stl) | 1 plate | All six caps |
| [headlight_lenses_x2.stl](headlight_lenses_x2.stl) | 1 plate | Clear PETG or natural PLA |

**Fit test:** the N20 should slide into the pod snugly, the cap screws should bite, an M3 nyloc should press into the hex trap, and a socket head should sit flush in the round pocket. If the motor is loose or tight, change `n20_w` / `n20_h`. If it rattles end to end, change `n20_len`.

## 🔧 Assembly

Order matters: two bolts go in from the rocker's inner face, and you can't reach that face once the rocker is on the body (it sits 3 mm from the wall).

1. **Motors.** Push each N20 into its pod from the outer end, leads out through the side slot at the bottom. Screw on a cap (2× M3 × 8).
2. **Bogie → rocker.** M3 × 16 from the rocker's inner face (the head sinks into the pocket), 2 washers, bogie, nyloc on the outside. Tighten until it swings freely without wobble.
3. **Link → rocker.** Same way at the lever behind the main pivot: M3 × 16 from the inner face, 2 washers, link (its round end), nyloc.
4. **Wiring on the arms.** Join each side's three motors in parallel. Check with a battery that all three spin the same way before you solder. Zip-tie the leads along the arms with a loose loop at the bogie pivot, and pass one pair through the rocker's wire hole.
5. **Body electronics.** TB6612 on the floor between the two ribs (foam tape), camera in its front pocket, lamp modules behind the lenses, motor pairs in through the wire holes beside each pivot.
6. **Rocker → body.** Press a nyloc into the hex trap inside the body. M3 × 16 from outside through the rocker, 2 washers, into the nut. Snug, then back off until the rocker swings freely.
7. **Deck.** Diff bar between the clevis uprights with a washer each side, M3 × 25 + nyloc. Deck onto the body with 4× M3 × 10.
8. **Link → bar.** M3 × 20 through the link's top end, 2 washers, bar end, nyloc. Rock one side by hand: the other side should move the opposite way.
9. **Wheels.** Press onto the shafts, leaving ~1 mm to the cap.
10. **Power bank.** Slide it in from the rear over the ribs, ports facing out. Drop the BOX-3 on its DOCK into the cradle.

To take the deck off later, remove the two link-to-bar bolts and the four deck screws. Swapping or charging the bank doesn't need the deck off.

## 🔌 Wiring (BOX-3 DOCK → TB6612FNG)

| ESP32-S3-BOX GPIO | TB6612FNG Pin | Function |
| :--- | :--- | :--- |
| `GPIO 10` | `PWMA` | Left 3× motors speed (PWM) |
| `GPIO 11` / `12` | `AIN1` / `AIN2` | Left 3× motors direction |
| `GPIO 13` | `PWMB` | Right 3× motors speed (PWM) |
| `GPIO 14` / `21` | `BIN1` / `BIN2` | Right 3× motors direction |
| `3V3` | `STBY` | Driver enable: tie high. The BOX-3 DOCK has no `GPIO 47` |
| `3V3` | `VCC` | Driver logic supply |
| `GND` | `GND` | Common ground (BOX-3, TB6612, bank pigtail, XIAO, lamps) |
| `GPIO 9` (DOCK J5) | Left lamp `DIN` via 330 Ω | Headlight data; left `DOUT` → right `DIN` |

All the motor pins plus `GPIO 9`, `3V3` and `GND` are on the DOCK's J5 header; `GPIO 21` is on J2. DOCK cables leave the cradle through the notch in its back wall and drop through the slot in the deck into the body.

**Current:** each TB6612 channel drives three N20s in parallel. The TB6612FNG is rated 1.2 A continuous / 3.2 A peak per channel, so check the stall current on your motor listing. If three times the stall current is well above that, expect the driver's thermal cut-out on hard stalls. The firmware's soft start (`RAMP_STEP`) already limits the start-up surge.

## 🔋 Power (Mi Power Bank)

| Bank port | Cable | Feeds |
| :--- | :--- | :--- |
| USB-A #1 | USB-A → USB-C | BOX-3 DOCK |
| USB-A #2 | Cut USB-A pigtail | TB6612 `VM` (+1000 µF), XIAO `5V` (+100 µF), both headlight `5V`/`GND` |

- The bank rides on the two floor ribs; the deck clamps it through the foam. Its cables loop back in through the slot under it, so you can charge it in place.
- The N20s run on 5 V, below their 6 V rating, so expect a bit less than the listed RPM. The TB6612 `VM` range starts at 4.5 V, so 5 V is fine.
- If the BOX-3 resets on hard starts, lower `RAMP_STEP` in the firmware.
- **Off switch:** unplug the USB-A cables. If the bank turns itself off while idle, switch on its low-current mode (on most Mi models, double-press the button).

## 📷 Camera + 💡 Headlights

- **Camera:** flash [rover_cam.ino](firmware/rover_cam/rover_cam.ino) to the XIAO (board `XIAO_ESP32S3`, **PSRAM: OPI PSRAM**). It joins the rover's Wi-Fi as `192.168.4.200` and the drive page shows the stream. If the picture is flipped, set `VFLIP` / `HMIRROR`. If it lags, use `FRAMESIZE_QVGA`.
- **Headlights:** drop each WS2812B module in from above behind its lamp, slide it into the seat facing out, and fix it with a dab of hot glue. Press the clear lenses into the bezels. They glow ice blue when off, give a warm-white beam with the 💡 button, and blink amber on the side you're turning to. The 3.3 V data line is below the WS2812B spec; if the first lamp flickers, add a 74AHCT125 level shifter.

## 🚀 Firmware, Viewer, Check

- **Firmware:** flash [esp32_s3_box_6wd.ino](firmware/esp32_s3_box_6wd.ino) to the BOX-3 (needs *Adafruit NeoPixel*). Connect your phone to Wi-Fi `S3-BOX-6WD-ROVER` (pass `12345678`) and open `http://192.168.4.1`. If drive commands stop for 500 ms, the rover stops by itself.
- **3D viewer:** `npm start`, then open `http://localhost:3000/projects/mechanical/esp32-s3-box-6wd-car/`. Tick **Articulate** to watch the suspension work, **Exploded** to see how it comes apart, **Print Parts** for the print layout. Deep links: `#exploded`, `#printbed`, `#articulate`.
- **After changing the SCAD:** `node projects/mechanical/esp32-s3-box-6wd-car/export.mjs` (needs OpenSCAD on `PATH`, or set `OPENSCAD`). It re-exports every STL and `rover.json` and runs the fit and collision checks (~1.5 min).
