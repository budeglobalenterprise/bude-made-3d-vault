// ============================================================================
// ESP32-S3-BOX 6WD Rocker-Bogie FPV Rover
// Project: bude-made-3d-vault/projects/mechanical/esp32-s3-box-6wd-car
//
// Print:  body, deck, rocker_L/R, bogie_L/R, diff_bar, diff_links_x2,
//         motor_caps_x6, headlight_lenses_x2   (print fit_test first)
// Buy:    6x N20 + 6x 43 mm wheels, ESP32-S3-BOX-3 + DOCK, TB6612FNG,
//         Mi Power Bank, XIAO ESP32S3 Sense, 2x WS2812B, M3 screws/nylocs/washers
// Check:  node export.mjs  (exports every STL; fails if two parts collide
//         at full suspension travel or a part doesn't fit the bed)
//
// World frame: X forward, Y left, Z up, ground at Z = 0.
// Rockers and bogies are drawn for the RIGHT side in their print pose
// (plate on the bed, x forward, y up, z outboard). The left side is the mirror.
// ============================================================================

/* [Export] */
part  = "assembled"; // [assembled, body, deck, rocker_L, rocker_R, bogie_L, bogie_R, diff_bar, diff_links_x2, motor_caps_x6, headlight_lenses_x2, fit_test, clash]
theta = 0;     // Right rocker pitch in the preview (deg, + = front wheel up). The left rocker does the opposite.
phi   = 0;     // Bogie pitch in the preview (deg, + = mid wheel up)

/* [N20 motors + 43 mm wheels: measure yours] */
n20_w     = 12.2;   // Gearbox width (fore-aft) + clearance
n20_h     = 10.2;   // Gearbox height + clearance
n20_len   = 24.5;   // Back of the motor can to the gearbox face
wheel_d   = 43.0;
wheel_w   = 19.0;
wheel_gap = 1.0;    // Motor cap to the wheel hub

/* [Mi Power Bank 3i 10000 mAh: measure yours] */
bank_l     = 147.8;
bank_w     = 73.9;
bank_h     = 15.3;
bank_clear = 0.6;   // Slide-in clearance per side

/* [Rocker-bogie] */
axle_x   = [65, 0, -65];  // Front (on the rocker), mid + rear (on the bogie)
rocker_p = [0, 56];       // Body pivot (x, z): 1/3 of the way from the bogie pivot to the front axle = equal load on all 3 wheels
bogie_p  = [-32.5, 42];   // Bogie pivot (x, z), midway between the mid and rear axles
lever    = 14;            // Diff link pin, this far behind the rocker pivot
plate_t  = 5;             // Rocker / bogie plate thickness
arm_w    = 10;            // Arm width
hub_d    = 14;            // Pivot hub diameter
washer   = 1.0;           // Gap at every moving joint: 2x M3 washers (or one 1 mm nylon washer)
spacer   = 2.0;           // Body pivot boss: body side -> washers -> rocker

/* [Body] */
floor_t  = 3.0;
wall_t   = 2.8;
corner_r = 8.0;
body_bot = 35;     // Body underside above the ground
drv_zone = 12;     // TB6612 + cables on the floor; two floor ribs carry the bank above them
rib_y    = 22;     // Floor ribs either side of the TB6612

/* [XIAO ESP32S3 Sense camera (21 x 17.5 x 15 mm stack)] */
cam_slot_w = 21.6;   // Fits the stack either way round
cam_depth  = 16.0;   // Stack depth incl. lens + 1 mm
cam_lens_z = 18.0;   // Lens centre above the body bottom (calibration knob)
cam_window = 16.0;   // Square lens window in the front wall

/* [Headlights (2x WS2812B 10 mm round modules)] */
lamp_y     = 26.0;   // Lamp centre either side of the camera
lamp_d     = 16.0;   // Lens bore
led_d      = 10.4;   // 10 mm round WS2812B module + clearance
lamp_depth = 8.0;    // Reflector cone length
bezel_h    = 1.5;    // Bezel rings stand proud of the front wall

/* [ESP32-S3-BOX-3 on its DOCK: measure yours] */
box_w       = 65.0;  // Width + clearance
box_h       = 59.0;  // Height + clearance
box_d       = 20.0;  // Pocket depth
cradle_tilt = 25.0;  // Screen tilt (deg)
cradle_x    = 56.0;  // Sits on the nose; the DOCK cables drop into the body
deck_t      = 2.8;

