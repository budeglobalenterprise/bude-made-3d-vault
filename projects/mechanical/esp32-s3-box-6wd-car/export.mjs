// Exports every printed part from rover_6wd.scad and checks the build:
//   - every fit assert in the SCAD passes (OpenSCAD exits non-zero otherwise)
//   - nothing collides at full suspension travel (the "clash" render must be empty)
//   - every part fits the print bed
// Also writes rover.json (the SCAD's derived dimensions) for the 3D viewer.
// Run: node projects/mechanical/esp32-s3-box-6wd-car/export.mjs   (OPENSCAD=<path> if it isn't on PATH)
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = dirname(fileURLToPath(import.meta.url));
const SCAD = join(DIR, 'rover_6wd.scad');
const OPENSCAD = process.env.OPENSCAD || 'openscad';
const BED = 220;
const PARTS = ['body', 'deck', 'rocker_L', 'rocker_R', 'bogie_L', 'bogie_R', 'diff_bar',
  'diff_links_x2', 'motor_caps_x6', 'headlight_lenses_x2', 'fit_test'];

function scad(part, out) {
  const r = spawnSync(OPENSCAD, ['-o', out, '--export-format', 'binstl', '-D', `part="${part}"`, SCAD], { encoding: 'utf8' });
  if (r.error) throw r.error;
  return { status: r.status, log: `${r.stdout}${r.stderr}` };
}

// Binary STL: 80-byte header, uint32 triangle count, 50 bytes per triangle (normal, 3 vertices, attr)
function size(file) {
  const b = readFileSync(file), n = b.readUInt32LE(80);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let t = 0; t < n; t++)
    for (let k = 0; k < 9; k++) {
      const v = b.readFloatLE(96 + t * 50 + k * 4), a = k % 3;
      if (v < lo[a]) lo[a] = v;
      if (v > hi[a]) hi[a] = v;
    }
  return hi.map((h, a) => h - lo[a]);
}

let failed = false;
const fail = (msg) => { console.error(`FAIL ${msg}`); failed = true; };

for (const part of PARTS) {
  const out = join(DIR, `${part}.stl`);
  const { status, log } = scad(part, out);
  if (status !== 0) { fail(`${part}: OpenSCAD exited ${status}\n${log}`); continue; }
  const [x, y, z] = size(out);
  const dims = `${x.toFixed(1)} x ${y.toFixed(1)} x ${z.toFixed(1)} mm`;
  if (x > BED || y > BED) fail(`${part}: ${dims} is bigger than the ${BED} mm bed`);
  else console.log(`ok   ${part.padEnd(20)} ${dims}`);
  const echo = log.match(/ECHO: viewer = (.*)/);
  if (part === 'body' && echo) writeFileSync(join(DIR, 'rover.json'), JSON.stringify(Object.fromEntries(JSON.parse(echo[1])), null, 2) + '\n');
}

// OpenSCAD reports an empty top-level object (and exits 1) when no two moving parts overlap.
const tmp = mkdtempSync(join(tmpdir(), 'rover-'));
const clash = scad('clash', join(tmp, 'clash.stl'));
rmSync(tmp, { recursive: true, force: true });
if (/top level object is empty/.test(clash.log)) console.log('ok   no collisions at full travel (rockers +-20 deg, bogies +-25 deg)');
else fail(`parts collide or touch. Open rover_6wd.scad with part = "clash" to see where.\n${clash.log}`);

process.exit(failed ? 1 : 0);
