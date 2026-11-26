# 🎯 Mechanical Iris Aperture Toy (8-Blade)

> **A tactile, 3D-printable 8-blade mechanical iris toy & desk stash box with an interactive 3D kinematics simulator and direct binary STL export.**

## ✨ What's Included
- **Interactive 3D Kinematics Simulator** ([index.html](index.html), [app.js](app.js)) — Twist the aperture from `0%` (closed) to `100%` (open) and watch all 8 blades pivot as their cam pins slide through the slotted actuator ring.
- **Parametric OpenSCAD CAD** ([iris_toy.scad](iris_toy.scad)) — Knurled base cup with 8 integral pivot pins, 8 crescent blades with cam pins, and a slotted cam ring.
- **Compiled Printable STL** ([iris_toy_plate.stl](iris_toy_plate.stl)) — All parts laid flat on the print bed (`0.30 mm` moving-part clearance).

## 🖨️ Print & Assembly
- **Supports:** None required (`layout_mode = 0` prints all parts flat).
- **Assembly:** Drop the 8 blades onto the base's 8 pivot pins in overlapping order, align the slotted cam ring over the 8 top cam pins, and twist to open/close!

## 🚀 Launch Simulator
Run `npm start` from the repo root and open:
`http://localhost:3000/projects/mechanical/mechanical-iris-toy/`