/* [Hidden] */
$fa = part == "clash" ? 12 : 4;
$fs = part == "clash" ? 1.5 : 0.4;

// ---- Hardware (all M3) -------------------------------------------------------
m3       = 3.4;   // Clearance hole
m3_pilot = 2.7;   // M3 screw driven straight into plastic
nut_d    = 6.6;   // M3 nyloc across corners + clearance
nut_t    = 4.2;   // M3 nyloc thickness + clearance
head_d   = 6.2;   // Socket head pocket
head_t   = 3.2;
cap_t    = 2.0;   // Motor cap

// ---- Derived ------------------------------------------------------------------
function rot2(v, a) = [v[0] * cos(a) - v[1] * sin(a), v[0] * sin(a) + v[1] * cos(a)];

axle_z  = wheel_d / 2;
rz      = rocker_p[1];
boss_d  = 7.0;
boss_y  = bank_w / 2 + bank_clear + 0.5 + boss_d / 2;      // deck screws sit beside the bank
body_w  = 2 * (boss_y + boss_d / 2 + wall_t) - 2;          // bosses merge 1 mm into the wall
body_l  = max(168, bank_l + 0.5 + wall_t + cam_depth);     // bank + camera pocket
body_h  = floor_t + drv_zone + bank_h + 1;                 // +1 mm foam under the deck
bank_z  = floor_t + drv_zone;                              // bank rides on the floor ribs
deck_z  = body_bot + body_h;
boss_x  = body_l / 2 - 10;
piv_z   = rz - body_bot;                                   // rocker pivot in body coords
in_boss = 4.5;                                             // inner pivot boss, holds the nyloc

y_r0    = body_w / 2 + spacer + washer;    // rocker inner face
y_b0    = y_r0 + plate_t + washer;         // bogie inner face
y_p0    = y_b0 + plate_t;                  // all six motor pods start here
wheel_y = y_p0 + n20_len + cap_t + wheel_gap + wheel_w / 2;

F = [axle_x[0] - rocker_p[0], axle_z - rz];         // front axle    (rocker frame)
B = bogie_p - rocker_p;                             // bogie pivot   (rocker frame)
L = [-lever, 0];                                    // diff link pin (rocker frame)
M = [axle_x[1] - bogie_p[0], axle_z - bogie_p[1]];  // mid axle      (bogie frame)
R = [axle_x[2] - bogie_p[0], axle_z - bogie_p[1]];  // rear axle     (bogie frame)
wire_p = [12, F[1] * 12 / F[0]];                    // motor wires: rocker -> body, beside the pivot

// Differential: a seesaw bar on the deck (pivots about X), one link down to each rocker lever.
// Right rocker front-up pulls its lever down, the bar tips, the left lever goes up.
bar_w     = 8;     // Bar thickness (X)
bar_h     = 10;    // Bar height
link_t    = 4;     // Link thickness at the bar (X)
link_w    = 8;     // Link width (Y)
up_t      = 4;     // Clevis uprights
bar_x     = rocker_p[0] - lever - (link_t / 2 + washer + bar_w / 2);
bar_z     = deck_z + deck_t + bar_h / 2 + 5;          // clevis pin; 5 mm under the bar for its swing
bar_b     = y_r0 + plate_t + washer + link_w / 2;     // link pins, either side
link_len  = bar_z - rz;
swing     = 20;    // Rocker travel checked by asserts + clash (deg)
bog_swing = 25;    // Bogie travel checked (deg)
psi_max   = asin(lever * sin(swing) / bar_b);

// Motor pod: sleeve + two diagonal screw ears for the cap
pod_ax = n20_w / 2 + 2;
pod_ay = n20_h / 2 + 2;
ear    = [pod_ax + 1.3, pod_ay + 1.3];

// Camera + headlamps + cradle
cam_x0      = -body_l / 2 + bank_l + 0.5;   // camera ribs start here = bank front stop
cam_x1      = body_l / 2 - wall_t;
front_x     = body_l / 2;
lens_bore   = bezel_h + 1.5;
led_x       = front_x - lens_bore - lamp_depth + bezel_h;
frame_d     = box_d + 5.5;                       // 3.5 mm back wall + 2 mm front lips
frame_h     = box_h + 6;
cradle_lift = frame_d / 2 * sin(cradle_tilt) + frame_h / 2 * cos(cradle_tilt);   // lowest frame corner on the deck
box_at      = [0.75, -frame_h / 2 + 5.5 + box_h / 2];                          // BOX-3 centre in the cradle frame

