// ============================================================================
// Parametric Print-in-Place Planetary Gearset (Herringbone)
// Vault: bude-made-3d-vault | Tolerance target: 0.35 mm (Print-in-Place)
// ============================================================================

/* [Gear Parameters] */
// Module (tooth size in mm)
module_m = 2.0;          // [1.2:0.1:4.0]
// Number of teeth on the central sun gear
sun_teeth = 13;          // [9:1:24]
// Number of teeth on each planet gear
planet_teeth = 9;        // [7:1:20]
// Number of planet gears (must satisfy (sun + ring) % n_planets == 0)
n_planets = 4;           // [3:1:6]
// Total gear height (mm)
gear_height = 14.0;      // [6:1:30]
// Herringbone twist angle (degrees)
twist_deg = 22.0;        // [0:1:45]

/* [Print-in-Place Clearances] */
// Radial tooth & bearing clearance (mm) — README: 0.30 - 0.40 mm
clearance = 0.35;        // [0.15:0.05:0.50]
// Outer ring wall thickness around root circle (mm)
ring_wall = 5.0;         // [3.0:0.5:12.0]
// Center hex drive socket across-flats (mm, 0 to disable)
hex_socket_af = 8.0;     // [0:0.5:16]

/* [Quality] */
$fn = 32;

// Derived pitch radii
ring_teeth = sun_teeth + 2 * planet_teeth;
r_sun      = (module_m * sun_teeth) / 2;
r_planet   = (module_m * planet_teeth) / 2;
r_ring     = (module_m * ring_teeth) / 2;
r_orbit    = r_sun + r_planet;

// Check assembly constraint
assert((sun_teeth + ring_teeth) % n_planets == 0,
       "Invalid tooth/planet count: (sun_teeth + ring_teeth) must be divisible by n_planets");

// ----------------------------------------------------------------------------
// 2D Tooth Profile (trapezoidal involute approximation)
// ----------------------------------------------------------------------------
module gear_2d(teeth, mod, backlash = 0.0, internal = false) {
    pitch_r   = (mod * teeth) / 2;
    addendum  = mod * (internal ? 0.65 : 0.75);
    dedendum  = mod * (internal ? 0.85 : 0.95);
    outer_r   = pitch_r + addendum;
    root_r    = pitch_r - dedendum;
    tooth_ang = 360 / teeth;
    half_base = tooth_ang * 0.28 - (backlash / pitch_r) * (180 / PI);
    half_tip  = tooth_ang * 0.14 - (backlash / pitch_r) * (180 / PI);

    union() {
        circle(r = root_r);
        for (i = [0 : teeth - 1]) {
            a = i * tooth_ang;
            polygon([
                [root_r  * cos(a - half_base), root_r  * sin(a - half_base)],
                [outer_r * cos(a - half_tip),  outer_r * sin(a - half_tip)],
                [outer_r * cos(a + half_tip),  outer_r * sin(a + half_tip)],
                [root_r  * cos(a + half_base), root_r  * sin(a + half_base)]
            ]);
        }
    }
}

// ----------------------------------------------------------------------------
// Herringbone Extrusion (double-helical self-capturing profile)
// ----------------------------------------------------------------------------
module herringbone_extrude(height, twist) {
    half_h = height / 2;
    union() {
        linear_extrude(height = half_h, twist = twist, slices = 8)
            children();
        translate([0, 0, half_h])
            rotate([0, 0, -twist])
                linear_extrude(height = half_h, twist = -twist, slices = 8)
                    children();
    }
}

// ----------------------------------------------------------------------------
// Parts
// ----------------------------------------------------------------------------
module sun_gear() {
    herringbone_extrude(gear_height, twist_deg)
        difference() {
            gear_2d(sun_teeth, module_m, backlash = clearance / 2);
            if (hex_socket_af > 0)
                circle(r = hex_socket_af / sqrt(3), $fn = 6);
        }
}

module planet_gear() {
    herringbone_extrude(gear_height, -twist_deg)
        difference() {
            gear_2d(planet_teeth, module_m, backlash = clearance / 2);
            circle(r = max(2.2, r_planet * 0.35));
        }
}

module ring_gear() {
    outer_r = r_ring + module_m * 0.95 + ring_wall;
    herringbone_extrude(gear_height, twist_deg)
        difference() {
            union() {
                circle(r = outer_r);
                for (i = [0 : 23]) {
                    rotate([0, 0, i * 15])
                        translate([outer_r - 0.3, 0, 0])
                            circle(r = 0.8, $fn = 12);
                }
            }
            gear_2d(ring_teeth, module_m, backlash = -clearance / 2, internal = true);
        }
}

// ----------------------------------------------------------------------------
// Assembly
// ----------------------------------------------------------------------------
sun_gear();

for (i = [0 : n_planets - 1]) {
    angle = i * (360 / n_planets);
    // Phase-align each planet tooth with the sun gear
    phase = (planet_teeth % 2 == 0) ? (180 / planet_teeth) : 0;
    rotate([0, 0, angle])
        translate([r_orbit, 0, 0])
            rotate([0, 0, -angle * (sun_teeth / planet_teeth) + phase])
                planet_gear();
}

ring_gear();
