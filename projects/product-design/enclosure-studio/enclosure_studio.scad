// ============================================================================
// Parametric Electronics Enclosure Studio — Reference OpenSCAD Engine
// Project: bude-made-3d-vault/projects/product-design/enclosure-studio
// ============================================================================

/* [PCB & Interior Dimensions (mm)] */
pcb_length     = 68.0;   // [20:1:220]
pcb_width      = 42.0;   // [20:1:180]
pcb_clearance  = 1.0;    // [0.4:0.1:3.0]
interior_z     = 22.0;   // [10:1:80]

/* [Shell & Lid Geometry (mm)] */
wall           = 2.4;    // [1.6:0.2:5.0]
floor_t        = 2.0;    // [1.2:0.2:4.0]
corner_r       = 4.0;    // [1.0:0.5:12.0]
lid_t          = 2.0;    // [1.2:0.2:4.0]
lip_height     = 3.5;    // [2.0:0.5:8.0]
lip_clearance  = 0.15;   // [0.05:0.05:0.35]

/* [PCB Standoffs (mm)] */
standoff_h     = 4.0;    // [2.0:0.5:12.0]
standoff_od    = 6.0;    // [4.0:0.5:10.0]
standoff_id    = 2.7;    // [2.0:0.1:4.2]  // 2.7mm for M2.5, 3.2mm for M3
mount_inset_x  = 4.0;    // [2.0:0.5:15.0]
mount_inset_y  = 4.0;    // [2.0:0.5:15.0]

/* [Port Cutouts] */
// Front USB-C / power cutout width & height (mm)
usb_w          = 11.0;   // [0:0.5:30]
usb_h          = 5.5;    // [0:0.5:20]
usb_z_offset   = 6.5;    // [2:0.5:40]

/* [Layout] */
// 0 = Print Bed (side-by-side), 1 = Assembled
layout_mode    = 0;      // [0:Print Bed, 1:Assembled]
$fn            = 32;

inner_x = pcb_length + 2 * pcb_clearance;
inner_y = pcb_width  + 2 * pcb_clearance;
outer_x = inner_x + 2 * wall;
outer_y = inner_y + 2 * wall;
base_h  = floor_t + interior_z;

module rounded_rect_2d(x, y, r) {
    rr = min(r, min(x, y) / 2 - 0.1);
    offset(r = rr)
        square([x - 2 * rr, y - 2 * rr], center = true);
}

module enclosure_base() {
    difference() {
        union() {
            // Outer shell
            difference() {
                linear_extrude(height = base_h)
                    rounded_rect_2d(outer_x, outer_y, corner_r);
                translate([0, 0, floor_t])
                    linear_extrude(height = base_h)
                        rounded_rect_2d(inner_x, inner_y, max(0.5, corner_r - wall));
            }

            // 4 PCB standoffs
            sx = pcb_length / 2 - mount_inset_x;
            sy = pcb_width  / 2 - mount_inset_y;
            for (x = [-sx, sx], y = [-sy, sy]) {
                translate([x, y, floor_t])
                    difference() {
                        cylinder(h = standoff_h, d = standoff_od);
                        translate([0, 0, -0.1])
                            cylinder(h = standoff_h + 0.2, d = standoff_id);
                    }
            }
        }

        // Front (-X) USB / IO cutout
        if (usb_w > 0 && usb_h > 0) {
            translate([-outer_x / 2, 0, floor_t + usb_z_offset + usb_h / 2])
                cube([wall * 3, usb_w, usb_h], center = true);
        }
    }
}

module enclosure_lid() {
    lip_x = inner_x - 2 * lip_clearance;
    lip_y = inner_y - 2 * lip_clearance;
    lip_wall = 1.4;

    union() {
        // Top plate
        linear_extrude(height = lid_t)
            rounded_rect_2d(outer_x, outer_y, corner_r);

        // Stepped alignment lip
        translate([0, 0, lid_t])
            difference() {
                linear_extrude(height = lip_height)
                    rounded_rect_2d(lip_x, lip_y, max(0.5, corner_r - wall));
                translate([0, 0, -0.1])
                    linear_extrude(height = lip_height + 0.2)
                        rounded_rect_2d(lip_x - 2 * lip_wall, lip_y - 2 * lip_wall,
                                        max(0.3, corner_r - wall - lip_wall));
            }
    }
}

if (layout_mode == 0) {
    // Print-bed layout: Base + Lid side-by-side
    translate([-outer_x / 2 - 4, 0, 0]) enclosure_base();
    translate([ outer_x / 2 + 4, 0, 0]) enclosure_lid();
} else {
    enclosure_base();
    translate([0, 0, base_h + lid_t])
        rotate([180, 0, 0])
            enclosure_lid();
}