// ---- Fit checks (a failed assert stops the export) -----------------------------
assert(body_bot >= 30, "Ground clearance under the body is below 30 mm");
assert(piv_z - m3 / 2 > bank_z && piv_z + hub_d / 2 < body_h, "Rocker pivot must sit on the body side, above the floor ribs");
for (p = [-bog_swing, bog_swing])
    assert(norm(F - B - rot2(M, p)) >= wheel_d + 3, "Front and mid wheels touch at full bogie travel");
assert(abs(axle_x[1] - axle_x[2]) >= wheel_d + 3, "Mid and rear wheels touch");
assert(bar_z - deck_z - deck_t - bar_h / 2 - (body_w / 2 - 1) * sin(psi_max) >= 0.5,
       "Diff bar hits the deck at full rocker travel");

// The 3D viewer reads these (export.mjs writes them to rover.json)
echo(viewer = [
    ["axle_x", axle_x], ["axle_z", axle_z], ["rocker_p", rocker_p], ["bogie_p", bogie_p], ["lever", lever],
    ["y_r0", y_r0], ["y_b0", y_b0], ["y_p0", y_p0], ["wheel_y", wheel_y], ["wheel", [wheel_d, wheel_w]],
    ["n20", [n20_w, n20_h, n20_len]], ["cap_t", cap_t],
    ["body", [body_l, body_w, body_h]], ["body_bot", body_bot], ["deck_z", deck_z], ["deck_t", deck_t],
    ["bank", [bank_l, bank_w, bank_h]], ["bank_z", bank_z], ["floor_t", floor_t],
    ["bar", [bar_x, bar_z, bar_b]], ["link", [link_t, link_w, link_len]],
    ["cradle", [cradle_x, cradle_lift, cradle_tilt]], ["box", [box_d, box_w, box_h]], ["box_at", box_at],
    ["cam_lens_z", cam_lens_z], ["lamp_y", lamp_y]
]);

// ---- Helpers ------------------------------------------------------------------
module rounded_rect_2d(x, y, r) {
    rr = min(r, min(x, y) / 2 - 0.1);
    offset(r = rr) square([x - 2 * rr, y - 2 * rr], center = true);
}

module arm2d(a, b, da, db) hull() { translate(a) circle(d = da); translate(b) circle(d = db); }

// Extrude a 2D shape forward (+X) from x0, centred on (y, z)
module along_x(x0, h, y = 0, z = cam_lens_z) {
    translate([x0, y, z]) rotate([0, 90, 0]) linear_extrude(h) children();
}

// Horizontal boss along +Y with a 45-degree point underneath, so it prints without supports
module teardrop_y(d, h) rotate([-90, 0, 0]) linear_extrude(h) hull() {
    circle(d = d);
    translate([0, d / 2 * sqrt(2) - 0.5]) square(1, center = true);
}

// ---- Headlamps ----------------------------------------------------------------
module headlamp_solid(s) {
    // Housing behind the front wall, carried down to the floor so it prints without supports
    hull() {
        along_x(led_x - 3, front_x - led_x + 3, s * lamp_y) circle(d = lamp_d + 4);
        translate([led_x - 3, s * lamp_y - (lamp_d + 4) / 2, 0]) cube([front_x - led_x + 3, lamp_d + 4, 1]);
    }
    along_x(front_x - 0.5, bezel_h + 0.5, s * lamp_y) difference() {
        circle(d = lamp_d + 6);
        circle(d = lamp_d);
    }
}

// Lens bore -> reflector cone -> LED seat (open at the back for the module + wires)
module headlamp_cut(s) {
    y = s * lamp_y;
    along_x(front_x + bezel_h - lens_bore, lens_bore + 1, y) circle(d = lamp_d);
    translate([led_x, y, cam_lens_z]) rotate([0, 90, 0])
        cylinder(h = front_x + bezel_h - lens_bore - led_x + 0.01, d1 = led_d - 2.4, d2 = lamp_d);
    along_x(led_x - 3.2, 3.2, y) circle(d = led_d);
}

