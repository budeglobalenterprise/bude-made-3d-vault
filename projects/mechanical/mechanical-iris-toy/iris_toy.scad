// ============================================================================
// Mechanical Iris Aperture Toy / Stash Box (8-Blade)
// Project: bude-made-3d-vault/projects/mechanical/mechanical-iris-toy
// ============================================================================

/* [Dimensions (mm)] */
outer_r       = 44.0;   // Outer knurled body radius
aperture_r    = 26.0;   // Clear inner opening radius
box_height    = 24.0;   // Base cup height
wall_t        = 3.2;    // Outer wall thickness
blade_t       = 2.4;    // Blade thickness
clearance     = 0.30;   // Moving-part FDM clearance

/* [Mechanism] */
num_blades    = 8;
pivot_r       = 32.0;   // Radius of blade pivot pins
pin_d         = 3.6;    // Pivot & cam pin diameter

/* [Layout] */
// 0 = Print Bed (Base + Cam Ring + 8 Blades), 1 = Assembled
layout_mode   = 0;      // [0:Print Bed, 1:Assembled]
open_angle    = 35;     // [0:1:55] Blade swing angle (assembled preview)
$fn           = 40;

module knurled_cylinder(r, h, flutes = 32) {
    union() {
        cylinder(h = h, r = r);
        for (i = [0 : flutes - 1]) {
            rotate([0, 0, i * (360 / flutes)])
                translate([r - 0.2, 0, 0])
                    cylinder(h = h, r = 0.9, $fn = 10);
        }
    }
}

module iris_base() {
    floor_t = 2.4;
    shelf_z = box_height - blade_t - 4.0;
    difference() {
        knurled_cylinder(outer_r, box_height);
        // Inner storage cavity
        translate([0, 0, floor_t])
            cylinder(h = box_height, r = aperture_r);
        // Blade pocket recess
        translate([0, 0, shelf_z])
            cylinder(h = box_height, r = outer_r - wall_t);
    }
    // 8 integral pivot pins on the blade shelf
    for (i = [0 : num_blades - 1]) {
        rotate([0, 0, i * (360 / num_blades)])
            translate([pivot_r, 0, shelf_z])
                cylinder(h = blade_t - 0.2, d = pin_d - clearance);
    }
}

module iris_blade() {
    // Crescent blade pivoting around [0, 0] with cam pin at [11.5, 0]
    difference() {
        union() {
            // Pivot boss
            cylinder(h = blade_t, d = 8.0);
            // Curved blade body
            linear_extrude(height = blade_t)
                hull() {
                    circle(d = 7.6);
                    translate([11.5, 0]) circle(d = 7.2);
                    translate([22.0, 9.5]) circle(d = 5.2);
                }
            // Tip extension to meet center cleanly
            linear_extrude(height = blade_t)
                hull() {
                    translate([11.5, 0]) circle(d = 6.8);
                    translate([22.0, 9.5]) circle(d = 5.2);
                    translate([31.5, 13.5]) circle(d = 2.4);
                }
            // Top cam pin
            translate([11.5, 0, blade_t])
                cylinder(h = 2.6, d = pin_d - clearance);
        }
        // Bottom pivot bore
        translate([0, 0, -0.1])
            cylinder(h = blade_t + 0.2, d = pin_d + clearance);
    }
}

module iris_cam_ring() {
    ring_h = 4.0;
    difference() {
        knurled_cylinder(outer_r, ring_h);
        // Center aperture
        translate([0, 0, -0.1])
            cylinder(h = ring_h + 0.2, r = aperture_r);
        // 8 radial cam slots
        for (i = [0 : num_blades - 1]) {
            rotate([0, 0, i * (360 / num_blades) + 18])
                translate([0, 0, -0.1])
                    linear_extrude(height = ring_h + 0.2)
                        hull() {
                            translate([aperture_r + 2.0, 0]) circle(d = pin_d + clearance * 1.4);
                            translate([outer_r - wall_t - 2.5, 0]) circle(d = pin_d + clearance * 1.4);
                        }
        }
    }
}

if (layout_mode == 0) {
    // Print bed: Base, Cam Ring, and 8 Blades laid flat
    translate([-outer_r - 6, 0, 0]) iris_base();
    translate([ outer_r + 6, 0, 0]) iris_cam_ring();
    for (i = [0 : num_blades - 1]) {
        col = i % 4;
        row = floor(i / 4);
        translate([-55 + col * 36, -outer_r - 22 - row * 24, 0])
            iris_blade();
    }
} else {
    iris_base();
    shelf_z = box_height - blade_t - 4.0;
    for (i = [0 : num_blades - 1]) {
        rotate([0, 0, i * (360 / num_blades)])
            translate([pivot_r, 0, shelf_z])
                rotate([0, 0, 125 - open_angle])
                    iris_blade();
    }
    translate([0, 0, shelf_z + blade_t + 0.4])
        rotate([0, 0, open_angle * 0.4])
            iris_cam_ring();
}
