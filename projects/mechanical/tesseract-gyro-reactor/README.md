# 🌀 Tesseract Gyro-Reactor

> **A print-in-place 3-axis concentric gimbal gyroscope cradling a 3D-projected 4D Tesseract (hypercube) core — paired with a real-time 4D WebGL simulator.**

## ✨ What's Inside
- **[tesseract_gyro.scad](tesseract_gyro.scad)** — Parametric OpenSCAD model with self-supporting 45° conical captive pivot pins (`0.35 mm` clearance) and a 32-strut 4D hypercube core.
- **[tesseract_gyro.stl](tesseract_gyro.stl)** — Ready-to-print STL (zero supports required).
- **[index.html](index.html)** — Interactive Three.js 4D-to-3D Tesseract Gyro-Reactor simulator with live `XW` / `YW` / `ZW` hyperspace rotation, gimbal ring physics, and reactor glow.

## 🖨️ Print Settings (FDM)
- **Supports:** None (45° chamfers & conical pivots are self-supporting)
- **Layer Height:** `0.16 mm` or `0.20 mm`
- **Infill:** `20%` Gyroid
- **Clearance:** `0.35 mm` built in — gently flex each ring axis after printing to break free.

## 🚀 Launching the 4D WebGL Simulator
Run `npm start` from the repository root and open:
`http://localhost:3000/projects/mechanical/tesseract-gyro-reactor/`