// Clear lens: print flange-down in clear PETG / natural PLA, press into the bezel
module lamp_lens() {
    cylinder(h = 1.0, d = lamp_d + 4);
    cylinder(h = lens_bore - bezel_h + 1.0, d = lamp_d - 0.25);
}

// ---- Motor pods ---------------------------------------------------------------
module pod_outline() hull() {
    square([2 * pod_ax, 2 * pod_ay], center = true);
    for (s = [-1, 1]) translate(s * ear) circle(d = 7);
}

module pod_solid(z0) translate([0, 0, z0]) linear_extrude(n20_len) pod_outline();

// The N20 drops in from the top (outboard end). Its terminals sit in a recess and the
// wires leave through a side slot toward `dir` (+1 = +x), i.e. toward the arm's pivot.
module pod_cut(z0, dir) {
    translate([-n20_w / 2, -n20_h / 2, z0]) cube([n20_w, n20_h, n20_len + 1]);
    translate([-5, -4, z0 - 2]) cube([10, 8, 2.01]);
    translate([dir > 0 ? 0 : -pod_ax - 1, -3, z0 - 2]) cube([pod_ax + 1, 6, 6]);
    for (s = [-1, 1]) translate([s * ear[0], s * ear[1], z0 + n20_len - 8]) cylinder(d = m3_pilot, h = 8.1);
}

// Closes the pod: 2x M3 x 8, the gearbox shaft boss pokes through
module motor_cap() difference() {
    linear_extrude(cap_t) pod_outline();
    translate([0, 0, -1]) cylinder(d = 5.5, h = cap_t + 2);
    for (s = [-1, 1]) translate([s * ear[0], s * ear[1], -1]) cylinder(d = m3, h = cap_t + 2);
}

// ---- Rocker + bogie (RIGHT side, print pose) -------------------------------------
// Rocker: origin = body pivot. Front pod stands off by the bogie stack so all three wheels share one track.
module rocker() {
    zf = y_p0 - y_r0;
    difference() {
        union() {
            linear_extrude(plate_t) {
                arm2d([0, 0], F, hub_d, arm_w);   // front leg
                arm2d([0, 0], B, hub_d, hub_d);   // rear leg to the bogie pivot
                arm2d([0, 0], L, hub_d, 10);      // diff lever
                translate(F) pod_outline();
            }
            translate(F) {
                translate([0, 0, plate_t - 0.01]) linear_extrude(zf - plate_t + 0.02) pod_outline();
                pod_solid(zf);
            }
        }
        translate(F) pod_cut(zf, -1);
        // Body pivot: M3 x 16 from outside, nyloc trapped inside the body
        translate([0, 0, -1]) cylinder(d = m3, h = plate_t + 2);
        // Bogie pivot + diff link pin: socket heads sink into the inner face (only 3 mm to the body)
        for (p = [B, L]) translate(p) {
            translate([0, 0, -1]) cylinder(d = m3, h = plate_t + 2);
            translate([0, 0, -0.01]) cylinder(d = head_d, h = head_t);
        }
        // Motor wires cross to the body here, in line with the body's wire hole
        translate([wire_p[0], wire_p[1], -1]) cylinder(d = 7, h = plate_t + 2);
    }
}

// Bogie: origin = bogie pivot (M3 x 16 from the rocker's inner face, nyloc outboard)
module bogie() difference() {
    union() {
        linear_extrude(plate_t) {
            arm2d([0, 0], M, hub_d, arm_w);
            arm2d([0, 0], R, hub_d, arm_w);
            for (a = [M, R]) translate(a) pod_outline();
        }
        for (a = [M, R]) translate(a) pod_solid(plate_t);
    }
    translate(M) pod_cut(plate_t, -1);
    translate(R) pod_cut(plate_t, 1);
    translate([0, 0, -1]) cylinder(d = m3, h = plate_t + 2);
}

