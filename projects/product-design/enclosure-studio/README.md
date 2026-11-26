# 📦 Enclosure Studio

> **A practical, browser-based parametric electronics enclosure CAD tool with instant binary STL export, paired with a matching OpenSCAD engine.**

## ✨ Features
- **Hardware Presets:** Start from real board footprints (*ESP32 DevKitC*, *Raspberry Pi 4/5*, *LM2596 Buck Converter*, *Custom PCB*).
- **Mechanical Controls:** Configure PCB dimensions (`L × W`), interior height, wall thickness, corner radius, stepped lid lip clearance (`0.15 mm` snap/sliding fit), and M2.5/M3 PCB standoffs.
- **Port Cutouts & Vents:** Add front/rear I/O cutouts (USB-C, barrel jack, terminal block) and top ventilation slots.
- **View Modes:** Switch between **Assembled**, **Exploded**, and **256×256 mm Print Bed** (side-by-side) views.
- **Instant Binary STL Export:** Export `base.stl`, `lid.stl`, or `enclosure_plate.stl` directly from the browser for Bambu Studio, OrcaSlicer, PrusaSlicer, or Cura—plus live volume (`cm³`) and PLA mass (`g`) estimates.

## 🚀 Usage
1. Run `npm start` from the repository root.
2. Open `http://localhost:3000/projects/product-design/enclosure-studio/`.
3. Configure your enclosure, inspect clearances on the build plate, and click **Export STL**.

## 🔧 OpenSCAD Reference
A matching parametric OpenSCAD source is included at [enclosure_studio.scad](enclosure_studio.scad) (compiled reference: [enclosure_devkit.stl](enclosure_devkit.stl)).
