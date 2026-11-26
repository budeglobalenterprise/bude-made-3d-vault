// ============================================================================
// TESSERACT GYRO-REACTOR — Print-in-Place 3-Axis Gimbal + 4D Hypercube Core
// Project: bude-made-3d-vault/projects/mechanical/tesseract-gyro-reactor
// Print-in-Place clearance: 0.35 mm | Zero supports required
// ============================================================================

/* [Dimensions & Rings] */
// Outer ring outer radius (mm)
outer_radius = 52.0;     // [35:1:90]
// Ring radial thickness (mm)
ring_thickness = 4.2;    // [3.0:0.2:7.0]
// Axial height of all rings (mm)
ring_height = 12.0;      // [8:1:24]
// Number of concentric gimbal rings (including outer stator)
num_rings = 3;           // [2:1:4]

/* [Print-in-Place Tolerances] */
// Radial gap between concentric rings (mm)
ring_gap = 1.6;          // [1.0:0.2:3.0]
// Conical pivot pin clearance (mm) — README: 0.30 - 0.40 mm
pivot_clearance = 0.35;  // [0.20:0.05:0.50]

/* [4D Tesseract Core] */
// Outer cube half-size of the 3D-projected tesseract (mm)
tesseract_outer = 13.0;  // [8:0.5:22]
// Inner cube half-size (mm)
tesseract_inner = 6.2;   // [3:0.5:12]
// Strut radius (mm)
strut_r = 1.15;          // [0.8:0.1:2.5]

/* [Quality] */
$fn = 36;

// Helper: ring radius at index i (0 = outermost stator)
function r_outer(i) = outer_radius - i * (ring_thickness + ring_gap);
function r_inner(i) = r_outer(i) - ring_thickness;

// ----------------------------------------------------------------------------
// Chamfered Gimbal Ring (45-deg self-supporting chamfers top & bottom)
// ----------------------------------------------------------------------------
module gimbal_ring(ro, ri, h) {
    chamfer = min(1.0, (ro - ri) * 0.22);
    rotate_extrude(convexity = 4)
        polygon([
            [ri + chamfer, 0],
            [ro - chamfer, 0],
            [ro,           chamfer],
            [ro,           h - chamfer],
            [ro - chamfer, h],
            [ri + chamfer, h],
            [ri,           h - chamfer],
            [ri,           chamfer]
        ]);
}

// ----------------------------------------------------------------------------
// Print-in-Place Conical Pivot Pin + Socket (45-deg overhang, zero support)
// Connects outer ring (radius r_o_inner) to inner ring (radius r_i_outer)
// ----------------------------------------------------------------------------
module pivot_cone(r_base, r_tip, len) {
    cylinder(h = len, r1 = r_base, r2 = r_tip);
}

module gimbal_assembly() {
    z_mid = ring_height / 2;
    pin_r_base = min(ring_height * 0.34, 3.6);
    pin_r_tip  = 1.0;

    for (i = [0 : num_rings - 1]) {
        ro = r_outer(i);
        ri = r_inner(i);

        // Alternate pivot axis between X (even) and Y (odd)
        axis_rot = (i % 2 == 0) ? 0 : 90;

        difference() {
            union() {
                gimbal_ring(ro, ri, ring_height);

                // Inward conical pivot pins (if not the innermost ring)
                if (i < num_rings - 1) {
                    next_ro = r_outer(i + 1);
                    span = ri - next_ro;
                    pin_len = span + 2.2;
                    for (side = [-1, 1]) {
                        rotate([0, 0, axis_rot])
                            translate([side * (ri + 0.3), 0, z_mid])
                                rotate([0, -side * 90, 0])
                                    pivot_cone(pin_r_base, pin_r_tip, pin_len + 0.3);
                    }
                }
            }

            // Conical sockets carved into this ring for the outer ring's pins
            if (i > 0) {
                prev_axis = ((i - 1) % 2 == 0) ? 0 : 90;
                prev_ri = r_inner(i - 1);
                span = prev_ri - ro;
                pin_len = span + 2.2;
                for (side = [-1, 1]) {
                    rotate([0, 0, prev_axis])
                        translate([side * (prev_ri + 0.3), 0, z_mid])
                            rotate([0, -side * 90, 0])
                                pivot_cone(pin_r_base + pivot_clearance,
                                           pin_r_tip + pivot_clearance,
                                           pin_len + 0.3 + pivot_clearance);
                }
            }
        }
    }
}

// ----------------------------------------------------------------------------
// 3D-Projected 4D Tesseract (Hypercube) Core
// ----------------------------------------------------------------------------
module strut(p1, p2, r) {
    hull() {
        translate(p1) sphere(r = r, $fn = 14);
        translate(p2) sphere(r = r, $fn = 14);
    }
}

module tesseract_core() {
    z_mid = ring_height / 2;
    s_out = tesseract_outer;
    s_in  = tesseract_inner;

    // 8 vertices of outer cube & 8 vertices of inner cube
    outer_v = [for (x=[-1,1], y=[-1,1], z=[-1,1]) [x*s_out, y*s_out, z*s_out]];
    inner_v = [for (x=[-1,1], y=[-1,1], z=[-1,1]) [x*s_in,  y*s_in,  z*s_in]];

    // Clamp Z height so the core sits neatly inside the ring height envelope
    z_scale = min(1.0, (ring_height * 0.92) / (2 * (s_out + strut_r)));

    translate([0, 0, z_mid])
        scale([1, 1, z_scale]) {
            // 12 edges of outer cube + 12 edges of inner cube
            for (i = [0 : 7]) {
                for (bit = [0, 1, 2]) {
                    j = i + ((floor(i / pow(2, bit)) % 2 == 0) ? pow(2, bit) : 0);
                    if (j > i) {
                        strut(outer_v[i], outer_v[j], strut_r);
                        strut(inner_v[i], inner_v[j], strut_r * 0.85);
                    }
                }
                // 8 4D-projection struts connecting inner <-> outer cube
                strut(inner_v[i], outer_v[i], strut_r * 0.85);
            }
        }

    // Mount the tesseract core to the innermost gimbal ring along its axis
    innermost_ri = r_inner(num_rings - 1);
    mount_axis = ((num_rings - 1) % 2 == 0) ? 0 : 90;
    for (side = [-1, 1]) {
        rotate([0, 0, mount_axis])
            strut([side * (innermost_ri + 0.5), 0, z_mid],
                  [side * s_out, 0, z_mid],
                  strut_r * 1.15);
    }
}

// ----------------------------------------------------------------------------
// Full Assembly
// ----------------------------------------------------------------------------
gimbal_assembly();
tesseract_core();