// Bolt heads + nylocs standing proud of the rocker stack (rocker frame): checked for clashes.
// Lifted 0.05 mm off the face they sit on, so resting contact doesn't count as a clash.
module rocker_hw() {
    translate([0, 0, plate_t + 0.05]) cylinder(d = 5.6, h = 3);                            // body pivot head
    translate([B[0], B[1], 2 * plate_t + washer + 0.05]) cylinder(d = 6.4, h = 4);         // bogie nyloc
    translate([L[0], L[1], plate_t + washer + link_w + 0.05]) cylinder(d = 6.4, h = 4);    // link nyloc
}

// ---- Differential ---------------------------------------------------------------
// Bar: origin = clevis pin, long along Y. Prints on its flat bottom.
module diff_bar() difference() {
    hull() for (s = [-1, 1]) translate([0, s * bar_b, 0]) rotate([0, 90, 0]) cylinder(d = bar_h, h = bar_w, center = true);
    for (y = [-bar_b, 0, bar_b]) translate([0, y, 0]) rotate([0, 90, 0]) cylinder(d = m3, h = bar_w + 2, center = true);
}

// Link: origin = rocker lever pin (along Y), bar pin (along X) link_len above it.
// ponytail: plain pins with 0.4 mm slop cover the few degrees of twist at +-20 deg travel; M3 ball links if it binds.
module diff_link() difference() {
    hull() {
        rotate([90, 0, 0]) cylinder(d = link_w, h = link_w, center = true);
        translate([0, 0, link_len]) rotate([0, 90, 0]) cylinder(d = link_w, h = link_t, center = true);
    }
    rotate([90, 0, 0]) cylinder(d = m3, h = link_w + 2, center = true);
    translate([0, 0, link_len]) rotate([0, 90, 0]) cylinder(d = m3, h = link_t + 2, center = true);
}

// ---- Body -----------------------------------------------------------------------
module body() difference() {
    union() {
        difference() {
            linear_extrude(body_h) rounded_rect_2d(body_l, body_w, corner_r);
            translate([0, 0, floor_t]) linear_extrude(body_h)
                rounded_rect_2d(body_l - 2 * wall_t, body_w - 2 * wall_t, max(1, corner_r - wall_t));
        }
        // Floor ribs: the bank rides on them, the TB6612 + cables sit between them underneath
        for (s = [-1, 1]) translate([-body_l / 2 + 1, s * rib_y - 1, 0]) cube([cam_x0 + body_l / 2 - 1, 2, bank_z]);
        // Deck screw bosses beside the bank
        for (sx = [-1, 1], sy = [-1, 1]) translate([sx * boss_x, sy * boss_y, 0]) cylinder(h = body_h, d = boss_d);
        // Camera pocket: two ribs + a ledge behind the lens window.
        // ponytail: friction fit + foam tape, print a clip only if it rattles.
        for (s = [-1, 1]) translate([cam_x0, s * (cam_slot_w / 2 + 1) - 1, 0]) cube([cam_x1 - cam_x0 + 0.1, 2, body_h]);
        translate([cam_x0, -cam_slot_w / 2, 0]) cube([cam_x1 - cam_x0 + 0.1, cam_slot_w, cam_lens_z - 10.5]);
        // Front face: two headlamps either side of a bezelled camera window
        for (s = [-1, 1]) headlamp_solid(s);
        along_x(front_x - 0.5, bezel_h + 0.5) rounded_rect_2d(cam_window + 6, cam_window + 6, 4);
        // Rocker pivot bosses: outside = the rocker's bearing face, inside = nyloc holder
        for (m = [0, 1]) mirror([0, m, 0]) translate([rocker_p[0], 0, piv_z]) {
            translate([0, body_w / 2 - wall_t / 2, 0]) teardrop_y(hub_d, wall_t / 2 + spacer);
            translate([0, body_w / 2 - wall_t - in_boss, 0]) teardrop_y(12, in_boss + 0.01);
        }
    }
    for (sx = [-1, 1], sy = [-1, 1]) translate([sx * boss_x, sy * boss_y, body_h - 7]) cylinder(h = 7.1, d = m3_pilot);
    // Bank slides in from the rear over the ribs (open on top, the deck closes it)
    translate([-body_l / 2 - 1, -(bank_w / 2 + bank_clear), bank_z]) cube([wall_t + 2, bank_w + 2 * bank_clear, body_h]);
    // Bank cables loop back in under the bank
    translate([-body_l / 2, 0, floor_t + 7]) cube([wall_t * 3, 30, 9], center = true);
    // Rocker pivot bolt, nyloc traps (point-up hex), motor wire holes (they notch the ribs on the way to the TB6612)
    translate([rocker_p[0], 0, piv_z]) rotate([90, 0, 0]) cylinder(d = m3, h = body_w + 2 * spacer + 2, center = true);
    for (m = [0, 1]) mirror([0, m, 0])
        translate([rocker_p[0], body_w / 2 - wall_t - in_boss - 0.01, piv_z]) rotate([-90, 0, 0]) rotate([0, 0, 30])
            cylinder(d = nut_d, h = nut_t, $fn = 6);
    translate([rocker_p[0] + wire_p[0], 0, piv_z + wire_p[1]]) rotate([90, 0, 0]) cylinder(d = 8, h = body_w + 2, center = true);
    // Camera window + headlamp bores
    along_x(cam_x1 - 1, wall_t + bezel_h + 2) rounded_rect_2d(cam_window, cam_window, 2);
    for (s = [-1, 1]) headlamp_cut(s);
}

// ---- Deck: lid + BOX-3 cradle + diff bar clevis ------------------------------------
module on_cradle() translate([cradle_x, 0, deck_t + cradle_lift]) rotate([0, -cradle_tilt, 0]) children();

module deck() difference() {
    union() {
        linear_extrude(deck_t) rounded_rect_2d(body_l - 2, body_w - 2, corner_r - 1);
        on_cradle() cube([frame_d, box_w + 6, frame_h], center = true);
        // Wedge under the tilted frame so it sits on (and prints flat with) the deck
        hull() {
            on_cradle() translate([0, 0, -frame_h / 2 + 0.5]) cube([frame_d, box_w + 6, 1], center = true);
            linear_extrude(deck_t) projection()
                on_cradle() translate([0, 0, -frame_h / 2 + 0.5]) cube([frame_d, box_w + 6, 1], center = true);
        }
        for (s = [-1, 1]) translate([bar_x + s * (bar_w / 2 + washer + up_t / 2), 0, 0]) hull() {
            translate([-up_t / 2, -7, 0]) cube([up_t, 14, 1]);
            translate([0, 0, bar_z - deck_z]) rotate([0, 90, 0]) cylinder(d = 14, h = up_t, center = true);
        }
    }
    // BOX-3 + DOCK drops in from the top and leans on the back wall; 4 mm lips at the front hold it in
    on_cradle() {
        translate([box_at[0], 0, 5.5]) cube([box_d, box_w, frame_h], center = true);
        translate([frame_d / 2 - 1, 0, -frame_h / 2 + 9.5 + frame_h / 2]) cube([4, box_w - 8, frame_h], center = true);
        // DOCK cables: notch in the back wall + slot down through the floor into the body
        translate([-frame_d / 2 + 1.5, 0, -frame_h / 2 + 5.5]) cube([5, 34, 30], center = true);
        translate([0, 0, -frame_h / 2 - 12]) cube([14, 34, 40], center = true);
    }
    for (sx = [-1, 1], sy = [-1, 1]) translate([sx * boss_x, sy * boss_y, -0.1]) cylinder(h = deck_t + 0.2, d = m3);
    translate([bar_x, 0, bar_z - deck_z]) rotate([0, 90, 0]) cylinder(d = m3, h = 3 * bar_w, center = true);
}

// ---- Assembly ---------------------------------------------------------------------
module on_rocker(t) translate([rocker_p[0], 0, rz]) rotate([0, -t, 0]) children();
module on_bogie(t, p) on_rocker(t) translate([B[0], 0, B[1]]) rotate([0, -p, 0]) children();
module plate_pose(y0) translate([0, -y0, 0]) rotate([90, 0, 0]) children();   // print pose -> right side

module rocker_asm(t)    on_rocker(t) plate_pose(y_r0) rocker();
module rocker_hw_asm(t) on_rocker(t) plate_pose(y_r0) rocker_hw();
module bogie_asm(t, p)  on_bogie(t, p) plate_pose(y_b0) bogie();
module bar_asm(t)       translate([bar_x, 0, bar_z]) rotate([asin(lever * sin(t) / bar_b), 0, 0]) diff_bar();
module link_asm(t) {    // right link hangs from the lever pin
    tip = rot2(L, t);
    translate([rocker_p[0] + tip[0], -bar_b, rz + tip[1]]) diff_link();
}

// Bought parts on one wheel station (preview only)
module station() {
    %translate([0, -(y_p0 + n20_len / 2), 0]) cube([n20_w - 0.2, n20_len, n20_h - 0.2], center = true);
    color("#334155") plate_pose(y_p0 + n20_len) motor_cap();
    %translate([0, -wheel_y, 0]) rotate([90, 0, 0]) cylinder(d = wheel_d, h = wheel_w, center = true);
}

module right_side(t, p) {
    color("#e2e8f0") rocker_asm(t);
    color("#cbd5e1") bogie_asm(t, p);
    color("#f97316") link_asm(t);
    on_rocker(t) translate([F[0], 0, F[1]]) station();
    for (a = [M, R]) on_bogie(t, p) translate([a[0], 0, a[1]]) station();
}

module assembled(t, p) {
    color("#f8fafc") translate([0, 0, body_bot]) body();
    color("#0ea5e9") translate([0, 0, deck_z]) deck();
    color("#f97316") bar_asm(t);
    right_side(t, p);
    mirror([0, 1, 0]) right_side(-t, p);
    // Fit-check ghosts: bank, camera stack, TB6612, lamp modules
    %translate([-body_l / 2, -bank_w / 2, body_bot + bank_z]) cube([bank_l, bank_w, bank_h]);
    %translate([cam_x1 - 15, -10.5, body_bot + cam_lens_z - 10.5]) cube([15, 21, 21]);
    %translate([30, -10, body_bot + floor_t]) cube([20, 20, 4]);
    for (s = [-1, 1]) color("white", 0.7)
        translate([front_x + bezel_h + 1, s * lamp_y, body_bot + cam_lens_z]) rotate([0, -90, 0]) lamp_lens();
}

// Every pair of parts that move against each other, at the four extremes of travel.
// export.mjs requires this to come out empty.
module clash() for (t = [-swing, swing], p = [-bog_swing, bog_swing]) {
    intersection() {
        union() { rocker_asm(t); rocker_hw_asm(t); }
        bogie_asm(t, p);
    }
    intersection() {
        union() { translate([0, 0, body_bot]) body(); translate([0, 0, deck_z]) deck(); bar_asm(t); }
        union() { rocker_asm(t); rocker_hw_asm(t); bogie_asm(t, p); link_asm(t); }
    }
    intersection() {
        link_asm(t);
        union() { rocker_asm(t); bogie_asm(t, p); }
    }
}

// Print this first (~15 min): one pod + cap, the body's nyloc trap and the rocker's head pocket
module fit_test() {
    difference() {
        union() {
            linear_extrude(plate_t) hull() {
                pod_outline();
                for (x = [24, 42]) translate([x, 0]) circle(d = hub_d);
            }
            pod_solid(plate_t);
        }
        pod_cut(plate_t, 1);
        for (x = [24, 42]) translate([x, 0, -1]) cylinder(d = m3, h = plate_t + 2);
        translate([24, 0, -0.01]) rotate([0, 0, 30]) cylinder(d = nut_d, h = nut_t, $fn = 6);
        translate([42, 0, -0.01]) cylinder(d = head_d, h = head_t);
    }
    translate([0, 28, 0]) motor_cap();
}

// ---- Output ----------------------------------------------------------------------
if      (part == "body")                body();
else if (part == "deck")                deck();
else if (part == "rocker_R")            rocker();
else if (part == "rocker_L")            mirror([0, 1, 0]) rocker();
else if (part == "bogie_R")             bogie();
else if (part == "bogie_L")             mirror([0, 1, 0]) bogie();
else if (part == "diff_bar")            diff_bar();
else if (part == "diff_links_x2")       for (s = [-1, 1]) translate([s * 7, 0, 0]) rotate([90, 0, 0]) diff_link();
else if (part == "motor_caps_x6")       for (i = [0 : 5]) translate([(i % 3 - 1) * 30, (floor(i / 3) - 0.5) * 28, 0]) motor_cap();
else if (part == "headlight_lenses_x2") for (s = [-1, 1]) translate([s * (lamp_d / 2 + 6), 0, 0]) lamp_lens();
else if (part == "fit_test")            fit_test();
else if (part == "clash")               clash();
else                                    assembled(theta, phi);
