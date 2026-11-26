// =============================================================================
// BUDE HOME PLANS — ONE 3D PLAN VIEWER FOR EVERY HOUSE (Three.js r160)
// ?plan=<id> picks a house from plans.js and loads projects/<id>/plan.js. Every
// storey is generated from it: walls with real door and window openings, RCC
// columns, slabs, stairs, parapets, floor finishes, printed room labels and
// furniture. Everything that differs between houses (plinths, steps, paving,
// planting, dimensions, framing, the pitched roof) is data in plan.SITE; the
// viewer never branches on the plan id. World units are feet;
// plan (x, y) → world (x - SITE.center[0], height, y - SITE.center[1]).
// =============================================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLANS } from './plans.js';

const query = new URLSearchParams(location.search);
const META = PLANS.find(p => p.id === query.get('plan')) || PLANS[0];
if (META.href) { location.replace(META.href); await new Promise(() => {}); }   // the homestead has its own viewer
// ponytail: switching plans reloads the page; in-place teardown only if reload speed ever matters
const P = await import(`../${META.id}/plan.js`);

const { FFL, WALL_H, DOOR_H, SLAB, RAIL_H, PARAPET_H, COLUMN, LEVELS, SITE, roomById } = P;
const [CX, CY] = SITE.center;
const wx = x => x - CX, wz = y => y - CY;
const DEG = Math.PI / 180;
const DEFAULT_CUT = 4.5;

/* ============================================================== textures == */
let seed = 11;                                   // deterministic "noise"
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

function canvasTexture(w, h, draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const grey = v => `rgb(${v},${v},${v})`;
const gridTex = (fill, line, cells, lw = 2) => (g, w, h) => {
  g.fillStyle = fill; g.fillRect(0, 0, w, h);
  g.fillStyle = line;
  for (let i = 0; i <= cells; i++) {
    const p = Math.round(i * w / cells);
    g.fillRect(p - lw / 2, 0, lw, h); g.fillRect(0, p - lw / 2, w, lw);
  }
};
const plankTex = (base, line, rows) => (g, w, h) => {
  const rh = h / rows;
  for (let r = 0; r < rows; r++) {
    g.fillStyle = grey(base + Math.round((rnd() - 0.5) * 12)); g.fillRect(0, r * rh, w, rh);
    g.fillStyle = line; g.fillRect(0, r * rh, w, 1.5);
    for (let x = rnd() * w * 0.5; x < w; x += w * (0.3 + rnd() * 0.45)) g.fillRect(x, r * rh, 1.5, rh);
  }
};
const noiseTex = (base, spread, dots = 9000) => (g, w, h) => {
  g.fillStyle = grey(base); g.fillRect(0, 0, w, h);
  for (let i = 0; i < dots; i++) {
    g.fillStyle = grey(base + Math.round((rnd() - 0.5) * spread));
    g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
  }
};
const bondTex = (fill, line) => (g, w, h) => {           // running-bond pavers
  g.fillStyle = fill; g.fillRect(0, 0, w, h);
  g.fillStyle = line;
  const rows = 8, rh = h / rows;
  for (let r = 0; r < rows; r++) {
    g.fillRect(0, r * rh, w, 2);
    for (let x = (r % 2) * w / 8; x < w; x += w / 4) g.fillRect(x, r * rh, 2, rh);
  }
};

// Floor finishes: texture + how many feet one texture repeat covers.
const FINISH = {
  tile: { ft: 4, draw: gridTex('#f3f3f3', '#d9d9d9', 2) },          // 2' vitrified
  wet: { ft: 2, draw: gridTex('#dedede', '#c4c4c4', 2) },           // 1' anti-skid
  wood: { ft: 6, draw: plankTex(226, '#c9c9c9', 12), size: 512 },   // 6" planks
  marble: { ft: 4, draw: (g, w, h) => { gridTex('#fbfbfb', '#e4e4e4', 2)(g, w, h); g.strokeStyle = 'rgba(0,0,0,.05)'; g.lineWidth = 2; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(rnd() * w, 0); g.bezierCurveTo(rnd() * w, h * .3, rnd() * w, h * .7, rnd() * w, h); g.stroke(); } } },
  paver: { ft: 4, draw: bondTex('#d2d2d2', '#b3b3b3') },
  crisscross: { ft: 4, draw: (g, w, h) => {                         // pavers laid on the diagonal, both ways (1' diamonds)
    g.fillStyle = '#d6d6d6'; g.fillRect(0, 0, w, h); g.strokeStyle = '#a8a8a8'; g.lineWidth = 3;
    for (let i = -4; i <= 4; i++) { g.beginPath(); g.moveTo(i * w / 4, 0); g.lineTo(i * w / 4 + w, h); g.moveTo(i * w / 4, h); g.lineTo(i * w / 4 + w, 0); g.stroke(); }
  } },
  oxide: { ft: 8, draw: noiseTex(168, 18) },                        // red-oxide thinnai floor
  stone: { ft: 6, draw: gridTex('#cdcdcd', '#adadad', 2) },
  carpet: { ft: 4, draw: noiseTex(186, 22, 14000) },
  deck: { ft: 6, draw: plankTex(150, '#7d7d7d', 12), size: 512 },
  roof: { ft: 4, draw: gridTex('#e2e2e2', '#c6c6c6', 4) },          // 1' weathering tiles on the roof slab
  lawn: { ft: 6, draw: noiseTex(160, 46, 16000) },
  pebble: { ft: 3, draw: noiseTex(196, 90, 12000) },               // courtyard pebbles
  soft: { ft: 4, draw: (g, w, h) => { noiseTex(206, 26, 6000)(g, w, h); g.fillStyle = 'rgba(0,0,0,0.13)'; g.fillRect(0, h / 2 - 1, w, 2); g.fillRect(w / 2 - 1, 0, 2, h); } },   // rubber play tiles
  sand: { ft: 3, draw: noiseTex(226, 30, 9000) },
  athangudi: { ft: 2, draw: (g, w) => {                             // hand-made Athangudi tiles, 1' square: blue rounds at the
    const t = w / 2;                                                 // joints, a red-oxide flower in each tile (the one coloured finish)
    g.fillStyle = '#f2ede0'; g.fillRect(0, 0, w, w);
    for (const [x, y] of [[0, 0], [t, 0], [0, t], [t, t]]) {
      g.fillStyle = '#1f4f9c';
      for (const [cx, cy] of [[x, y], [x + t, y], [x, y + t], [x + t, y + t]]) { g.beginPath(); g.arc(cx, cy, t * 0.3, 0, 7); g.fill(); }
      g.fillStyle = '#a8402c';
      for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; g.beginPath(); g.ellipse(x + t / 2 + Math.cos(a) * t * 0.17, y + t / 2 + Math.sin(a) * t * 0.17, t * 0.17, t * 0.08, a, 0, 7); g.fill(); }
      g.fillStyle = '#d9a441'; g.beginPath(); g.arc(x + t / 2, y + t / 2, t * 0.07, 0, 7); g.fill();
      g.fillStyle = '#d6ccb6'; g.fillRect(x, y, t, 1.5); g.fillRect(x, y, 1.5, t);
    }
  } },
};
const finishTex = {};
function finish(key) {
  if (!finishTex[key]) { const f = FINISH[key]; finishTex[key] = canvasTexture(f.size || 256, f.size || 256, f.draw); }
  return finishTex[key];
}

// Plan symbol shown on top of the wall under a window: light fill + two glass lines.
const windowTop = vertical => canvasTexture(64, 64, (g, w, h) => {
  g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#1b1b1b';
  for (const f of [0.3, 0.7]) vertical ? g.fillRect(f * w - 2, 0, 4, h) : g.fillRect(0, f * h - 2, w, 4);
}, false);

/* ============================================================= materials == */
const std = (color, roughness = 0.85, metalness = 0, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
const basic = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, ...extra });

const M = {
  wallSide: std(0xd4d4d4, 0.92), wallTop: basic(0x161616),     // white plaster, solid black cut
  plinth: std(0x505050, 0.9), ceiling: std(0x505050, 0.9), stepSide: std(0x6c6c6c, 0.9), stepTop: std(0xc9c9c9, 0.8),
  treadTop: std(0x9a9a9a, 0.7), treadSide: std(0x4a4a4a, 0.8),
  fabricDark: std(0x4a4a4a, 0.95), fabric: std(0x5f5f5f, 0.95),
  linen: std(0xf7f7f7, 0.9), linenGrey: std(0xdcdcdc, 0.9),
  woodDark: std(0x333333, 0.65), woodMid: std(0x7a7a7a, 0.7), woodLight: std(0xb2b2b2, 0.7),
  stone: std(0x1f1f1f, 0.3, 0.1), quartz: std(0xefefef, 0.3), cabinet: std(0xf1f1f1, 0.55),
  porcelain: std(0xffffff, 0.22), water: std(0xe1e1e1, 0.1),
  metal: std(0xc4c4c4, 0.35, 0.6), brass: std(0xa6a6a6, 0.3, 0.75),
  brassIn: std(0xa6a6a6, 0.3, 0.75, { side: THREE.DoubleSide }),
  mirror: std(0xe0e0e0, 0.08, 0.9), screen: std(0x0d0d0d, 0.2),
  glass: std(0xcfcfcf, 0.05, 0, { transparent: true, opacity: 0.38, depthWrite: false }),
  rug: std(0xcfcfcf, 1), rugBorder: std(0xb4b4b4, 1),
  leaf: std(0x7c7c7c, 0.9, 0, { flatShading: true }), pot: std(0x3c3c3c, 0.8),
  palmLeaf: std(0xa9a9a9, 0.9, 0, { flatShading: true, side: THREE.DoubleSide }), trunk: std(0x7a7a7a, 0.95),
  carBody: std(0xf3f3f3, 0.25, 0.3), carGlass: std(0x1c1c1c, 0.1, 0.5), tyre: std(0x151515, 0.9),
  door: std(0x2d2d2d, 0.6), pillar: std(0xd6d6d6, 0.8), granite: std(0x555555, 0.7),
  showerFloor: std(0xa8a8a8, 0.8), carpetDark: std(0x8c8c8c, 1), threshold: std(0xdadada, 0.5),
  ground: std(0xe6e6e6, 1), roofEdge: std(0x242424, 0.8), gable: std(0x2f2f2f, 0.7),
  arc: basic(0x777777, { depthWrite: false, side: THREE.DoubleSide }), outline: basic(0x000000, { depthWrite: false, side: THREE.DoubleSide }), dim: basic(0x3d3d3d, { side: THREE.DoubleSide }),
  cadWhite: basic(0xffffff, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
  cadBlack: basic(0x111111), cadLine: new THREE.LineBasicMaterial({ color: 0x111111 }),
};
// Roof kit: water tanks, solar panels (dark cells, light grid), evacuated tubes, soil, jali.
Object.assign(M, {
  tank: std(0x262626, 0.55), soil: std(0x575757, 1), pondWater: std(0x383838, 0.08, 0.3),
  tile: std(0x6e6e6e, 0.85, 0, { side: THREE.DoubleSide, map: canvasTexture(128, 128, (g, w, h) => {   // clay tiles: 1' courses, staggered joints
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.fillStyle = '#b4b4b4';
    for (let i = 0; i < 4; i++) { g.fillRect(0, i * h / 4, w, 4); for (let x = (i % 2) * w / 8; x < w; x += w / 4) g.fillRect(x, i * h / 4, 2, h / 4); }
  }) }),
  mesh: std(0x5a5a5a, 0.7, 0.3, { transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }),
  sand: std(0xffffff, 1, 0, { map: finish('sand') }), play: std(0x9a9a9a, 0.5),
  pv: std(0xffffff, 0.35, 0.2, { map: canvasTexture(120, 240, (g, w, h) => {
    g.fillStyle = '#1b1b1b'; g.fillRect(0, 0, w, h); g.fillStyle = '#5a5a5a';
    for (let i = 1; i < 6; i++) g.fillRect(i * w / 6 - 1, 0, 2, h);
    for (let i = 1; i < 12; i++) g.fillRect(0, i * h / 12 - 1, w, 2);
    g.strokeStyle = '#cfcfcf'; g.lineWidth = 6; g.strokeRect(0, 0, w, h);
  }) }),
  tubes: std(0xffffff, 0.3, 0.3, { map: canvasTexture(256, 64, (g, w, h) => {
    g.fillStyle = '#2b2b2b'; g.fillRect(0, 0, w, h); g.fillStyle = '#9a9a9a';
    for (let i = 0; i < 16; i++) g.fillRect(i * w / 16 + 3, 0, w / 16 - 6, h);
  }, false) }),
  jali: std(0x2e2e2e, 0.6, 0, { side: THREE.DoubleSide, alphaTest: 0.5, map: canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'destination-out';          // four-petal lattice: overlapping round cut-outs
    for (const [x, y] of [[w / 2, h / 2], [0, 0], [w, 0], [0, h], [w, h]]) { g.beginPath(); g.arc(x, y, w * 0.33, 0, 7); g.fill(); }
  }) }),
});
M.jali.map.repeat.set(4, 8);
M.jaliBox = [M.woodDark, M.woodDark, M.woodDark, M.woodDark, M.jali, M.jali];
M.walls = [M.wallSide, M.wallSide, M.wallTop, M.wallSide, M.wallSide, M.wallSide];
M.sillH = [M.wallSide, M.wallSide, basic(0xffffff, { map: windowTop(false) }), M.wallSide, M.wallSide, M.wallSide];
M.sillV = [M.wallSide, M.wallSide, basic(0xffffff, { map: windowTop(true) }), M.wallSide, M.wallSide, M.wallSide];
M.steps = [M.stepSide, M.stepSide, M.stepTop, M.stepSide, M.stepSide, M.stepSide];
M.treads = [M.treadSide, M.treadSide, M.treadTop, M.treadSide, M.treadSide, M.treadSide];
M.cadWalls = Array(6).fill(M.cadBlack);
M.cadSillH = [M.cadBlack, M.cadBlack, M.sillH[2], M.cadBlack, M.cadBlack, M.cadBlack];
M.cadSillV = [M.cadBlack, M.cadBlack, M.sillV[2], M.cadBlack, M.cadBlack, M.cadBlack];

// Optional palette a plan can ship (plan.js THEME): recolour shared materials, tint floor finishes (the tint multiplies
// over the grey texture) and paint a dado band. Plans without one stay grey.
const THEME = P.THEME || {};
for (const [k, hex] of Object.entries(THEME.colors || {})) M[k].color.setHex(hex);
const finishMat = (key, rough) => std(THEME.floors?.[key] ?? 0xffffff, rough, 0, { map: finish(key) });
if (THEME.dado) {
  const d = std(THEME.dado.color, 0.92);
  M.dado = [d, d, M.wallTop, d, d, d];
  M.dadoSillH = [d, d, M.sillH[2], d, d, d];
  M.dadoSillV = [d, d, M.sillV[2], d, d, d];
}

/* =================================================================== art == */
// Chettinad art for themed plans: kolam, wall paintings, elephant and peacock statues and reliefs.
Object.assign(M, {
  statue: std(0xf1ede4, 0.65), slate: std(0x6e7787, 0.8), gold: std(0xd4a640, 0.35, 0.7), caparison: std(0xa8232b, 0.8),
  peacockBlue: std(0x1a5bb5, 0.45, 0.1), peacockGreen: std(0x2f8f5b, 0.6, 0, { side: THREE.DoubleSide }),
  fanBack: std(0x1f6b4a, 0.75, 0, { side: THREE.DoubleSide }),
  kolam: std(0xffffff, 0.9, 0, { alphaTest: 0.5, map: canvasTexture(256, 256, (g, w) => {   // white lines on a red-oxide round
    g.fillStyle = '#8e3424'; g.beginPath(); g.arc(w / 2, w / 2, w / 2, 0, 7); g.fill();
    drawKolam(g, w, '#ffffff');
  }, false) }),
});

// Pulli kolam: a 5 × 5 dot grid, a diamond round every other dot, eight petals round the centre, a ring to close it.
function drawKolam(g, s, ink) {
  const n = 5, d = s / (n + 1), c = s / 2;
  g.strokeStyle = g.fillStyle = ink; g.lineWidth = s / 80; g.lineCap = g.lineJoin = 'round';
  for (let i = 1; i <= n; i++) for (let j = 1; j <= n; j++) {
    const x = i * d, y = j * d;
    g.beginPath(); g.arc(x, y, s / 110, 0, 7); g.fill();
    if ((i + j) % 2) continue;
    g.beginPath(); g.moveTo(x, y - d * 0.7); g.lineTo(x + d * 0.7, y); g.lineTo(x, y + d * 0.7); g.lineTo(x - d * 0.7, y); g.closePath(); g.stroke();
  }
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; g.beginPath(); g.ellipse(c + Math.cos(a) * d * 1.55, c + Math.sin(a) * d * 1.55, d * 0.85, d * 0.38, a, 0, 7); g.stroke(); }
  g.beginPath(); g.arc(c, c, c - g.lineWidth, 0, 7); g.stroke();
}
const frameBand = (g, W, H, color, k = 0.06) => {
  const b = Math.min(W, H) * k;
  g.fillStyle = color; g.fillRect(0, 0, W, b); g.fillRect(0, H - b, W, b); g.fillRect(0, 0, b, H); g.fillRect(W - b, 0, b, H);
  return b;
};
// Elephant in profile, feet at (x, y), facing dir (±1); s = body length in px (drawn in a 100-unit box).
function drawElephant2D(g, x, y, s, dir) {
  g.save(); g.translate(x, y); g.scale(dir * s / 100, s / 100);
  g.fillStyle = g.strokeStyle = '#5d6b80'; g.lineCap = 'round';
  g.beginPath(); g.ellipse(0, -40, 42, 25, 0, 0, 7); g.fill();                                  // body
  for (const lx of [-28, -12, 14, 28]) g.fillRect(lx - 6, -30, 12, 30);                          // legs
  g.beginPath(); g.ellipse(42, -48, 17, 18, 0, 0, 7); g.fill();                                  // head
  g.lineWidth = 9; g.beginPath(); g.moveTo(54, -42); g.quadraticCurveTo(66, -20, 58, -6); g.quadraticCurveTo(54, 0, 62, -4); g.stroke();   // trunk
  g.fillStyle = '#4b576a'; g.beginPath(); g.ellipse(34, -48, 9, 13, 0, 0, 7); g.fill();           // ear
  g.strokeStyle = '#f4efe2'; g.lineWidth = 3; g.beginPath(); g.moveTo(52, -34); g.quadraticCurveTo(60, -28, 64, -32); g.stroke();   // tusk
  g.fillStyle = '#a8232b'; g.fillRect(-22, -66, 40, 32);                                         // caparison
  g.fillStyle = '#d4a640'; g.fillRect(-22, -36, 40, 4);
  for (let i = -19; i < 18; i += 6) { g.beginPath(); g.arc(i, -30, 2, 0, 7); g.fill(); }        // gold fringe
  g.beginPath(); g.ellipse(48, -56, 5, 9, 0, 0, 7); g.fill();                                    // forehead plate
  g.restore();
}
// Peacock displaying, feet at (x, y), fan of radius s raised behind it.
function drawPeacock2D(g, x, y, s) {
  g.save(); g.translate(x, y);
  const cy = -s * 0.45;
  g.fillStyle = '#1f6b4a'; g.beginPath(); g.moveTo(0, cy); g.arc(0, cy, s, Math.PI * 1.05, Math.PI * 1.95); g.closePath(); g.fill();
  for (let i = 0; i <= 14; i++) {
    const a = Math.PI * (1.08 + i * 0.84 / 14), ex = Math.cos(a) * s * 0.86, ey = cy + Math.sin(a) * s * 0.86;
    g.strokeStyle = '#2f8f5b'; g.lineWidth = s / 40; g.beginPath(); g.moveTo(0, cy); g.lineTo(Math.cos(a) * s * 0.95, cy + Math.sin(a) * s * 0.95); g.stroke();
    for (const [r, col] of [[0.09, '#d4a640'], [0.06, '#1a5bb5'], [0.025, '#0d1b3a']]) { g.fillStyle = col; g.beginPath(); g.arc(ex, ey, s * r, 0, 7); g.fill(); }
  }
  g.fillStyle = '#1a5bb5';
  g.beginPath(); g.ellipse(0, cy + s * 0.05, s * 0.16, s * 0.24, 0, 0, 7); g.fill();               // body
  g.beginPath(); g.ellipse(s * 0.05, cy - s * 0.3, s * 0.05, s * 0.16, 0.15, 0, 7); g.fill();       // neck
  g.beginPath(); g.arc(s * 0.08, cy - s * 0.46, s * 0.06, 0, 7); g.fill();                          // head
  g.fillStyle = '#d4a640';
  for (const dx of [-0.03, 0.02, 0.07]) { g.beginPath(); g.arc(s * (0.08 + dx), cy - s * 0.58, s * 0.015, 0, 7); g.fill(); }   // crest
  g.beginPath(); g.moveTo(s * 0.13, cy - s * 0.47); g.lineTo(s * 0.2, cy - s * 0.44); g.lineTo(s * 0.13, cy - s * 0.42); g.fill();   // beak
  g.strokeStyle = '#8a7a5a'; g.lineWidth = s / 60;
  for (const dx of [-0.05, 0.05]) { g.beginPath(); g.moveTo(s * dx, cy + s * 0.25); g.lineTo(s * dx, 0); g.stroke(); }   // legs
  g.restore();
}
// Wall paintings, drawn to the mural's own proportions.
const ART = {
  kolam(g, W, H) {                                     // white kolam on red oxide
    g.fillStyle = '#9c3a26'; g.fillRect(0, 0, W, H);
    const b = frameBand(g, W, H, '#1f4f9c'), s = Math.min(W, H) - 4 * b;
    g.save(); g.translate((W - s) / 2, (H - s) / 2); drawKolam(g, s, '#f6f1e4'); g.restore();
  },
  tanjore(g, W, H) {                                   // gold arch on deep red, gems, a brass lamp on a lotus (no figure)
    g.fillStyle = '#1f6b3a'; g.fillRect(0, 0, W, H);
    const b = Math.min(W, H) * 0.1, aw = W - 2 * b, top = b + aw / 2, i = b * 0.6;
    const arch = (inset, color) => {
      g.fillStyle = color; g.beginPath(); g.moveTo(b + inset, H - b - inset); g.lineTo(b + inset, top);
      g.arc(W / 2, top, aw / 2 - inset, Math.PI, 0); g.lineTo(W - b - inset, H - b - inset); g.closePath(); g.fill();
    };
    arch(0, '#d4a640'); arch(i, '#8e1c1c');
    for (let k = 0; k <= 12; k++) {
      const a = Math.PI + k * Math.PI / 12;
      g.fillStyle = k % 2 ? '#2f8f5b' : '#c0262d';
      g.beginPath(); g.arc(W / 2 + Math.cos(a) * (aw / 2 - i / 2), top + Math.sin(a) * (aw / 2 - i / 2), i * 0.3, 0, 7); g.fill();
    }
    const cx = W / 2, by = H - b - i * 1.6, u = aw / 10;
    g.fillStyle = '#e58fa6';
    for (let k = -2; k <= 2; k++) { g.beginPath(); g.ellipse(cx + k * u * 0.8, by, u * 0.5, u * 1.1, k * 0.35, 0, 7); g.fill(); }
    g.fillStyle = '#d4a640'; g.fillRect(cx - u * 0.25, by - u * 5, u * 0.5, u * 4.5);
    g.beginPath(); g.ellipse(cx, by - u * 0.6, u * 1.6, u * 0.5, 0, 0, 7); g.fill();
    g.beginPath(); g.ellipse(cx, by - u * 5, u * 1.3, u * 0.45, 0, 0, Math.PI); g.fill();
    g.fillStyle = '#ffb02e'; g.beginPath(); g.ellipse(cx, by - u * 5.8, u * 0.3, u * 0.7, 0, 0, 7); g.fill();
  },
  chettinad(g, W, H) {                                 // lime fresco: blue scalloped border, medallion, vines
    g.fillStyle = '#f3ecd9'; g.fillRect(0, 0, W, H);
    const b = frameBand(g, W, H, '#1f4f9c', 0.08), cx = W / 2, cy = H / 2, r = Math.min(W, H) * 0.28;
    g.fillStyle = '#f3ecd9';
    for (let x = b; x < W - b; x += b) { g.beginPath(); g.arc(x + b / 2, b, b / 2, 0, Math.PI); g.fill(); g.beginPath(); g.arc(x + b / 2, H - b, b / 2, Math.PI, 0); g.fill(); }
    g.fillStyle = '#1f4f9c'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    g.fillStyle = '#a8402c';
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; g.beginPath(); g.ellipse(cx + Math.cos(a) * r * 0.55, cy + Math.sin(a) * r * 0.55, r * 0.38, r * 0.16, a, 0, 7); g.fill(); }
    g.fillStyle = '#d9a441'; g.beginPath(); g.arc(cx, cy, r * 0.22, 0, 7); g.fill();
    for (const sx of [-1, 1]) {
      const vx = cx + sx * r * 1.6;
      g.strokeStyle = '#3f7d3a'; g.lineWidth = r / 12;
      g.beginPath(); g.moveTo(vx, cy + r); g.bezierCurveTo(vx + sx * r * 0.5, cy + r * 0.3, vx - sx * r * 0.5, cy - r * 0.3, vx, cy - r); g.stroke();
      for (const k of [-0.7, 0, 0.7]) {
        g.fillStyle = '#3f7d3a'; g.beginPath(); g.ellipse(vx + sx * r * 0.25, cy + k * r, r * 0.2, r * 0.08, sx * 0.6, 0, 7); g.fill();
        g.fillStyle = '#c0262d'; g.beginPath(); g.arc(vx - sx * r * 0.15, cy + k * r - r * 0.2, r * 0.1, 0, 7); g.fill();
      }
    }
  },
  peacock(g, W, H) {
    g.fillStyle = '#f1e6c8'; g.fillRect(0, 0, W, H);
    const b = frameBand(g, W, H, '#1f4f9c');
    drawPeacock2D(g, W / 2, H - b * 1.6, Math.min(W * 0.4, H * 0.62));
  },
  elephant(g, W, H) {                                  // a procession, as many as the width takes
    g.fillStyle = '#e9dcc0'; g.fillRect(0, 0, W, H);
    const b = frameBand(g, W, H, '#a8232b'), n = Math.max(1, Math.round(W / H * 0.9));
    const s = Math.min((W - 2 * b) / n * 0.62, (H - 2 * b) * 0.85);
    for (let i = 0; i < n; i++) drawElephant2D(g, b + (i + 0.5) * (W - 2 * b) / n - s * 0.08, H - b * 1.4, s, 1);
  },
};
const muralMat = (art, w, h) => cached(`mural|${art}|${w}|${h}`, () =>
  std(0xffffff, 0.8, 0, { map: canvasTexture(Math.round(w * 96), Math.round(h * 96), ART[art], false) }));

/* ============================================================== geometry == */
const geoCache = new Map();
const cached = (key, make) => { if (!geoCache.has(key)) geoCache.set(key, make()); return geoCache.get(key); };
const boxGeo = (w, h, d) => cached(`b${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0));
const rboxGeo = (w, h, d, r) => cached(`r${w}|${h}|${d}|${r}`, () => {
  const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01)).translate(0, h / 2, 0);
  g.userData.outline = boxGeo(w, h, d);   // CAD mode draws the crisp box outline instead of the rounded facets
  return g;
});
const cylGeo = (rt, rb, h, seg = 24) => cached(`c${rt}|${rb}|${h}|${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg).translate(0, h / 2, 0));
const BOX6 = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);        // base at y = 0, one draw group per face
// The same box with its faces in two draw groups, the four sides + bottom (material 0) and the top (material 2):
// walls, steps and treads differ only on top, so each costs 2 draw calls instead of 6.
const UNIT_BOX = BOX6.clone();
UNIT_BOX.setIndex([0, 1, 3, 4, 5, 2].flatMap(f => [...BOX6.index.array.slice(f * 6, f * 6 + 6)]));
UNIT_BOX.clearGroups(); UNIT_BOX.addGroup(0, 30, 0); UNIT_BOX.addGroup(30, 6, 2);
// A slab whose soffit (material 1) is the ceiling of the floor below; the rest is material 0.
const SLAB_BOX = BOX6.clone();
SLAB_BOX.setIndex([0, 1, 2, 4, 5, 3].flatMap(f => [...BOX6.index.array.slice(f * 6, f * 6 + 6)]));
SLAB_BOX.clearGroups(); SLAB_BOX.addGroup(0, 30, 0); SLAB_BOX.addGroup(30, 6, 1);
const UNIT_CYL = new THREE.CylinderGeometry(1, 1, 1, 20).translate(0, 0.5, 0);

function add(g, geo, mat, x = 0, y = 0, z = 0, ry = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.rotation.y = ry;
  m.castShadow = m.receiveShadow = true;
  g.add(m); return m;
}
const addMesh = add;
const box = (g, w, h, d, x, y, z, mat, ry) => add(g, boxGeo(w, h, d), mat, x, y, z, ry);
const rbox = (g, w, h, d, r, x, y, z, mat, ry) => add(g, rboxGeo(w, h, d, r), mat, x, y, z, ry);
const cyl = (g, rt, rb, h, x, y, z, mat, seg) => add(g, cylGeo(rt, rb, h, seg), mat, x, y, z);
const ellipse = (g, rx, rz, h, x, y, z, mat, taper = 1) => { const m = add(g, cylGeo(1, taper, h, 40), mat, x, y, z); m.scale.set(rx, 1, rz); return m; };

// Tall pieces are trimmed to the wall-cut height, like a real plan section.
const CUTS = LEVELS.map(() => []);   // one list per storey
let cutLevel = 0;                  // storey the builders are adding to
function tall(g, w, h, d, x, y0, z, mat, geo = UNIT_BOX) {
  const m = add(g, geo, mat, x, y0, z);
  m.scale.set(w, h, d);
  CUTS[cutLevel].push({ m, y0, y1: y0 + h });
  return m;
}

// Flat quad at height h with world-aligned UVs (tile = feet per texture repeat).
function flatQuad(x0, y0, x1, y1, h, tile = 1) {
  const g = new THREE.BufferGeometry();
  const [X0, X1, Z0, Z1] = [wx(x0), wx(x1), wz(y0), wz(y1)];
  g.setAttribute('position', new THREE.Float32BufferAttribute([X0, h, Z0, X0, h, Z1, X1, h, Z1, X1, h, Z0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([x0 / tile, -y0 / tile, x0 / tile, -y1 / tile, x1 / tile, -y1 / tile, x1 / tile, -y0 / tile], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

// Flat strip along a polyline of world [x, z] points (for arcs, dimension lines).
function stripGeo(pts, width, h) {
  const pos = [], idx = [];
  pts.forEach(([x, z], i) => {
    const [ax, az] = pts[Math.max(0, i - 1)], [bx, bz] = pts[Math.min(pts.length - 1, i + 1)];
    const len = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / len * width / 2, nz = (bx - ax) / len * width / 2;
    pos.push(x + nx, h, z + nz, x - nx, h, z - nz);
    if (i) idx.push(2 * i - 2, 2 * i, 2 * i - 1, 2 * i - 1, 2 * i, 2 * i + 1);   // wound to face up
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}
const arcPts = (cx, cz, r, a0, a1, n = 20) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]; });

/* ================================================================ labels == */
const PX = 96;   // canvas pixels per foot of label
function textMesh(lines, { opacity = 1, bg = null } = {}) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  const fonts = lines.map(l => `${l.weight || 700} ${l.size * PX}px ${l.mono ? '"JetBrains Mono", ui-monospace, monospace' : '"Plus Jakarta Sans", system-ui, sans-serif'}`);
  const spacing = lines.map(l => (l.track ?? (l.mono ? 0 : 0.07)) * l.size * PX);
  const widths = lines.map((l, i) => { g.font = fonts[i]; g.letterSpacing = `${spacing[i]}px`; return g.measureText(l.text).width; });
  const pad = 0.18 * PX, gap = 0.16 * PX;
  const H = lines.reduce((s, l) => s + l.size * PX * 1.12, 0) + gap * (lines.length - 1) + pad * 2;
  c.width = Math.ceil(Math.max(...widths) + pad * 2); c.height = Math.ceil(H);
  if (bg) { g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, c.width, c.height, pad); g.fill(); }
  g.textAlign = 'center'; g.textBaseline = 'top';
  let y = pad;
  lines.forEach((l, i) => {
    g.font = fonts[i]; g.letterSpacing = `${spacing[i]}px`; g.fillStyle = l.color || '#111';
    g.fillText(l.text, c.width / 2 + spacing[i] / 2, y);
    y += l.size * PX * 1.12 + gap;
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(c.width / PX, c.height / PX).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity }));
  m.userData.keep = true; m.renderOrder = 2;
  return m;
}

/* ============================================================ furniture == */
// Local frame: footprint centred on the origin, floor at y = 0, front faces +z.
function chair(g, x, z, ry) {
  const c = new THREE.Group(); c.position.set(x, 0, z); c.rotation.y = ry; g.add(c);
  rbox(c, 1.5, 0.22, 1.5, 0.08, 0, 1.45, 0.05, M.fabric);
  rbox(c, 1.5, 1.45, 0.22, 0.08, 0, 1.55, -0.62, M.fabric);
  for (const sx of [-0.62, 0.62]) for (const sz of [-0.6, 0.62]) box(c, 0.12, 1.45, 0.12, sx, 0, sz, M.woodDark);
}
function stool(g, x, z) {
  cyl(g, 0.55, 0.55, 0.06, x, 0, z, M.metal);
  cyl(g, 0.07, 0.07, 2.25, x, 0, z, M.metal);
  cyl(g, 0.6, 0.6, 0.18, x, 2.25, z, M.fabricDark);
}
function burners(g, x, y, z) { for (const dx of [-0.5, 0.5]) for (const dz of [-0.36, 0.36]) cyl(g, 0.26, 0.26, 0.015, x + dx, y, z + dz, M.metal, 18); }

// Elephant in profile along x, facing f (±1), feet at y = 0: raised trunk, tusks, red caparison, gold forehead plate.
// Mirrored by f in the geometry itself, never by a negative scale (the merge bakes matrices and would turn it inside out).
function elephantFig(g, f, mat) {
  const sph = cached('sph', () => new THREE.SphereGeometry(1, 20, 14));
  const blob = (x, y, z, rx, ry, rz, m = mat) => add(g, sph, m, x * f, y, z).scale.set(rx, ry, rz);
  blob(0, 2.0, 0, 1.5, 1.0, 0.85);                                          // body
  blob(1.45, 2.35, 0, 0.62, 0.66, 0.6);                                     // head
  for (const s of [-1, 1]) blob(1.1, 2.4, s * 0.62, 0.45, 0.62, 0.08);      // ears
  for (const x of [-0.95, 0.95]) for (const s of [-1, 1]) cyl(g, 0.3, 0.27, 1.45, x * f, 0, s * 0.45, mat, 14);
  add(g, cached('trunk' + f, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(
    [[1.9, 2.25], [2.15, 1.7], [2.2, 1.1], [2.4, 0.8], [2.65, 1.1]].map(([x, y]) => new THREE.Vector3(x * f, y, 0))), 24, 0.15, 10)), mat);
  for (const s of [-1, 1]) add(g, cached('tusk' + f, () => new THREE.ConeGeometry(0.07, 0.65, 10).rotateZ(-f * 1.9)), M.statue, 1.95 * f, 1.85, s * 0.24);
  box(g, 1.5, 1.15, 1.78, -0.1 * f, 1.9, 0, M.caparison);                   // caparison over the back
  box(g, 1.6, 0.14, 1.84, -0.1 * f, 1.85, 0, M.gold);                       // its gold fringe
  blob(2.02, 2.3, 0, 0.07, 0.5, 0.32, M.gold);                              // nettipattam
  cyl(g, 0.05, 0.05, 0.8, -1.5 * f, 1.3, 0, mat, 8);                        // tail
}
// Peacock in profile along x, facing f, feet at y = 0, its fan raised behind it (fan back at z = -0.3).
function peacockFig(g, f) {
  const cx = -0.15, cy = 1.25, R = 2.2, sph = cached('sph', () => new THREE.SphereGeometry(1, 20, 14));
  add(g, cached('fan', () => new THREE.CircleGeometry(R, 40, 12 * DEG, 156 * DEG)), M.fanBack, cx * f, cy, -0.3);
  const feather = cached('feather', () => new THREE.BoxGeometry(0.14, R - 0.1, 0.04).translate(0, (R - 0.1) / 2, 0));
  const disc = cached('disc', () => new THREE.CylinderGeometry(1, 1, 0.03, 18).rotateX(Math.PI / 2));
  for (let i = 0; i < 15; i++) {
    const a = (14 + i * 152 / 14) * DEG, x = cx * f + Math.cos(a) * (R - 0.25), y = cy + Math.sin(a) * (R - 0.25);
    add(g, feather, M.peacockGreen, cx * f, cy, -0.25).rotation.z = a - Math.PI / 2;
    for (const [r, m, z] of [[0.2, M.gold, -0.22], [0.12, M.peacockBlue, -0.2], [0.05, M.screen, -0.18]]) add(g, disc, m, x, y, z).scale.set(r, r, 1);
  }
  add(g, sph, M.peacockBlue, 0.05 * f, 1.15, 0).scale.set(0.6, 0.42, 0.35);                         // body
  add(g, cached('neck', () => new THREE.CylinderGeometry(0.1, 0.14, 0.85, 12)), M.peacockBlue, 0.42 * f, 1.85, 0).rotation.z = -0.35 * f;
  add(g, sph, M.peacockBlue, 0.6 * f, 2.3, 0).scale.setScalar(0.16);                                // head
  add(g, cached('beak' + f, () => new THREE.ConeGeometry(0.05, 0.22, 8).rotateZ(-f * Math.PI / 2)), M.gold, 0.8 * f, 2.27, 0);
  for (const dx of [-0.06, 0, 0.06]) {                                                               // crest
    cyl(g, 0.012, 0.012, 0.22, (0.58 + dx) * f, 2.42, 0, M.gold, 6);
    add(g, sph, M.gold, (0.58 + dx) * f, 2.66, 0).scale.setScalar(0.04);
  }
  for (const s of [-1, 1]) cyl(g, 0.035, 0.035, 0.8, 0.05 * f, 0, s * 0.1, M.metal, 6);              // legs
}

const F = {
  bed(g, { w = 6.5, l = 7.25 }) {
    const hb = 0.35, dl = (l - hb) * 0.6;
    rbox(g, w, 0.95, l - hb, 0.12, 0, 0, hb / 2, M.woodDark);
    rbox(g, w - 0.25, 0.7, l - hb - 0.25, 0.22, 0, 0.9, hb / 2, M.linen);
    rbox(g, w - 0.02, 0.22, dl, 0.1, 0, 1.45, l / 2 - dl / 2 - 0.02, M.linenGrey);
    for (const s of [-1, 1]) rbox(g, w * 0.4, 0.34, 1.25, 0.16, s * w * 0.23, 1.5, -l / 2 + hb + 0.95, M.linen);
    rbox(g, w + 0.5, 3.6, hb, 0.08, 0, 0, -l / 2 + hb / 2, M.fabricDark);
    for (const s of [-1, 1]) {
      const x = s * (w / 2 + 0.3 + 0.7), z = -l / 2 + 0.95;
      rbox(g, 1.4, 1.9, 1.4, 0.06, x, 0, z, M.woodDark);
      cyl(g, 0.12, 0.2, 0.5, x, 1.9, z, M.brass);
      cyl(g, 0.3, 0.42, 0.55, x, 2.35, z, M.linen);
    }
  },
  sofa(g, { w = 8, d = 3.2, arms = 'LR' }) {
    const aw = 0.55, L = arms.includes('L'), R = arms.includes('R');
    const seatW = w - (L ? aw : 0) - (R ? aw : 0), x0 = -w / 2 + (L ? aw : 0);
    rbox(g, w, 1.0, d, 0.12, 0, 0.25, 0, M.fabricDark);
    rbox(g, w, 1.55, 0.75, 0.15, 0, 0.25, -d / 2 + 0.375, M.fabricDark);
    if (L) rbox(g, aw, 1.05, d, 0.12, -w / 2 + aw / 2, 0.25, 0, M.fabricDark);
    if (R) rbox(g, aw, 1.05, d, 0.12, w / 2 - aw / 2, 0.25, 0, M.fabricDark);
    const n = Math.max(1, Math.round(seatW / 2.6)), cw = seatW / n;
    for (let i = 0; i < n; i++) {
      const x = x0 + cw * (i + 0.5);
      rbox(g, cw - 0.08, 0.45, d - 0.85, 0.18, x, 1.2, 0.375, M.fabric);
      rbox(g, cw - 0.12, 1.2, 0.5, 0.2, x, 1.35, -d / 2 + 0.95, M.fabric);
    }
    for (const s of [L ? -1 : 0, R ? 1 : 0].filter(Boolean)) {
      const p = rbox(g, 1.1, 1.1, 0.35, 0.15, x0 + (s > 0 ? seatW - 0.8 : 0.8), 1.55, -d / 2 + 1.35, M.linen);
      p.rotation.z = s * 0.25;
    }
  },
  armchair(g) { F.sofa(g, { w: 2.7, d: 2.7 }); },
  recliner(g) {
    F.sofa(g, { w: 2.9, d: 3.3 });
    rbox(g, 2.0, 0.35, 1.2, 0.12, 0, 0.95, 2.1, M.fabricDark);
  },
  roundTable(g, { r = 1.5, h = 1.3 }) {
    cyl(g, r * 0.45, r * 0.5, 0.08, 0, 0, 0, M.woodDark, 32);
    cyl(g, 0.15, 0.2, h - 0.12, 0, 0, 0, M.woodDark);
    cyl(g, r, r, 0.12, 0, h - 0.12, 0, M.quartz, 40);
  },
  coffeeTable(g, { w = 4, d = 2, h = 1.3 }) {
    rbox(g, w, 0.14, d, 0.05, 0, h - 0.14, 0, M.woodDark);
    rbox(g, w - 0.3, 0.1, d - 0.3, 0.04, 0, 0.3, 0, M.woodMid);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.15, h - 0.14, 0.15, sx * (w / 2 - 0.2), 0, sz * (d / 2 - 0.2), M.woodDark);
  },
  rug(g, { w, d }) {
    const a = box(g, w, 0.025, d, 0, 0.005, 0, M.rugBorder), b = box(g, w - 0.5, 0.03, d - 0.5, 0, 0.005, 0, M.rug);
    for (const m of [a, b]) { m.castShadow = false; m.userData.rug = true; }
  },
  tvUnit(g, { w = 7 }) {
    rbox(g, w, 1.5, 1.5, 0.05, 0, 0.2, 0, M.woodDark);
    tall(g, w * 0.72, 2.9, 0.12, 0, 3.0, -0.62, M.screen);
  },
  wardrobe(g, { len, d = 2, h = 7.5 }) {
    tall(g, len, h, d, 0, 0, 0, M.woodDark);
    const n = Math.max(2, Math.round(len / 2.2));
    for (let i = 1; i < n; i++) tall(g, 0.05, h - 0.4, 0.05, -len / 2 + i * len / n, 0.2, d / 2 + 0.02, M.linenGrey);
  },
  counter(g, { len, d = 2, sink = [], hob = [], upper = false }) {
    box(g, len, 2.8, d - 0.12, 0, 0, -0.06, M.cabinet);
    box(g, len, 0.14, d, 0, 2.8, 0, M.stone);
    for (const s of sink) { box(g, 1.9, 0.02, 1.3, s, 2.94, 0.08, M.metal); cyl(g, 0.05, 0.05, 1.0, s, 2.94, -d / 2 + 0.25, M.metal); }
    for (const h of hob) {
      box(g, 2.1, 0.02, 1.6, h, 2.94, 0.05, M.screen); burners(g, h, 2.96, 0.05);
      tall(g, 2.6, 1.8, 1.8, h, 5.4, -d / 2 + 0.9, M.metal);
    }
    if (upper) tall(g, len, 2.3, 1.1, 0, 5.2, -d / 2 + 0.55, M.cabinet);
  },
  island(g, { w = 9, d = 3.6, stools = 4 }) {
    box(g, w, 2.8, d - 1.0, 0, 0, -0.5, M.cabinet);
    box(g, w + 0.1, 0.15, d, 0, 2.8, 0, M.stone);
    box(g, 2.4, 0.02, 1.4, -w * 0.22, 2.96, -0.5, M.screen); burners(g, -w * 0.22, 2.98, -0.5);
    box(g, 1.5, 0.02, 1.1, w * 0.28, 2.96, -0.5, M.metal);
    for (let i = 0; i < stools; i++) stool(g, -w / 2 + w / stools * (i + 0.5), d / 2 + 0.95);
  },
  diningTable(g, { len = 8.5, wid = 3.8 }) {
    rbox(g, len, 0.16, wid, 0.06, 0, 2.3, 0, M.woodDark);
    for (const s of [-1, 1]) box(g, 0.35, 2.3, wid - 0.9, s * (len / 2 - 1.2), 0, 0, M.woodDark);
    for (const x of [-len / 3, 0, len / 3]) { chair(g, x, wid / 2 + 0.55, Math.PI); chair(g, x, -wid / 2 - 0.55, 0); }
    chair(g, len / 2 + 0.6, 0, -Math.PI / 2); chair(g, -len / 2 - 0.6, 0, Math.PI / 2);
    for (const x of [-len / 4, len / 4]) tall(g, 0.9, 0.7, 0.9, x, 6.2, 0, M.linen, UNIT_CYL);   // pendants
  },
  sideboard(g, { w = 6, d = 1.5 }) {
    rbox(g, w, 2.9, d, 0.05, 0, 0.2, 0, M.woodDark);
    box(g, w, 0.08, d, 0, 3.1, 0, M.quartz);
    cyl(g, 0.3, 0.22, 1.0, -w / 3, 3.18, 0, M.porcelain);
  },
  bookshelf(g, { w = 6, d = 1.4 }) {
    tall(g, w, 7, d, 0, 0, 0, M.woodMid);
    for (let i = 1; i < 3; i++) tall(g, 0.06, 6.8, 0.06, -w / 2 + i * w / 3, 0.1, d / 2 + 0.02, M.woodDark);
  },
  desk(g, { w = 5, d = 2.2, monitors = 1 }) {
    box(g, w, 0.12, d, 0, 2.4, 0, M.woodLight);
    for (const s of [-1, 1]) box(g, 0.12, 2.4, d - 0.2, s * (w / 2 - 0.12), 0, 0, M.woodDark);
    for (let i = 0; i < monitors; i++) {
      const x = monitors === 1 ? 0 : (i - (monitors - 1) / 2) * 2.0;
      box(g, 1.9, 1.15, 0.08, x, 3.0, -d / 2 + 0.45, M.screen);
      box(g, 0.12, 0.5, 0.12, x, 2.52, -d / 2 + 0.5, M.metal);
    }
    cyl(g, 0.9, 0.9, 0.08, 0, 0, d / 2 + 1.0, M.metal, 5);
    cyl(g, 0.08, 0.08, 1.4, 0, 0, d / 2 + 1.0, M.metal);
    rbox(g, 1.6, 0.3, 1.6, 0.1, 0, 1.4, d / 2 + 1.0, M.fabricDark);
    rbox(g, 1.5, 1.7, 0.25, 0.1, 0, 1.7, d / 2 + 1.75, M.fabricDark);
  },
  screenWall(g, { w = 10 }) {
    rbox(g, w, 1.6, 1.5, 0.05, 0, 0, 0, M.woodDark);
    tall(g, w * 0.9, 5.0, 0.12, 0, 2.2, -0.62, M.screen);
    for (const s of [-1, 1]) rbox(g, 1.1, 4.0, 1.1, 0.08, s * (w / 2 + 0.7), 0, -0.1, M.woodDark);
  },
  riser(g, { w, d, h = 0.6 }) { box(g, w, h, d, 0, 0, 0, M.carpetDark).castShadow = false; },
  foosball(g) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.3, 2.0, 0.3, sx * 1.9, 0, sz * 0.95, M.woodDark);
    box(g, 4.6, 0.9, 2.5, 0, 2.0, 0, M.woodDark);
    box(g, 4.2, 0.02, 2.1, 0, 2.91, 0, M.linenGrey);
    for (let i = 0; i < 8; i++) box(g, 0.06, 0.06, 3.4, -1.75 + i * 0.5, 2.75, 0, M.metal);
  },
  tub(g, { l = 5.6, w = 2.7 }) {
    ellipse(g, l / 2, w / 2, 1.9, 0, 0, 0, M.porcelain, 0.88);
    ellipse(g, l / 2 - 0.25, w / 2 - 0.25, 0.02, 0, 1.9, 0, M.water);
    cyl(g, 0.06, 0.06, 2.9, l / 2 + 0.4, 0, 0, M.metal);
    box(g, 0.5, 0.08, 0.1, l / 2 + 0.2, 2.85, 0, M.metal);
  },
  wc(g) {
    rbox(g, 1.5, 1.3, 0.55, 0.08, 0, 0, -0.9, M.porcelain);
    ellipse(g, 0.62, 0.85, 1.3, 0, 0, 0.1, M.porcelain, 0.8);
    ellipse(g, 0.64, 0.87, 0.06, 0, 1.3, 0.1, M.linenGrey);
  },
  urinal(g) { rbox(g, 1.2, 1.8, 1.0, 0.3, 0, 1.1, 0, M.porcelain); },   // wall-hung, rim at 2' (wall behind, -z)
  vanity(g, { w = 4.3, d = 1.85, basins = 2 }) {
    rbox(g, w, 2.0, d - 0.1, 0.04, 0, 0.7, -0.05, M.woodDark);
    box(g, w, 0.14, d, 0, 2.7, 0, M.quartz);
    const xs = basins === 2 ? [-w / 4, w / 4] : [0];
    for (const x of xs) {
      ellipse(g, 0.75, 0.55, 0.5, x, 2.84, 0.1, M.porcelain, 0.7);
      cyl(g, 0.04, 0.04, 0.8, x, 2.84, -d / 2 + 0.2, M.metal);
      tall(g, 1.55, 2.6, 0.08, x, 4.0, -d / 2 + 0.04, M.mirror);      // one mirror per basin
    }
  },
  basinCounter(g, { w = 3.2 }) { F.vanity(g, { w, d: 1.7, basins: 1 }); },
  shower(g, { w, d, glass = [] }) {
    box(g, w, 0.04, d, 0, 0, 0, M.showerFloor).castShadow = false;
    box(g, 0.5, 0.012, 0.5, 0, 0.04, d * 0.2, M.metal);
    box(g, 0.4, 0.4, 0.1, 0, 3.6, -d / 2 + 0.05, M.metal);
    tall(g, 0.45, 0.06, 0.45, 0, 7.4, -d / 2 + 1.2, M.metal, UNIT_CYL);
    if (glass.includes('left')) tall(g, 0.06, 6.8, d, -w / 2, 0.04, 0, M.glass);
    if (glass.includes('right')) tall(g, 0.06, 6.8, d, w / 2, 0.04, 0, M.glass);
    if (glass.includes('front')) tall(g, w * 0.55, 6.8, 0.06, -w * 0.225, 0.04, d / 2, M.glass);
  },
  partition(g, { len, h = 7 }) { tall(g, 0.25, h, len, 0, -0.02, 0, M.walls).userData.cad = M.cadWalls; },
  washer(g, { dryer = false }) {
    rbox(g, 2.1, 2.8, 2.1, 0.1, 0, 0, 0, M.porcelain);
    cyl(g, 0.75, 0.75, 0.012, 0, 2.8, 0, dryer ? M.linenGrey : M.metal, 32);
    const door = add(g, cylGeo(0.7, 0.7, 0.08, 32), M.screen, 0, 1.3, 1.05); door.rotation.x = Math.PI / 2;
  },
  dryingRack(g, { w = 4.5 }) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.08, 3.2, 0.08, sx * (w / 2 - 0.1), 0, sz * 0.9, M.metal);
    for (let i = 0; i < 6; i++) box(g, w, 0.05, 0.05, 0, 3.15, -0.9 + i * 0.36, M.metal);
  },
  shelves(g, { len, d = 1.5 }) { tall(g, len, 7, d, 0, 0, 0, M.woodLight); },
  racks(g, { len, d = 1.5 }) {
    tall(g, len, 7, d, 0, 0, 0, M.woodMid);
    for (let i = 1; i < Math.round(len / 3); i++) tall(g, 0.06, 6.8, 0.06, -len / 2 + i * len / Math.round(len / 3), 0.1, d / 2 + 0.02, M.woodDark);
  },
  sacks(g) { for (const x of [-1.6, 0, 1.6]) rbox(g, 1.4, 1.1, 1.0, 0.3, x, 0, 0, M.linenGrey); },
  pantry(g, { len, d = 2 }) { tall(g, len, 7.2, d, 0, 0, 0, M.cabinet); tall(g, 0.05, 6.8, 0.05, 0, 0.2, d / 2 + 0.02, M.linenGrey); },
  fridge(g) { tall(g, 3, 6.4, 2.6, 0, 0, 0, M.metal); tall(g, 0.05, 6.0, 0.05, 0, 0.2, 1.32, M.woodDark); },
  altar(g, { w = 4.2 }) {
    box(g, w, 1.0, 2.2, 0, 0, 0, M.porcelain);
    box(g, w - 0.7, 0.8, 1.5, 0, 1.0, -0.25, M.porcelain);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.14, 1.5, 0.14, sx * 0.8, 1.8, -0.25 + sz * 0.5, M.brass);
    add(g, cached('pyr', () => new THREE.ConeGeometry(1.4, 0.9, 4).rotateY(Math.PI / 4).translate(0, 0.45, 0)), M.brass, 0, 3.3, -0.25);
    rbox(g, 0.6, 1.1, 0.4, 0.15, 0, 1.8, -0.45, M.woodDark);
    for (const x of [-1.4, -0.9, 0.9, 1.4]) cyl(g, 0.12, 0.1, 0.18, x, 1.0, 0.6, M.brass, 12);
  },
  nilavilakku(g) {
    cyl(g, 0.55, 0.65, 0.15, 0, 0, 0, M.brass, 28);
    cyl(g, 0.07, 0.1, 3.2, 0, 0.15, 0, M.brass, 12);
    cyl(g, 0.3, 0.3, 0.05, 0, 1.8, 0, M.brass, 24);
    cyl(g, 0.5, 0.32, 0.18, 0, 3.35, 0, M.brass, 28);
    cyl(g, 0, 0.08, 0.5, 0, 3.53, 0, M.brass, 12);
  },
  bench(g, { w = 4.5 }) {
    rbox(g, w, 1.45, 1.4, 0.06, 0, 0, 0, M.woodMid);
    rbox(g, w - 0.2, 0.2, 1.3, 0.08, 0, 1.45, 0, M.fabric);
  },
  console(g, { w = 4, d = 1.2 }) {
    box(g, w, 0.12, d, 0, 2.6, 0, M.woodDark);
    for (const s of [-1, 1]) box(g, 0.12, 2.6, d - 0.1, s * (w / 2 - 0.15), 0, 0, M.woodDark);
    cyl(g, 0.25, 0.18, 1.1, w / 4, 2.72, 0, M.porcelain);
    cyl(g, 0.35, 0.35, 0.08, -w / 4, 2.72, 0, M.brass);
  },
  shoeCabinet(g, { w = 6, d = 1.4 }) { rbox(g, w, 3.2, d, 0.04, 0, 0.3, 0, M.cabinet); },
  plant(g, { s = 1 }) {
    cyl(g, 0.5 * s, 0.38 * s, 1.1 * s, 0, 0, 0, M.pot);
    const ico = cached('ico', () => new THREE.IcosahedronGeometry(1, 0));
    for (const [x, y, z, r] of [[0, 1.7, 0, 0.8], [0.4, 2.2, 0.25, 0.6], [-0.35, 2.5, -0.2, 0.55]]) add(g, ico, M.leaf, x * s, y * s, z * s).scale.setScalar(r * s);
  },
  uruli(g) {
    cyl(g, 0.7, 0.9, 0.5, 0, 0, 0, M.woodDark, 32);
    add(g, cached('bowl', () => new THREE.SphereGeometry(1, 36, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)), M.brassIn, 0, 1.05, 0).scale.set(1.6, 0.55, 1.6);
    cyl(g, 1.45, 1.45, 0.02, 0, 0.93, 0, M.water, 40);
    for (let i = 0; i < 7; i++) add(g, cached('bud', () => new THREE.SphereGeometry(0.16, 10, 8)), M.linen, Math.cos(i * 0.9) * 0.9 * (i % 2 ? 0.5 : 1), 0.97, Math.sin(i * 0.9) * 0.9 * (i % 2 ? 0.5 : 1));
  },
  mirror(g, { w = 2.5 }) { tall(g, w, 6, 0.1, 0, 0.5, 0, M.mirror); },
  car(g) {
    const L = 15.2, W = 6.1;
    rbox(g, W, 1.6, L, 0.55, 0, 0.9, 0, M.carBody);
    rbox(g, W - 0.9, 1.45, 7.6, 0.45, 0, 2.3, -0.6, M.carGlass);
    rbox(g, W - 1.25, 0.18, 5.4, 0.08, 0, 3.72, -0.8, M.carBody);
    const wheel = cached('wheel', () => new THREE.CylinderGeometry(1.15, 1.15, 0.75, 28).rotateZ(Math.PI / 2));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(g, wheel, M.tyre, sx * (W / 2 - 0.3), 1.15, sz * 4.7);
    for (const sx of [-1, 1]) {
      box(g, 1.3, 0.3, 0.1, sx * 1.9, 1.9, L / 2 - 0.02, M.linen);
      box(g, 1.3, 0.3, 0.1, sx * 1.9, 1.9, -L / 2 - 0.08, M.screen);
      box(g, 0.5, 0.3, 0.3, sx * (W / 2 + 0.15), 2.6, 2.1, M.carBody);
    }
  },
  gate(g, { w = 12 }) {
    for (const y of [0.3, 4.2]) box(g, w, 0.14, 0.14, 0, y, 0, M.door);
    for (let x = -w / 2; x <= w / 2 + 0.01; x += 0.45) box(g, 0.07, 3.9, 0.07, x, 0.3, 0, M.door);
  },
  pillar(g) {
    box(g, 1.5, 0.5, 1.5, 0, 0, 0, M.granite);
    tall(g, 1.25, WALL_H - 0.5, 1.25, 0, 0.5, 0, M.pillar);
  },
  keralaColumn(g, { h = WALL_H }) {                      // h: up to the beam or roof it carries
    box(g, 1.1, 0.9, 1.1, 0, 0, 0, M.granite);
    cyl(g, 0.48, 0.42, 0.35, 0, 0.9, 0, M.woodDark);
    tall(g, 0.33, h - 1.7, 0.33, 0, 1.25, 0, M.woodDark, UNIT_CYL);
    tall(g, 1.0, 0.45, 1.0, 0, h - 0.45, 0, M.woodDark);
  },
  charupadi(g, { len }) {
    box(g, len, 1.3, 1.25, 0, 0, 0.1, M.stepSide);
    box(g, len, 0.2, 1.6, 0, 1.3, 0, M.woodDark);
    box(g, len, 1.9, 0.18, 0, 1.4, -0.72, M.woodDark).rotation.x = -0.32;
  },
  // Free-standing CNC jali facing the main door, console shelf on the door side.
  jali(g, { w = 4, h = 8 }) {
    tall(g, w, h, 0.14, 0, 0, 0, M.jaliBox, BOX6);   // jali on the ±z faces: needs all six groups
    for (const s of [-1, 1]) tall(g, 0.25, h + 0.25, 0.3, s * (w / 2 + 0.12), 0, 0, M.woodDark);
    box(g, w - 0.6, 0.12, 1.0, 0, 2.6, 0.6, M.woodDark);
    for (const s of [-1, 1]) box(g, 0.1, 2.6, 0.8, s * (w / 2 - 0.5), 0, 0.6, M.woodDark);
    cyl(g, 0.4, 0.28, 0.5, 0, 2.72, 0.6, M.brass);
  },
  planter(g, { len, d = 1.4 }) {
    box(g, len, 1.8, d, 0, 0, 0, M.wallSide);
    box(g, len - 0.3, 0.05, d - 0.3, 0, 1.76, 0, M.soil);
    const ico = cached('ico', () => new THREE.IcosahedronGeometry(1, 0));
    for (let x = -len / 2 + 1; x < len / 2 - 0.5; x += 2.2) add(g, ico, M.leaf, x, 2.3, 0).scale.set(0.8, 0.7, 0.7);
  },
  planterBed(g, { len, d = 3 }) {
    box(g, len, 0.9, d, 0, 0, 0, M.stepSide);
    box(g, len - 0.4, 0.05, d - 0.4, 0, 0.88, 0, M.soil);
    const ico = cached('ico', () => new THREE.IcosahedronGeometry(1, 0));
    for (let x = -len / 2 + 1.2; x < len / 2 - 0.8; x += 2.4) add(g, ico, M.leaf, x, 1.5, 0).scale.set(0.95, 0.8, Math.min(1.1, d / 2.6));
  },
  // Two 2,000 L tanks on an RCC stand, `leg` feet high.
  tankStand(g, { leg = 4 }) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.75, leg, 0.75, sx * 4.6, 0, sz * 2.3, M.wallSide);
    box(g, 10.4, 0.45, 5.6, 0, leg, 0, M.wallSide);
    for (const sx of [-1, 1]) {
      cyl(g, 2.3, 2.3, 4.9, sx * 2.6, leg + 0.45, 0, M.tank, 32);
      cyl(g, 0.55, 0.6, 0.4, sx * 2.6, leg + 5.35, 0, M.tank, 20);
    }
  },
  ladder(g, { h = 12, w = 1.5 }) {                       // steel cat ladder, wall behind (-z)
    for (const s of [-1, 1]) tall(g, 0.12, h, 0.12, s * w / 2, 0, 0.35, M.door);
    for (let y = 1; y < h; y++) tall(g, w, 0.08, 0.08, 0, y, 0.35, M.door);
  },
  // Car shed: four slim steel posts, side beams, a clay-tile gable roof with its ridge along the car.
  carport(g, { w = 11, d = 19, h = 8 }) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) tall(g, 0.3, h, 0.3, sx * (w / 2 - 0.3), 0, sz * (d / 2 - 0.3), M.door, UNIT_CYL);
    for (const sx of [-1, 1]) tall(g, 0.25, 0.5, d, sx * (w / 2 - 0.3), h - 0.5, 0, M.door);
    const run = w / 2 + 0.8, rise = 2.2, slope = Math.hypot(run, rise), mat = M.tile.clone();   // tile courses along the eave
    mat.map = M.tile.map.clone(); mat.map.rotation = Math.PI / 2; mat.map.repeat.set((d + 1.6) / 4, slope / 4);
    for (const s of [-1, 1]) tall(g, slope, 0.2, d + 1.6, s * run / 2, h + rise / 2 - 0.25, 0, mat).rotation.z = -s * Math.atan2(rise, run);
  },
  // Row of solar panels tilted 15° to face the row's front (+z).
  solarRow(g, { len }) {
    const D = 6.5, a = 15 * DEG, zf = D * Math.cos(a) / 2, hb = 1.2 + D * Math.sin(a);
    const p = new THREE.Group(); p.position.set(0, 1.2, zf); p.rotation.x = a; g.add(p);
    const panel = add(p, boxGeo(len, 0.12, D), M.pv.clone(), 0, 0, -D / 2);
    panel.material.map = M.pv.map.clone(); panel.material.map.repeat.set(len / 3.3, 1);
    const n = Math.round(len / 6.6) + 1;
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + 0.6 + i * (len - 1.2) / (n - 1);
      box(g, 0.15, 1.2, 0.15, x, 0, zf - 0.3, M.metal); box(g, 0.15, hb, 0.15, x, 0, -zf + 0.3, M.metal);
    }
  },
  // Evacuated-tube solar water heater, storage tank along the high edge.
  solarHeater(g) {
    const D = 5, a = 35 * DEG, zf = D * Math.cos(a) / 2, top = 0.6 + D * Math.sin(a);
    const p = new THREE.Group(); p.position.set(0, 0.6, zf); p.rotation.x = a; g.add(p);
    add(p, boxGeo(5.5, 0.12, D), M.tubes, 0, 0, -D / 2);
    add(g, cached('swhTank', () => new THREE.CylinderGeometry(0.8, 0.8, 6.2, 24).rotateZ(Math.PI / 2)), M.tank, 0, top + 0.55, -zf);
    for (const s of [-1, 1]) { box(g, 0.12, top, 0.12, s * 2.6, 0, -zf, M.metal); box(g, 0.12, 0.6, 0.12, s * 2.6, 0, zf, M.metal); }
  },
  dryingLines(g, { w = 12 }) {
    for (const s of [-1, 1]) { box(g, 0.15, 6, 0.15, s * w / 2, 0, 0, M.metal); box(g, 0.12, 0.12, 4, s * w / 2, 5.88, 0, M.metal); }
    for (const z of [-1.8, -0.6, 0.6, 1.8]) box(g, w, 0.04, 0.04, 0, 5.94, z, M.metal);
  },
  pergola(g, { w, d, h = 8.5 }) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.6, h, 0.6, sx * (w / 2 - 0.3), 0, sz * (d / 2 - 0.3), M.woodDark);
    for (const sz of [-1, 1]) box(g, w + 1, 0.6, 0.35, 0, h, sz * (d / 2 - 0.3), M.woodDark);
    for (let x = -w / 2; x <= w / 2 + 0.01; x += w / 11) box(g, 0.25, 0.45, d + 1, x, h + 0.6, 0, M.woodMid);
  },
  rwh(g) {                                              // rain-water filter drum on the downpipe
    cyl(g, 1.1, 1.1, 2.4, 0, 0, 0, M.tank, 24);
    cyl(g, 0.16, 0.16, 3.4, 0.7, 0, 0.7, M.metal, 10);
  },
  pond(g, { w = 10, d = 6 }) {                          // lotus pond: stone kerb, dark water, pads and buds
    for (const [x, z, sx, sz] of [[0, -d / 2, w + 0.8, 0.8], [0, d / 2, w + 0.8, 0.8], [-w / 2, 0, 0.8, d], [w / 2, 0, 0.8, d]]) box(g, sx, 0.7, sz, x, 0, z, M.granite);
    box(g, w - 0.2, 0.02, d - 0.2, 0, 0.35, 0, M.pondWater).castShadow = false;
    for (let i = 0; i < 9; i++) { const a = i * 2.4, k = 0.35 + (i % 3) * 0.25; cyl(g, 0.7, 0.7, 0.03, Math.cos(a) * k * w / 2, 0.38, Math.sin(a) * k * d / 2, M.leaf, 16); }
    for (const [x, z] of [[-1.5, 0.6], [1.8, -0.8], [0.3, 1.4]]) cyl(g, 0.25, 0.1, 0.5, x, 0.4, z, M.linen, 10);
  },
  tulsi(g) {                                            // tulsi maadam: stepped pedestal, the plant on top
    box(g, 2.4, 0.5, 2.4, 0, 0, 0, M.stepSide); box(g, 1.8, 2.4, 1.8, 0, 0.5, 0, M.wallSide); box(g, 2.1, 0.25, 2.1, 0, 2.9, 0, M.stepSide);
    const ico = cached('ico', () => new THREE.IcosahedronGeometry(1, 0));
    for (const [x, y, z, s] of [[0, 3.6, 0, 0.6], [0.3, 4.0, 0.2, 0.45], [-0.25, 4.2, -0.15, 0.4]]) add(g, ico, M.leaf, x, y, z).scale.setScalar(s);
  },
  // ---- Chettinad art (plans with a THEME) ----
  kolam(g, { r = 1.5 }) {                               // rice-flour kolam on the floor; hidden in CAD like a rug
    const m = add(g, cached('kolamQuad', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), M.kolam, 0, 0.03, 0);
    m.scale.set(2 * r, 1, 2 * r); m.castShadow = false; m.userData.rug = true;
  },
  mural(g, { w = 3, h = 2.5, y0 = 4, art = 'kolam' }) {   // framed painting, back on the wall at z = 0
    box(g, w + 0.3, h + 0.3, 0.1, 0, y0 - 0.15, 0.05, art === 'tanjore' ? M.gold : M.woodDark);
    add(g, cached('plane', () => new THREE.PlaneGeometry(1, 1)), muralMat(art, w, h), 0, y0 + h / 2, 0.105).scale.set(w, h, 1);
  },
  elephant(g) {                                         // free-standing elephant on a pedestal, facing +z
    box(g, 2.3, 1.1, 4.2, 0, 0, 0, M.stepSide); box(g, 2.4, 0.18, 4.3, 0, 1.1, 0, M.door);
    const s = new THREE.Group(); s.rotation.y = -Math.PI / 2; s.position.set(0, 1.28, -0.55); g.add(s);
    elephantFig(s, 1, M.statue);
  },
  relief(g, { w = 4.4, h = 3.6, y0 = 2.6, art = 'elephant', face = 1 }) {   // carved, painted wall panel, back at z = 0
    box(g, w, h, 0.14, 0, y0, 0.07, M.statue);
    const t = 0.2;
    for (const [bw, bh, x, y] of [[w, t, 0, y0], [w, t, 0, y0 + h - t], [t, h, -(w - t) / 2, y0], [t, h, (w - t) / 2, y0]]) box(g, bw, bh, 0.22, x, y, 0.11, M.door);
    const [len, ht, mid, back] = art === 'elephant' ? [4.4, 3.1, 0.55, 0.9] : [4.4, 3.5, -0.15, 0.3];   // figure size, centre, depth behind
    const k = Math.min((w - 0.7) / len, (h - 0.6) / ht), fig = new THREE.Group();
    fig.scale.set(k, k, k * 0.35); fig.position.set(-mid * k * face, y0 + 0.3, 0.14 + back * k * 0.35); g.add(fig);
    if (art === 'elephant') elephantFig(fig, face, M.slate); else peacockFig(fig, face);
  },
  tree(g, { h = 9, r = 5 }) {                           // mango tree: trunk + broad canopy
    cyl(g, 0.5, 0.7, h, 0, 0, 0, M.trunk, 10);
    add(g, cached('shrub', () => new THREE.IcosahedronGeometry(1, 1)), M.leaf, 0, h + r * 0.35, 0).scale.set(r, r * 0.7, r);
  },
  cover(g, { w, d, round = false, pipe = false }) {     // tank / borewell cover flush with the ground
    (round ? cyl(g, w / 2, w / 2, 0.35, 0, 0, 0, M.granite, 24) : box(g, w, 0.35, d, 0, 0, 0, M.granite)).castShadow = false;
    if (pipe) cyl(g, 0.3, 0.3, 1.6, 0, 0.35, 0, M.metal, 12);       // borewell casing
  },
  // ---- sump corner ----
  pumpSet(g) {                                          // pump on a plinth, pressure tank, starter panel, pipe down to the sump
    box(g, 2.4, 0.4, 1.4, -0.6, 0, 0.6, M.stepSide);
    add(g, cached('motorCyl', () => new THREE.CylinderGeometry(0.55, 0.55, 1.6, 18).rotateZ(Math.PI / 2)), M.metal, -0.6, 0.95, 0.6);
    cyl(g, 0.7, 0.7, 2.6, 1.3, 0, -0.8, M.carBody, 20);
    box(g, 1.6, 2.0, 0.4, -0.8, 3.0, -1.6, M.screen);
    cyl(g, 0.15, 0.15, 3.0, -1.7, 0, 0.6, M.metal, 10);
  },
  dogBed(g) {                                           // raised wooden dog bed with a cushion
    box(g, 4.2, 0.7, 3, 0, 0, 0, M.woodMid);
    rbox(g, 3.6, 0.35, 2.4, 0.15, 0, 0.7, 0, M.fabric);
    box(g, 4.2, 1.2, 0.2, 0, 0.7, -1.4, M.woodMid);
  },
  bowl(g) { cyl(g, 0.45, 0.35, 0.25, 0, 0, 0, M.metal, 16); cyl(g, 0.38, 0.38, 0.02, 0, 0.22, 0, M.water, 16); },
  grabBar(g, { len = 2 }) {                             // stainless grab rail at 2'-9" on two stand-offs (wall behind, -z)
    box(g, len, 0.12, 0.12, 0, 2.75, 0, M.metal);
    for (const s of [-1, 1]) box(g, 0.1, 0.1, 0.25, s * (len / 2 - 0.15), 2.76, -0.12, M.metal);
  },
  showerSeat(g, { w = 2 }) {                            // fold-down shower seat on wall brackets (wall behind, -z)
    box(g, w, 0.12, 1.3, 0, 1.55, 0.1, M.woodMid);
    for (const s of [-1, 1]) box(g, 0.1, 0.9, 0.1, s * (w / 2 - 0.15), 0.75, -0.45, M.metal);
  },
  skylight(g, { w = 6, d = 6 }) {                       // glass hip skylight on an upstand curb, MS grill under the glass
    for (const [x, z, sx, sz] of [[0, -d / 2, w + 0.5, 0.25], [0, d / 2, w + 0.5, 0.25], [-w / 2, 0, 0.25, d], [w / 2, 0, 0.25, d]])
      box(g, sx, 1.2, sz, x, 0, z, M.wallSide);
    for (let x = -w / 2 + 1; x < w / 2 - 0.5; x += 1) box(g, 0.08, 0.08, d, x, 1.05, 0, M.door);
    const hip = cached('skyHip', () => new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1, true).rotateY(Math.PI / 4).translate(0, 0.5, 0));
    const glass = add(g, hip, M.glass, 0, 1.2, 0); glass.scale.set(w + 0.2, 1.4, d + 0.2); glass.castShadow = false;
  },
  windowSeat(g, { w = 5.5, d = 2, h = 1.5 }) {           // thinnai under a window: a plain raised platform, inside the room
    box(g, w, h, d, 0, 0, 0, M.woodMid);
  },
  rainBed(g, { w = 5 }) {                               // where a rain funnel's column lands: granite kerb, floor drain at a corner
    for (const [x, z, sx, sz] of [[0, -w / 2, w + 0.5, 0.25], [0, w / 2, w + 0.5, 0.25], [-w / 2, 0, 0.25, w], [w / 2, 0, 0.25, w]])
      box(g, sx, 0.25, sz, x, 0, z, M.granite);
    box(g, 0.8, 0.03, 0.8, w / 2 - 0.65, 0, w / 2 - 0.65, M.metal);
  },
  oonjal(g, { w = 5, d = 2.4 }) {                       // wooden swing hung from the ceiling on four chains
    box(g, w, 0.25, d, 0, 1.5, 0, M.woodDark);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.06, WALL_H - 1.75, 0.06, sx * (w / 2 - 0.2), 1.75, sz * (d / 2 - 0.2), M.metal);
  },
  banana(g, { h = 8 }) {                                // banana plant: soft stem, long paddle leaves arching out, a bunch
    cyl(g, 0.28, 0.42, h, 0, 0, 0, M.trunk, 10);
    const leaf = cached('bananaLeaf', () => { const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(2.4, 0.95, 5.6, 0); s.quadraticCurveTo(2.4, -0.95, 0, 0); return new THREE.ShapeGeometry(s, 6).rotateX(-Math.PI / 2); });
    for (let i = 0; i < 7; i++) { const f = add(g, leaf, M.palmLeaf, 0, h - 0.2, 0); f.rotation.set(0, i * 0.9 + (i % 2) * 0.4, 0.35 - (i % 3) * 0.32, 'YZX'); f.castShadow = false; }
    add(g, cached('bunch', () => new THREE.ConeGeometry(0.5, 1.4, 8).rotateX(Math.PI).translate(0, 0.7, 0)), M.woodMid, 0.5, h - 2.2, 0);
  },
  // Outside wash, back to the wall: a stone slab on two piers, two deep sinks with taps, a floor drain along the front.
  dishSink(g, { len = 4.6, d = 2 }) {
    box(g, len, 0.2, d, 0, 2.5, 0, M.granite);
    for (const s of [-1, 1]) {
      box(g, 0.4, 2.5, d - 0.2, s * (len / 2 - 0.2), 0, 0, M.stepSide);
      box(g, 1.7, 0.02, 1.3, s * len / 4, 2.7, 0.1, M.metal);
      cyl(g, 0.05, 0.05, 0.9, s * len / 4, 2.7, -d / 2 + 0.2, M.metal, 8);
    }
    box(g, len, 0.04, 0.5, 0, 0, d / 2 + 0.35, M.screen);
  },
  // Floor-level cleaning place: a low kerbed trough with a wall tap and a drain, for mops, buckets and big vessels.
  cleanTrough(g, { w = 2.4, d = 2.6 }) {
    for (const [x, z, sx, sz] of [[0, -d / 2 + 0.1, w, 0.2], [0, d / 2 - 0.1, w, 0.2], [-w / 2 + 0.1, 0, 0.2, d], [w / 2 - 0.1, 0, 0.2, d]]) box(g, sx, 0.4, sz, x, 0, z, M.granite);
    box(g, 0.6, 0.04, 0.6, 0, 0, 0.3, M.screen);
    cyl(g, 0.05, 0.05, 0.7, 0, 1.2, -d / 2 + 0.1, M.metal, 8);
  },
  washArea(g) {                                         // clothes-washing place: platform, washing stone, small water tank + tap, drain
    box(g, 6, 0.3, 4.6, 0, 0, 0, M.stepTop);
    box(g, 1.6, 1.9, 1.2, -1.2, 0.3, 0.6, M.stepSide);
    box(g, 2.6, 0.35, 1.8, -1.2, 2.2, 0.6, M.granite).rotation.x = 0.25;
    const [tx, tz, tw, td, th] = [1.6, -0.9, 2.6, 2.2, 3.0];
    for (const [x, z, sx, sz] of [[tx, tz - td / 2 + 0.12, tw, 0.25], [tx, tz + td / 2 - 0.12, tw, 0.25], [tx - tw / 2 + 0.12, tz, 0.25, td], [tx + tw / 2 - 0.12, tz, 0.25, td]])
      box(g, sx, th, sz, x, 0.3, z, M.wallSide);
    box(g, tw - 0.5, 0.02, td - 0.5, tx, 2.9, tz, M.water);
    cyl(g, 0.06, 0.06, 1.0, 0.25, 2.4, tz, M.metal, 8);
    box(g, 0.5, 0.04, 2.0, -1.2, 0.3, 1.6, M.screen);
  },
  sandpit(g, { w = 7, d = 6 }) {
    for (const [x, z, sx, sz] of [[0, -d / 2, w, 0.5], [0, d / 2, w, 0.5], [-w / 2, 0, 0.5, d], [w / 2, 0, 0.5, d]]) box(g, sx, 0.8, sz, x, 0, z, M.woodMid);
    box(g, w - 0.5, 0.4, d - 0.5, 0, 0, 0, M.sand).castShadow = false;
    cyl(g, 0.35, 0.28, 0.6, 1.2, 0.4, 0.8, M.play, 12);
  },
  slide(g) {                                            // ladder tower at the back, chute down to the front (+z)
    const H = 4;
    for (const s of [-1, 1]) for (const z of [-2.2, -1.0]) box(g, 0.15, H + 2.5, 0.15, s * 0.9, 0, z, M.metal);
    box(g, 2.0, 0.15, 1.4, 0, H, -1.6, M.woodMid);
    for (let i = 1; i < 5; i++) box(g, 1.6, 0.1, 0.12, 0, i * H / 5, -2.25, M.metal);
    const c = new THREE.Group(); c.position.set(0, (H + 0.3) / 2, 1.6); c.rotation.x = Math.atan2(H - 0.3, 5); g.add(c);
    const L = Math.hypot(5, H - 0.3);
    box(c, 1.6, 0.1, L, 0, 0, 0, M.play);
    for (const s of [-1, 1]) box(c, 0.1, 0.45, L, s * 0.8, 0, 0, M.play);
  },
  swing(g, { w = 9 }) {                                 // A-frame swing set with two seats
    const H = 7.5;
    for (const s of [-1, 1]) for (const k of [-1, 1]) box(g, 0.2, H * 1.04, 0.2, s * w / 2, 0, k * 1.9, M.metal).rotation.x = -k * 0.27;
    box(g, w + 0.6, 0.25, 0.25, 0, H * Math.cos(0.27), 0, M.metal);
    for (const x of [-w / 4, w / 4]) {
      for (const s of [-1, 1]) box(g, 0.04, H * Math.cos(0.27) - 1.5, 0.04, x + s * 0.75, 1.5, 0, M.metal);
      box(g, 1.7, 0.12, 0.7, x, 1.5, 0, M.play);
    }
  },
  seesaw(g, { len = 8 }) {
    box(g, 0.8, 1.3, 0.8, 0, 0, 0, M.metal);
    box(g, len, 0.15, 0.9, 0, 1.3, 0, M.play).rotation.z = 0.12;
  },
  stones(g, { len = 8 }) {                              // stepping-stone path along local x
    for (let x = -len / 2 + 0.8, i = 0; x < len / 2; x += 1.6, i++) cyl(g, 0.6, 0.6, 0.08, x, 0.02, i % 2 ? 0.25 : -0.25, M.stepTop, 14);
  },
};

/* ============================================================ the viewer == */
const VIEWS = {
  plan3d: { cam: 'persp', dir: [0, 1, 0.26], fov: 30 },
  top: { cam: 'ortho', dir: [0, 1, 0.0001] },
  cad: { cam: 'ortho', dir: [0, 1, 0.0001], cad: true },
  iso: { cam: 'persp', dir: [0.72, 0.68, 0.9], fov: 30 },
  street: { cam: 'persp', dir: [0.12, 0.26, 1], fov: 40, whole: true },
  site: { cam: 'persp', dir: [0, 1, 0.42], fov: 30, site: true },
  rear: { cam: 'persp', dir: [-0.12, 0.26, -1], fov: 40, whole: true },   // the street view from the back garden
};
const LIGHTS = {
  studio: { bg: 0xe6e6e6, hemi: 2.1, sun: 2.3, sunPos: [-45, 110, -35], fill: 0.5, rooms: 0 },
  sun: { bg: 0xe2e2e2, hemi: 1.1, sun: 3.6, sunPos: [18, 38, 120], fill: 0.2, rooms: 0 },
  night: { bg: 0x141414, hemi: 0.22, sun: 0.35, sunPos: [-40, 90, 30], fill: 0, rooms: 60 },
};
if (!P.PLOT) delete VIEWS.site;                      // no compound wall drawn, nothing to frame
const EXPLODE = 14;                                   // extra lift per storey in the stacked view
const MODE_OF = { ...Object.fromEntries(LEVELS.map(L => [L.id, L.key])), all: 'all' };
const KEY_MODE = { ...Object.fromEntries(LEVELS.map(L => [L.key, L.key])), ...(LEVELS.length > 1 && { e: 'all', b: 'all' }) };
const shown = o => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
const lineDrawn = o => { for (let p = o.parent; p; p = p.parent) if (p.userData.lines) return true; return false; };

// A house is ~3k small meshes (chair legs, fronds, door arcs) and each one is a draw call. Once built, fold every
// mesh that never changes on its own into one mesh per layer group + material. Meshes the viewer trims (wall cut),
// picks (floors, walls) or tints (hover overlays) stay separate.
function mergeStatic(layer, apart) {
  layer.updateMatrixWorld(true);
  const inv = layer.matrixWorld.clone().invert(), bins = new Map();
  layer.traverse(o => {
    if (!o.isMesh || apart.has(o) || Array.isArray(o.material) || !o.visible) return;
    const k = [o.material.uuid, o.userData.cad?.uuid, o.castShadow, o.receiveShadow, !!o.userData.rug, !!o.userData.keep, o.renderOrder].join();
    if (!bins.has(k)) bins.set(k, []);
    bins.get(k).push(o);
  });
  const flat = (g, m) => {                       // same attribute set for every piece: non-indexed position / normal / uv
    const x = g.index ? g.toNonIndexed() : g.clone();
    for (const a of Object.keys(x.attributes)) if (!['position', 'normal', 'uv'].includes(a)) x.deleteAttribute(a);
    if (!x.attributes.normal) x.computeVertexNormals();
    if (!x.attributes.uv) x.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(x.attributes.position.count * 2), 2));
    x.clearGroups();
    return x.applyMatrix4(m);
  };
  for (const ms of bins.values()) {
    if (ms.length < 2) continue;
    const mats = ms.map(o => new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const geo = mergeGeometries(ms.map((o, i) => flat(o.geometry, mats[i])));
    if (ms.some(o => o.geometry.userData.outline))  // CAD mode outlines rounded boxes as crisp boxes
      geo.userData.outline = mergeGeometries(ms.map((o, i) => flat(o.geometry.userData.outline || o.geometry, mats[i])));
    const m = new THREE.Mesh(geo, ms[0].material);
    Object.assign(m, { castShadow: ms[0].castShadow, receiveShadow: ms[0].receiveShadow, renderOrder: ms[0].renderOrder });
    Object.assign(m.userData, ms[0].userData);
    ms.forEach(o => o.removeFromParent());
    layer.add(m);
  }
}

// Binary STL for a 3D printer: the meshes' triangles whose centre lies in `box`, at 1:100 (feet → mm), z up.
// Normals stay zero: slicers take them from the winding.
function stl(meshes, box) {
  const toMm = new THREE.Matrix4().makeRotationX(Math.PI / 2).scale(new THREE.Vector3(3.048, 3.048, 3.048));
  const out = [], t = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], c = new THREE.Vector3();
  for (const o of meshes) {
    const pos = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : pos.count;
    for (let i = 0; i < n; i += 3) {
      t.forEach((v, k) => v.fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(o.matrixWorld));
      if (!box.containsPoint(c.copy(t[0]).add(t[1]).add(t[2]).divideScalar(3))) continue;
      for (const v of t) out.push(...v.applyMatrix4(toMm).toArray());
    }
  }
  const dv = new DataView(new ArrayBuffer(84 + out.length / 9 * 50));
  dv.setUint32(80, out.length / 9, true);
  out.forEach((x, i) => dv.setFloat32(84 + Math.floor(i / 9) * 50 + 12 + (i % 9) * 4, x, true));
  return dv.buffer;
}

function download(blob, name) {
  const a = document.createElement('a');
  a.download = name; a.href = URL.createObjectURL(blob); a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

const DOWN = new THREE.Vector3(0, -1, 0);

class Viewer {
  constructor() {
    this.el = document.getElementById('stage');
    this.cut = DEFAULT_CUT;
    this.mode = 'g';
    this.view = 'plan3d';
    this.selected = null;
    this.hovered = null;
    this.layers = { labels: true, furniture: true, openings: true, dims: true, vastu: false, site: true, roof: false };
    this.floorMeshes = [];
    this.wallMeshes = [];
    this.overlays = new Map();
    this.dirty = true;
    this.initRenderer();
    this.build();
    this.initUI();
    this.initInteraction();
    this.setLight('studio');
    const q = new URLSearchParams(location.search);
    this.setMode(MODE_OF[q.get('floor')] || 'g', true);
    this.setView(VIEWS[q.get('view')] ? q.get('view') : 'plan3d', true);
    if (roomById[q.get('room')]) this.select(q.get('room'));
    this.loop();
  }

  get whole() { return !!VIEWS[this.view].whole && !this.cadOn; }
  get active() { return LEVELS.findIndex(L => L.key === this.mode); }     // -1 in the stacked view

  /* ------------------------------------------------------------ setup --- */
  initRenderer() {
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true });
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.setSize(this.el.clientWidth, this.el.clientHeight);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.shadowMap.autoUpdate = false;   // the house is static: re-bake shadows only when it changes
    this.el.appendChild(r.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(LIGHTS.studio.bg);
    const aspect = this.el.clientWidth / this.el.clientHeight;
    this.persp = new THREE.PerspectiveCamera(30, aspect, 1, 4000);
    this.ortho = new THREE.OrthographicCamera(-60 * aspect, 60 * aspect, 60, -60, -2000, 4000);
    this.controls = {};
    for (const [k, cam] of [['persp', this.persp], ['ortho', this.ortho]]) {
      const c = new OrbitControls(cam, r.domElement);
      c.enableDamping = true; c.dampingFactor = 0.08; c.enabled = false;
      c.maxPolarAngle = Math.PI / 2 - 0.03; c.screenSpacePanning = true;
      c.addEventListener('change', () => { this.dirty = true; });
      this.controls[k] = c;
    }
    this.camera = this.persp;

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 2);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.3);
    this.sun.castShadow = true;
    Object.assign(this.sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 1, far: 500 });
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.03;
    this.fill = new THREE.DirectionalLight(0xffffff, 0.5);
    this.fill.position.set(60, 80, 70);
    this.scene.add(this.hemi, this.sun, this.sun.target, this.fill);
    window.addEventListener('resize', () => this.onResize());
  }

  group(name, parent = this.scene) { const g = new THREE.Group(); g.name = name; parent.add(g); return g; }

  build() {
    this.g = { site: this.group('landscape'), base: this.group('base'), dims: this.group('dims'), vastu: this.group('vastu'), roof: this.group('roof') };
    this.g.base.userData.lines = true;
    this.levels = LEVELS.map(L => {
      const root = this.group(`level-${L.id}`);
      const sub = (name, lines = false) => { const g = this.group(name, root); g.userData.lines = lines; return g; };
      return { ...L, root, floors: sub('floors'), walls: sub('walls'), openings: sub('openings', true), arch: sub('arch', true),
        stairs: sub('stairs', true), furniture: sub('furniture', true), art: sub('art', true), labels: sub('labels'), fx: sub('fx'), lamps: sub('lamps') };
    });
    this.buildSite();
    for (const L of this.levels) {
      cutLevel = L.id;
      this.buildFloors(L); this.buildWalls(L); this.buildOpenings(L); this.buildFurniture(L); this.buildLabels(L); this.buildLamps(L);
      this.buildStairs(L);
    }
    cutLevel = 0;
    this.buildConcrete(); this.buildDims(); this.buildVastu();
    if (SITE.roof) this.buildRoof();
    const apart = new Set([...CUTS.flat().map(c => c.m), ...this.floorMeshes, ...this.wallMeshes]);
    for (const g of [this.g.site, this.g.base, this.g.dims, this.g.vastu, this.g.roof, ...this.levels.flatMap(L => [L.openings, L.arch, L.stairs, L.furniture, L.art])])
      mergeStatic(g, apart);
  }

  /* ------------------------------------------------------------- site --- */
  buildSite() {
    const { site, base } = this.g;
    this.ground = add(site, new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2), M.ground, 0, -0.01, 0);
    this.ground.castShadow = false;
    const slab = (x0, y0, x1, y1, h0, h1, mats = M.steps) => {
      const m = new THREE.Mesh(UNIT_BOX, mats);
      m.position.set(wx((x0 + x1) / 2), h0, wz((y0 + y1) / 2)); m.scale.set(x1 - x0, h1 - h0, y1 - y0);
      m.castShadow = m.receiveShadow = true; base.add(m); return m;
    };
    for (const r of SITE.plinths) slab(...r, 0, FFL - 0.02, M.plinth);
    // three steps down from the plinth, each moved (dx, dy) on from the one above
    for (const [x0, y0, x1, y1, dx, dy] of SITE.steps)
      for (let i = 0; i < 3; i++) slab(x0 + i * dx, y0 + i * dy, x1 + i * dx, y1 + i * dy, 0, FFL - (i + 1) * FFL / 4);
    // car ramps up to the plinth
    const rampMat = std(0xc4c4c4, 0.9);
    const ramp = (x, y, w, deg) => {
      const g = new THREE.Group(); g.position.set(wx(x), 0, wz(y)); g.rotation.y = deg * DEG; base.add(g);
      const m = new THREE.Mesh(cached('ramp', () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0.5)), rampMat);
      const run = 7.5, ang = Math.atan2(FFL, run);
      m.scale.set(w, 0.4, Math.hypot(run, FFL)); m.position.y = FFL - 0.4 * Math.cos(ang) - 0.02; m.rotation.x = ang;
      m.receiveShadow = true; g.add(m);
    };
    for (const r of SITE.ramps) ramp(...r);
    // paving and lawns (pavers sit just above the lawn where they meet)
    const ground = (x0, y0, x1, y1, key, h = 0.02) => { add(site, flatQuad(x0, y0, x1, y1, h, FINISH[key].ft), finishMat(key, 0.9)).castShadow = false; };
    for (const r of SITE.paving) ground(...r);
    if (P.PLOT) this.buildCompound();
    this.buildPlanting();
  }

  // compound wall with pillars, the main gate on the east wall
  buildCompound() {
    const { base } = this.g, [X0, Y0, X1, Y1] = P.PLOT;
    const wall = (x0, y0, x1, y1, h = 5.5, t = 0.75) => {
      const m = new THREE.Mesh(UNIT_BOX, M.walls); m.userData.cad = M.cadWalls;
      m.position.set(wx((x0 + x1) / 2), 0, wz((y0 + y1) / 2)); m.scale.set(Math.max(t, x1 - x0), h, Math.max(t, y1 - y0));
      m.castShadow = m.receiveShadow = true; base.add(m);
    };
    const pillar = (x, y, r = 0.7, h = 6.2) => wall(x - r, y - r, x + r, y + r, h);
    for (const s of P.compoundWalls()) {                  // runs stop at the gate and where a building's wall takes over
      const at = t => s.axis === 'h' ? [t, s.c] : [s.c, t];
      wall(...at(s.a), ...at(s.b));
      const n = Math.max(1, Math.round((s.b - s.a) / 13));
      for (let i = 1; i < n; i++) pillar(...at(s.a + i * (s.b - s.a) / n));
    }
    for (const [x, y] of [[X0, Y0], [X1, Y0], [X0, Y1], [X1, Y1]]) pillar(x, y);
    for (const x of [P.GATE.a, P.GATE.b]) pillar(x, Y1, 1, 7.5);
    const gate = new THREE.Group(); gate.position.set(wx((P.GATE.a + P.GATE.b) / 2), 0, wz(Y1)); base.add(gate);
    F.gate(gate, { w: P.GATE.b - P.GATE.a - 2 });
  }

  // coconut palms on the south and west sides only (Vastu: tall trees away from the north-east), low shrubs and hedges
  buildPlanting() {
    const { site } = this.g;
    const frond = cached('frond', () => { const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(4, 1.1, 9, 0); s.quadraticCurveTo(4, -1.1, 0, 0); return new THREE.ShapeGeometry(s, 6).rotateX(-Math.PI / 2); });
    for (const [x, y, h, lean] of SITE.palms) {
      const p = new THREE.Group(); p.position.set(wx(x), 0, wz(y)); p.rotation.set(lean, x * 7 % 6, lean * 0.6); site.add(p);
      add(p, cylGeo(0.45, 0.7, h, 10), M.trunk);
      for (let i = 0; i < 10; i++) {
        const f = add(p, frond, M.palmLeaf, 0, h, 0);
        f.rotation.set(0, i * 2 * Math.PI / 10 + rnd() * 0.3, -0.35 - rnd() * 0.35, 'YZX');
        f.scale.setScalar(0.8); f.castShadow = false;
      }
      for (let i = 0; i < 4; i++) add(p, cached('nut', () => new THREE.SphereGeometry(0.55, 10, 8)), M.trunk, Math.cos(i * 1.6) * 0.7, h - 0.7, Math.sin(i * 1.6) * 0.7);
    }
    const shrub = cached('shrub', () => new THREE.IcosahedronGeometry(1, 1));
    for (const [x, y, r] of SITE.shrubs) add(site, shrub, M.leaf, wx(x), r * 0.6, wz(y)).scale.set(r, r * 0.8, r);
  }

  /* ----------------------------------------------------------- floors --- */
  buildFloors(L) {
    for (const room of P.ROOMS.filter(r => r.level === L.id)) {
      const mat = finishMat(room.floor, 0.8);
      const rects = room.floorRects || SITE.floors?.[room.id] || room.rects;
      const grow = room.floorRects ? 0 : 0.375;         // part-floors at a stairwell stop at the well edge
      const fy = room.grade ? 0.035 : L.ffl;            // garden rooms sit on the ground, above the lawn
      for (const [x0, y0, x1, y1] of rects) {
        const m = add(L.floors, flatQuad(x0, y0, x1, y1, fy, FINISH[room.floor].ft), mat);
        m.castShadow = false; m.userData.room = room.id;
        this.floorMeshes.push(m);
        if (L.id > 0) {                                   // RCC slab, grown under the outer walls so it reads as one plate
          // a THEME ceiling colour paints the slab's soffit, at one more draw call per slab
          const s = THEME.colors?.ceiling ? new THREE.Mesh(SLAB_BOX, [M.plinth, M.ceiling]) : new THREE.Mesh(UNIT_BOX, M.plinth);
          s.position.set(wx((x0 + x1) / 2), L.ffl - SLAB, wz((y0 + y1) / 2)); s.scale.set(x1 - x0 + 2 * grow, SLAB - 0.01, y1 - y0 + 2 * grow);
          s.castShadow = s.receiveShadow = true; L.floors.add(s);
        }
      }
      // voids (OTS, skylight) have no floor: an invisible plate keeps them clickable
      if (room.void) for (const [x0, y0, x1, y1] of room.rects) {
        const m = add(L.floors, flatQuad(x0, y0, x1, y1, L.ffl), basic(0x000000, { transparent: true, opacity: 0, depthWrite: false }));
        m.castShadow = m.receiveShadow = false; m.userData.room = room.id; m.userData.keep = true;
        this.floorMeshes.push(m);
      }
      // hover / selection tint over the clear area
      room.rects.forEach((_, i) => {
        if (room.floorRects && !room.void) return;
        const [a, b, c, d] = P.clearRect(room, i);
        const o = add(L.fx, flatQuad(a, b, c, d, fy + 0.012), basic(0x000000, { transparent: true, opacity: 0, depthWrite: false }));
        o.castShadow = o.receiveShadow = false; o.userData.keep = true; o.visible = false;
        if (!this.overlays.has(room.id)) this.overlays.set(room.id, []);
        this.overlays.get(room.id).push(o);
      });
    }
  }

  /* ------------------------------------------------------------ walls --- */
  buildWalls(L) {
    const wall = (p, mats, cad) => {
      const len = p.b - p.a, mid = (p.a + p.b) / 2;
      const [cx, cz, sx, sz] = p.axis === 'h' ? [wx(mid), wz(p.c), len, p.t] : [wx(p.c), wz(mid), p.t, len];
      const m = new THREE.Mesh(UNIT_BOX, mats);
      m.position.set(cx, L.ffl + p.y0, cz); m.scale.set(sx, p.y1 - p.y0, sz);
      m.castShadow = m.receiveShadow = true;
      m.userData.wall = true; m.userData.cad = cad;
      L.walls.add(m); this.wallMeshes.push(m);
      return m;
    };
    // A THEME dado splits each piece at the band height: painted below, plaster above; a sill keeps its top symbol.
    const dado = THEME.dado?.h ?? -Infinity;
    const cutWall = (p, mats, cad, dadoMats = M.dado) => {
      for (const [y0, y1, low] of [[p.y0, Math.min(p.y1, dado), true], [Math.max(p.y0, dado), p.y1, false]]) {
        if (y1 - y0 < 0.01) continue;
        const top = y1 === p.y1, m = wall({ ...p, y0, y1 }, low ? (top ? dadoMats : M.dado) : mats, top ? cad : M.cadWalls);
        CUTS[L.id].push({ m, y0, y1 });
      }
    };
    for (const p of P.wallPieces(L.id)) {
      const H = p.axis === 'h';
      if (p.kind === 'sill') cutWall(p, H ? M.sillH : M.sillV, H ? M.cadSillH : M.cadSillV, H ? M.dadoSillH : M.dadoSillV);
      else cutWall(p, M.walls, M.cadWalls);
    }
    // RCC columns on the one grid shared by every floor: 12" square, proud of the 9" and 6" walls
    for (const [x, y] of P.columnsOn(L.id)) cutWall({ axis: 'h', c: y, a: x - COLUMN / 2, b: x + COLUMN / 2, t: COLUMN, y0: -0.02, y1: WALL_H }, M.walls, M.cadWalls);
    // full-height glass sliding walls round the OTS courtyard, mullions every ~4'
    for (const v of P.wallIntervals(L.id).filter(P.isGlass)) {
      const len = v.b - v.a, H = v.axis === 'h', at = s => H ? [wx(s), wz(v.c)] : [wx(v.c), wz(s)];
      const [px, pz] = at((v.a + v.b) / 2), pane = add(L.walls, UNIT_BOX, M.glass, px, L.ffl, pz);
      pane.scale.set(H ? len : 0.1, WALL_H, H ? 0.1 : len); pane.castShadow = false; pane.userData.cad = M.cadBlack;
      CUTS[L.id].push({ m: pane, y0: 0, y1: WALL_H });
      const n = Math.max(2, Math.round(len / 4));
      for (let i = 0; i <= n; i++) {
        const [mx, mz] = at(v.a + i * len / n), mul = add(L.walls, UNIT_BOX, M.door, mx, L.ffl, mz);
        mul.scale.set(0.15, WALL_H, 0.15); mul.userData.cad = M.cadBlack;
        CUTS[L.id].push({ m: mul, y0: 0, y1: WALL_H });
      }
    }
    // terrace and roof parapets (always 3', never cut)
    for (const v of P.parapets(L.id)) wall({ ...v, t: 0.5, y0: -0.02, y1: PARAPET_H }, M.walls, M.cadWalls);
    for (const r of P.RAILS.filter(r => r.level === L.id)) {
      const len = r.b - r.a, mid = (r.a + r.b) / 2;
      const [cx, cz, sx, sz] = r.axis === 'h' ? [wx(mid), wz(r.c), len, 0.06] : [wx(r.c), wz(mid), 0.06, len];
      if (r.bars) {                                       // upright bars at 4", no glass
        const n = Math.round(len / (4 / 12));
        for (let i = 0; i <= n; i++) {
          const s = r.a + i * len / n;
          add(L.arch, UNIT_BOX, M.door, r.axis === 'h' ? wx(s) : wx(r.c), L.ffl, r.axis === 'h' ? wz(r.c) : wz(s)).scale.set(0.06, RAIL_H, 0.06);
        }
      } else add(L.arch, UNIT_BOX, M.glass, cx, L.ffl, cz).scale.set(sx, RAIL_H, sz);
      add(L.arch, UNIT_BOX, M.door, cx, L.ffl + RAIL_H, cz).scale.set(r.axis === 'h' ? len : 0.18, 0.12, r.axis === 'h' ? 0.18 : len);
    }
  }

  /* --------------------------------------------------------- openings --- */
  buildOpenings(L) {
    const g = L.openings;
    const piece = (x, z, sx, sz, y0, h, mat) => {
      const m = add(g, UNIT_BOX, mat, x, L.ffl + y0, z); m.scale.set(sx, h, sz);
      CUTS[L.id].push({ m, y0, y1: y0 + h }); return m;
    };
    for (const d of P.DOORS.filter(d => d.level === L.id)) {
      const sp = P.openingSpan(d), t = sp.iv.t, H = sp.axis === 'h';
      const at = (along, across = 0) => H ? [wx(along), wz(sp.c + across)] : [wx(sp.c + across), wz(along)];
      if (d.type === 'arch' || d.type === 'opening') continue;
      if (d.type === 'shutter') { piece(...at((sp.s + sp.e) / 2), H ? d.w : 0.12, H ? 0.12 : d.w, 0, DOOR_H, M.door); continue; }
      const [tx, tz] = at((sp.s + sp.e) / 2);                       // threshold across the wall
      const th = add(g, UNIT_BOX, M.threshold, tx, L.ffl - 0.01, tz); th.scale.set(H ? d.w : t, 0.03, H ? t : d.w); th.castShadow = false;
      if (d.type === 'slide') {
        const pw = d.w / 2 + 0.25;
        for (const [off, s] of [[-0.12, sp.s + pw / 2], [0.12, sp.s + pw / 2 + 0.55]]) {
          const [px, pz] = at(s, off);
          piece(px, pz, H ? pw : 0.1, H ? 0.1 : pw, 0, DOOR_H, M.glass);
        }
        continue;
      }
      const side = sp.iv.plus === d.into ? 1 : -1, leaf = d.type === 'grille' ? M.mesh : M.door;
      const hinges = d.type === 'double' ? [['a', d.w / 2], ['b', d.w / 2]] : [[d.hinge || 'a', d.w]];
      for (const [hg, lw] of hinges) {
        const along = hg === 'a' ? sp.s : sp.e, toward = hg === 'a' ? 1 : -1;
        const [hx, hz] = at(along, side * t / 2);
        const n = H ? [0, side] : [side, 0], u = H ? [toward, 0] : [0, toward];
        piece(hx + n[0] * lw / 2 + u[0] * 0.07, hz + n[1] * lw / 2 + u[1] * 0.07, H ? 0.13 : lw, H ? lw : 0.13, 0, DOOR_H, leaf);
        const a0 = Math.atan2(n[1], n[0]), a1 = Math.atan2(u[1], u[0]);
        let da = a1 - a0; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
        const arc = add(g, stripGeo(arcPts(hx, hz, lw - 0.05, a0, a0 + da), 0.1, L.ffl + 0.03), M.arc);
        arc.castShadow = arc.receiveShadow = false; arc.userData.keep = true; arc.renderOrder = 1;
      }
    }
    for (const w of P.WINDOWS.filter(w => w.level === L.id)) {
      const sp = P.openingSpan(w), H = sp.axis === 'h', mid = (sp.s + sp.e) / 2;
      const [x, z] = H ? [wx(mid), wz(sp.c)] : [wx(sp.c), wz(mid)];
      if (w.hatch) {                                     // open counter window: stone shelf through the wall, shutter rolled up
        const deep = sp.iv.t + 2.4;
        piece(x, z, H ? w.w + 0.6 : deep, H ? deep : w.w + 0.6, w.sill - 0.15, 0.15, M.granite);
        piece(x, z, H ? w.w : 0.6, H ? 0.6 : w.w, w.head - 0.55, 0.5, M.door);
      } else if (w.grille) {                             // open grille: vertical MS bars, no glass
        for (let s = sp.s + 0.25; s < sp.e - 0.1; s += 0.4) piece(...(H ? [wx(s), wz(sp.c)] : [wx(sp.c), wz(s)]), 0.08, 0.08, w.sill, w.head - w.sill, M.metal);
      } else {
        piece(x, z, H ? w.w : 0.08, H ? 0.08 : w.w, w.sill, w.head - w.sill, M.glass);
        for (const s of [sp.s + 0.06, sp.e - 0.06]) {
          const [jx, jz] = H ? [wx(s), wz(sp.c)] : [wx(sp.c), wz(s)];
          piece(jx, jz, H ? 0.12 : 0.2, H ? 0.2 : 0.12, w.sill, w.head - w.sill, M.door);
        }
      }
      // concrete sunshade (chajja) over windows that face open air
      const out = !sp.iv.plus ? 1 : !sp.iv.minus ? -1 : 0, deep = 1.75, off = sp.iv.t / 2 + deep / 2;
      if (out && w.head <= 8.5) {
        const [cx, cz] = H ? [wx(mid), wz(sp.c + out * off)] : [wx(sp.c + out * off), wz(mid)];
        piece(cx, cz, H ? w.w + 1 : deep, H ? deep : w.w + 1, w.head + 0.15, 0.3, M.wallSide);
      }
    }
  }

  /* ----------------------------------------------------------- stairs --- */
  // One run per storey from plan.stairPlan(storey): flights of treads (along x or y), landings, railings
  // (MS grille sheared to the slope, or glass balustrade panes), RCC posts and walls. Steps are cut with
  // the walls, so a plan shows the stair up to the cut, as drawn by hand.
  buildStairs(L) {
    const g = L.stairs, S = P.stairPlan(L.id), r = P.STAIR.riser, n = P.STAIR.treads;
    const solid = ([xa, ya, xb, yb], b, t, mat = M.treads) => {
      const m = new THREE.Mesh(UNIT_BOX, mat);
      m.position.set(wx((xa + xb) / 2), L.ffl + b, wz((ya + yb) / 2)); m.scale.set(xb - xa, t - b, yb - ya);
      m.castShadow = m.receiveShadow = true; g.add(m);
      CUTS[L.id].push({ m, y0: b, y1: t });
      return m;
    };
    const step = (q, t) => solid(q, Math.max(0, t - 0.6), t);       // waist slab, solid near the floor
    for (const [a, b] of S.rails) {                                  // railing along a → b ([x, y, h])
      const A = new THREE.Vector3(wx(a[0]), L.ffl + a[2], wz(a[1])), B = new THREE.Vector3(wx(b[0]), L.ffl + b[2], wz(b[1])), d = B.clone().sub(A);
      if (S.railKind === 'glass') {                                  // glass pane, tilted to the slope
        const m = new THREE.Mesh(UNIT_BOX, M.glass); m.scale.set(0.06, 3, A.distanceTo(B)); m.castShadow = false;
        m.position.copy(A).lerp(B, 0.5); g.add(m); m.lookAt(B);
        continue;
      }
      const m = new THREE.Mesh(UNIT_BOX, M.mesh); m.castShadow = false; m.matrixAutoUpdate = false;   // grille, upright, sheared to the slope
      m.matrix.makeBasis(new THREE.Vector3(-d.z, 0, d.x).setLength(0.06), new THREE.Vector3(0, RAIL_H, 0), d).setPosition(A.lerp(B, 0.5));
      g.add(m);
    }
    for (const [x, y, h] of S.posts || []) solid([x - 0.5, y - 0.5, x + 0.5, y + 0.5], 0, h, M.plinth);
    for (const w of S.walls || []) {                                 // e.g. the mid wall of a dog-legged stair
      const m = solid(w.rect, -0.02, w.h, M.walls); m.userData.wall = true; m.userData.cad = M.cadWalls;
    }
    if (!S.flights.length) return;
    for (const f of S.flights) {
      const [xa, ya, xb, yb] = f.rect, [dx, dy] = f.dir, len = dx ? xb - xa : yb - ya, nf = f.n || n;   // f.n: a shorter flight
      for (let k = 0; k < nf; k++) {
        const s0 = k / nf * len, s1 = (k + 1) / nf * len;
        step(dx ? (dx > 0 ? [xa + s0, ya, xa + s1, yb] : [xb - s1, ya, xb - s0, yb])
          : (dy > 0 ? [xa, ya + s0, xb, ya + s1] : [xa, yb - s1, xb, yb - s0]), f.h0 + (k + 1) * r);
      }
    }
    for (const l of S.landings) step(l.rect, l.h);
    // walking line + arrow: from the foot along the first flight to the first landing
    const mid = ([xa, ya, xb, yb], h) => new THREE.Vector3(wx((xa + xb) / 2), L.ffl + h, wz((ya + yb) / 2));
    const line = [mid(S.foot, 0.05), mid(S.flights[0].rect, n * r / 2 + 0.05), mid(S.landings[0].rect, S.landings[0].h + 0.05)];
    const arrow = new THREE.Line(new THREE.BufferGeometry().setFromPoints(line), new THREE.LineBasicMaterial({ color: 0x111111 }));
    arrow.userData.keep = true; g.add(arrow);
    const tip = add(g, cached('tipZ', () => new THREE.ConeGeometry(0.45, 1.1, 3).rotateX(Math.PI / 2)), M.cadBlack);
    tip.position.copy(line[1]).lerp(line[2], 0.7); tip.lookAt(line[2]); tip.castShadow = false; tip.userData.keep = true;
  }

  /* -------------------------------------------------------- furniture --- */
  buildFurniture(L) {
    const architecture = new Set(['pillar', 'keralaColumn', 'charupadi', 'carport', 'ladder']), wallArt = new Set(['mural', 'relief']);
    for (const f of P.FURNITURE.filter(f => f.level === L.id)) {
      const g = new THREE.Group();
      F[f.t](g, f);
      if (f.lift >= WALL_H) g.traverse(m => m.isMesh && CUTS[L.id].push({ m, y0: 0, y1: f.lift, whole: true }));   // on a roof: above any plan cut
      g.position.set(wx(f.x), L.ffl + (f.lift || 0), wz(f.y));
      g.rotation.y = (f.rot || 0) * DEG;
      (architecture.has(f.t) ? L.arch : wallArt.has(f.t) ? L.art : L.furniture).add(g);
    }
  }

  /* --------------------------------------------------- concrete frame --- */
  // Flat RCC everywhere: thinnai canopy (SITE.canopy), edge beams under slabs over open space (porch, sit-out,
  // covered balconies, stair landings), the curb + safety grill round an OTS opening, stair-cabin and outbuilding
  // roofs. (Floor and roof slabs come with each level's rooms.)
  buildConcrete() {
    const [L0, ...upper] = this.levels;
    const slab = (L, x0, y0, x1, y1, h0, h1, cut = true) => {
      const m = new THREE.Mesh(UNIT_BOX, M.plinth);
      m.position.set(wx((x0 + x1) / 2), L.ffl + h0, wz((y0 + y1) / 2)); m.scale.set(x1 - x0, h1 - h0, y1 - y0);
      m.castShadow = m.receiveShadow = true; L.arch.add(m);
      if (cut) CUTS[L.id].push({ m, y0: h0, y1: h1 });
      return m;
    };
    if (SITE.canopy) slab(L0, ...SITE.canopy, WALL_H + 0.4, WALL_H + SLAB - 0.02);   // just under any landing floor that crosses it
    if (SITE.skirt) this.buildSkirt(L0);
    const h = 0.375, overRoom = (L, q) => P.ROOMS.some(o => o.level === L.id - 1 && !o.outdoor && o.rects.some(p =>
      Math.min(p[2], q[2]) - Math.max(p[0], q[0]) > 0.01 && Math.min(p[3], q[3]) - Math.max(p[1], q[1]) > 0.01));
    for (const L of upper) for (const room of P.ROOMS.filter(r => r.level === L.id && r.outdoor))
      for (const [x0, y0, x1, y1] of room.rects.filter(q => !overRoom(L, q)))
        for (const [a, b, c, d] of [[x0, y0, x1, y0], [x0, y1, x1, y1], [x0, y0, x0, y1], [x1, y0, x1, y1]])
          slab(L, a - h, b - h, c + h, d + h, -SLAB - 1.25, -SLAB, false);
    for (const room of P.ROOMS.filter(r => r.level > 1 && !r.outdoor)) for (const [x0, y0, x1, y1] of room.rects)
      slab(this.levels[room.level], x0 - 1.1, y0 - 1.1, x1 + 1.1, y1 + 1.1, WALL_H, WALL_H + 0.6);
    for (const key of new Set(P.ROOMS.filter(r => r.annex && !r.outdoor).map(r => r.annex))) {   // one roof per outbuilding
      const q = P.ROOMS.filter(r => r.annex === key && !r.outdoor).flatMap(r => r.rects);
      slab(L0, Math.min(...q.map(r => r[0])) - 1.1, Math.min(...q.map(r => r[1])) - 1.1,
        Math.max(...q.map(r => r[2])) + 1.1, Math.max(...q.map(r => r[3])) + 1.1, WALL_H, WALL_H + 0.6);
    }
    // OTS opening on the roof terrace: curb on the two open sides, MS safety grill across the top
    const ots = roomById.ots_sky, L2 = this.levels[ots?.level];
    if (!ots) return;
    const [sx0, sy0, sx1, sy1] = ots.rects[0], gh = L2.ffl + 1.5;
    if (ots.funnel) this.buildFunnel(L2, ots.rects[0], ots.funnel);
    const curb = ots.funnel   // a funnel gets its curb on all four sides, outside the opening, and its grill in the neck
      ? [[sx0 - 0.5, sy0 - 0.5, sx1 + 0.5, sy0], [sx0 - 0.5, sy1, sx1 + 0.5, sy1 + 0.5], [sx0 - 0.5, sy0, sx0, sy1], [sx1, sy0, sx1 + 0.5, sy1]]
      : [[sx1 - 0.25, sy0, sx1 + 0.25, sy1 + 0.25], [sx0, sy1 - 0.25, sx1, sy1 + 0.25]];
    for (const [x0, y0, x1, y1] of curb) {
      const m = add(L2.arch, UNIT_BOX, M.walls, wx((x0 + x1) / 2), L2.ffl - 0.02, wz((y0 + y1) / 2)); m.scale.set(x1 - x0, 1.52, y1 - y0);
      m.userData.cad = M.cadWalls;
    }
    if (ots.funnel) return;
    for (let x = sx0 + 1; x < sx1 - 0.5; x += 1) add(L2.arch, UNIT_BOX, M.door, wx(x), gh, wz((sy0 + sy1) / 2)).scale.set(0.08, 0.08, sy1 - sy0);
    for (let y = sy0 + 1; y < sy1 - 0.5; y += 1) add(L2.arch, UNIT_BOX, M.door, wx((sx0 + sx1) / 2), gh, wz(y)).scale.set(sx1 - sx0, 0.08, 0.08);
  }

  // Rain funnel in a roof opening (room.funnel): the four sides of the opening fall `drop` to a centred square `neck`,
  // clay tile on top and plaster under it, so the rain leaves in one straight column. A closed wedge from the slab edge
  // to a drip lip, so it prints too. An MS grill across the neck stops a fall and lets the water through.
  buildFunnel(L, [x0, y0, x1, y1], { neck, drop }) {
    const cx = wx((x0 + x1) / 2), cz = wz((y0 + y1) / 2), R = (x1 - x0) / 2, N = neck / 2, lip = 0.25, low = L.ffl - drop;
    const top = L.ffl + 0.75;                             // springs from the curb, so the tile laps over the slab's edge
    const at = (h, y, i) => [cx + h * [-1, 1, 1, -1][i], y, cz + h * [-1, -1, 1, 1][i]];
    const slope = Math.hypot(R - N, top - low) / 4, tile = [], tileUv = [], plaster = [];   // uv: 4' to a repeat, 1' courses
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, A = at(R, top, i), B = at(R, top, j), C = at(N, low, j), D = at(N, low, i);
      tile.push(...A, ...D, ...C, ...A, ...C, ...B);
      tileUv.push(0, slope, N / R, 0, 2 - N / R, 0, 0, slope, 2 - N / R, 0, 2, slope);
      const quad = (p, q, r, s) => plaster.push(...p, ...q, ...r, ...p, ...r, ...s);
      const As = at(R, L.ffl - SLAB, i), Bs = at(R, L.ffl - SLAB, j), Co = at(N + lip, low, j), Do = at(N + lip, low, i);
      quad(As, Bs, Co, Do);        // the sloping soffit, seen from the lounge
      quad(Do, Co, C, D);          // drip lip
      quad(A, B, Bs, As);          // against the slab edge
    }
    const mesh = (pos, mat, uv) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.computeVertexNormals();
      return add(L.arch, g, mat);
    };
    mesh(tile, M.tile, tileUv);
    mesh(plaster, M.wallSide);
    for (let s = -N + 0.5; s < N - 0.1; s += 0.5) {       // 6" MS grid, inside the lip
      add(L.arch, UNIT_BOX, M.door, cx + s, low + 0.15, cz).scale.set(0.08, 0.08, neck);
      add(L.arch, UNIT_BOX, M.door, cx, low + 0.15, cz + s).scale.set(neck, 0.08, 0.08);
    }
  }

  /* ------------------------------------------------------- tiled eave --- */
  // Kerala clay-tile lean-to round the ground floor (SITE.skirt): it springs from the wall line `path` at height `top`
  // and falls `depth` outward (to the left of the path's direction) at `pitch`; the mitred corners make the hips. Each
  // run is a closed slab `t` thick (so it prints too) with a fascia along its eave; shown only when the walls stand whole.
  buildSkirt(L) {
    const { path, depth, pitch, top, t = 0.3 } = SITE.skirt, low = top - depth * Math.tan(pitch * DEG);
    const dirs = path.slice(1).map((p, i) => { const dx = p[0] - path[i][0], dy = p[1] - path[i][1], l = Math.hypot(dx, dy); return [dx / l, dy / l]; });
    const eave = path.map((p, i) => {                       // offset by depth along the outward normal (-dy, dx), mitred
      const a = dirs[Math.max(0, i - 1)], b = dirs[Math.min(dirs.length - 1, i)], k = depth / (1 + a[0] * b[0] + a[1] * b[1]);
      return [p[0] - (a[1] + b[1]) * k, p[1] + (a[0] + b[0]) * k];
    });
    const pos = [], uv = [], v3 = p => new THREE.Vector3(...p);
    dirs.forEach(([dx, dy], i) => {
      const A = path[i], quad = [[A, top], [path[i + 1], top], [eave[i + 1], low], [eave[i], low]];
      const P = [...quad.map(([p, h]) => [wx(p[0]), h, wz(p[1])]), ...quad.map(([p, h]) => [wx(p[0]), h - t, wz(p[1])])];
      const UV = quad.map(([p]) => [((p[0] - A[0]) * dx + (p[1] - A[1]) * dy) / 4, ((p[1] - A[1]) * dx - (p[0] - A[0]) * dy) / 4]);   // 4' a repeat
      const c = P.reduce((s, p) => s.add(v3(p).divideScalar(8)), new THREE.Vector3());
      for (let f of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]]) {
        const [a, b, , d] = f.map(k => v3(P[k]));
        if (b.clone().sub(a).cross(d.clone().sub(a)).dot(a.clone().sub(c)) < 0) f = [...f].reverse();   // face out of the slab
        for (const k of [f[0], f[1], f[2], f[0], f[2], f[3]]) { pos.push(...P[k]); uv.push(...UV[k % 4]); }
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    CUTS[L.id].push({ m: add(L.arch, geo, M.tile), y0: low - t - L.ffl, y1: top - L.ffl, whole: true });
    dirs.forEach(([dx, dy], i) => {                          // fascia board along the eave
      const [[x0, y0], [x1, y1]] = [eave[i], eave[i + 1]], m = add(L.arch, UNIT_BOX, M.door, wx((x0 + x1) / 2), low - t - 0.45, wz((y0 + y1) / 2));
      m.scale.set(Math.hypot(x1 - x0, y1 - y0) + 0.15, 0.6, 0.15); m.rotation.y = -Math.atan2(dy, dx);
      CUTS[L.id].push({ m, y0: low - t - 0.45 - L.ffl, y1: low - L.ffl, whole: true });
    });
  }

  /* ----------------------------------------------------------- labels --- */
  buildLabels(L) {
    for (const room of P.ROOMS.filter(r => r.level === L.id)) {
      const s = P.roomSize(room), rot = room.labelRot || 0;
      const k = room.labelScale || Math.min(1.75, Math.max(0.95, Math.min(s.w, s.d) / 10));
      const m = textMesh([
        { text: room.name.toUpperCase(), size: 1.0 * k },
        { text: `${P.ftIn(s.w)} × ${P.ftIn(s.d)}`, size: 0.7 * k, mono: true, weight: 500, color: '#4a4a4a' },
      ]);
      m.geometry.computeBoundingBox();
      const lw = m.geometry.boundingBox.max.x - m.geometry.boundingBox.min.x;
      const avail = room.labelW || (rot ? s.d : s.w) * 0.86;
      if (lw > avail && !room.labelOut) m.scale.setScalar(avail / lw);   // labelOut: printed on the ground outside the room
      const [x, y] = room.label;
      m.position.set(wx(x), (room.grade || room.labelOut ? 0.015 : L.ffl) + 0.045, wz(y));
      m.rotation.y = rot * DEG;
      L.labels.add(m);
    }
    for (const t of P.TAGS.filter(t => t.level === L.id)) {
      const m = textMesh([{ text: t.text, size: /^(UP|DN|MAIN GATE|GATE)/.test(t.text) ? 0.9 : t.small ? 0.55 : 0.62, color: '#222' }]);
      m.position.set(wx(t.x), t.ground ? 0.06 : L.ffl + 0.05, wz(t.y));
      L.labels.add(m);
    }
  }

  /* -------------------------------------------- dimensions + north arrow --- */
  buildDims() {
    const g = this.g.dims;
    const add = (...a) => { const m = addMesh(...a); m.userData.keep = true; m.castShadow = false; return m; };   // dims stay ink in CAD
    const dim = (ax, ay, bx, by, text, off) => {
      const H = ay === by, h = 0.06;
      add(g, stripGeo([[wx(ax), wz(ay)], [wx(bx), wz(by)]], 0.12, h), M.dim);
      for (const [px, py] of [[ax, ay], [bx, by]]) {
        const [X, Z] = [wx(px), wz(py)];
        add(g, stripGeo([[X - 0.7, Z + 0.7], [X + 0.7, Z - 0.7]], 0.14, h), M.dim);
        add(g, stripGeo(H ? [[X, Z + off], [X, Z - 0.9]] : [[X - off, Z], [X + 0.9, Z]], 0.06, h), M.dim);
      }
      const lab = textMesh([{ text, size: 1.1, mono: true, weight: 600, color: '#222' }]);
      lab.position.set(wx((ax + bx) / 2) + (H ? 0 : -1.1), h, wz((ay + by) / 2) + (H ? -1.1 : 0));
      if (!H) lab.rotation.y = 90 * DEG;
      g.add(lab);
    };
    for (const [ax, ay, bx, by, ft, off] of SITE.dims) dim(ax, ay, bx, by, P.ftIn(ft), off);
    if (P.PLOT) {                                                              // plot, along the compound wall
      const [X0, Y0, X1, Y1] = P.PLOT;
      dim(X0, Y0 - 4, X1, Y0 - 4, `PLOT ${P.ftIn(X1 - X0)}`, 3.6);
      dim(X1 + 4, Y0, X1 + 4, Y1, `PLOT ${P.ftIn(Y1 - Y0)}`, 3.6);
    }
    const [nx, nz] = [wx(SITE.north[0]), wz(SITE.north[1])];
    add(g, stripGeo(arcPts(nx, nz, 3.2, 0, Math.PI * 2, 48), 0.14, 0.06), M.dim);
    const tri = new THREE.Shape([new THREE.Vector2(4.2, 0), new THREE.Vector2(-2.2, 1.5), new THREE.Vector2(-1.2, 0), new THREE.Vector2(-2.2, -1.5)]);
    add(g, new THREE.ShapeGeometry(tri).rotateX(-Math.PI / 2), M.dim, nx, 0.07, nz);
    const n = textMesh([{ text: 'N', size: 1.6 }]);
    n.position.set(nx + 6.1, 0.07, nz); g.add(n);
    const caption = textMesh([{ text: `MAIN DOOR FACES ${P.FACING.toUpperCase()}`, size: 0.7, mono: true, weight: 500, color: '#444' }]);
    caption.position.set(nx + 1.5, 0.07, nz + 4.6); g.add(caption);
  }

  /* ------------------------------------------------------------ vastu --- */
  buildVastu() {
    const g = this.g.vastu;
    const [X0, Y0, X1, Y1] = P.BLOCK, cw = (X1 - X0) / 3, rh = (Y1 - Y0) / 3, h = FFL + 0.2;
    const mat = basic(0x111111, { transparent: true, opacity: 0.55, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    const dash = (ax, ay, bx, by) => {
      const L = Math.hypot(bx - ax, by - ay), n = Math.floor(L / 1.6);
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 0.55) / n;
        const m = add(g, stripGeo([[wx(ax + (bx - ax) * t0), wz(ay + (by - ay) * t0)], [wx(ax + (bx - ax) * t1), wz(ay + (by - ay) * t1)]], 0.18, h), mat);
        m.castShadow = false; m.renderOrder = 5; m.userData.keep = true;
      }
    };
    for (let i = 0; i <= 3; i++) { dash(X0 + i * cw, Y0, X0 + i * cw, Y1); dash(X0, Y0 + i * rh, X1, Y0 + i * rh); }
    P.VASTU.forEach((row, r) => row.forEach(([dir, name], c) => {
      const m = textMesh([{ text: `${dir === 'C' ? '' : dir + ' · '}${name.toUpperCase()}`, size: 0.95, mono: true, weight: 600, color: '#111' }], { bg: 'rgba(255,255,255,0.9)' });
      m.material.depthTest = false; m.renderOrder = 9; m.userData.keep = true;
      m.geometry.computeBoundingBox();
      m.position.set(wx(X0 + c * cw + 0.9 + m.geometry.boundingBox.max.x), h, wz(Y0 + r * rh + 1.4)); g.add(m);
    }));
  }

  /* ------------------------------------------------------------- roof --- */
  // Tiled hip roof over the eaves rect (SITE.roof), ridge along the long axis, with a Kerala gable (mukhappu)
  // over the entrance. Shown in the street view or with the Roof layer; the walls then stand full height.
  buildRoof() {
    const g = this.g.roof, { eaves, pitch, gable, gablePitch } = SITE.roof;
    const tex = canvasTexture(128, 128, (c, w, h) => { c.fillStyle = '#404040'; c.fillRect(0, 0, w, h); c.fillStyle = '#2a2a2a'; for (let i = 0; i < 4; i++) c.fillRect(0, i * h / 4, w, 3); for (let i = 0; i < 2; i++) c.fillRect(i * w / 2, 0, 2, h); });
    const mat = std(0xffffff, 0.8, 0, { map: tex, side: THREE.DoubleSide });
    const faces = (quads) => {
      const pos = [], uv = [];
      for (const poly of quads) for (let i = 1; i < poly.length - 1; i++) for (const p of [poly[0], poly[i], poly[i + 1]]) { pos.push(...p); uv.push(p[0] / 3, p[2] / 3); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.computeVertexNormals();
      return geo;
    };
    const [ex0, ey0, ex1, ey1] = eaves, hE = LEVELS.at(-1).ffl + WALL_H - 0.8;
    const half = (ex1 - ex0) / 2, hR = hE + half * Math.tan(pitch * DEG), xm = (ex0 + ex1) / 2;
    const v = (x, h, y) => [wx(x), h, wz(y)];
    const A = v(ex0, hE, ey0), B = v(ex1, hE, ey0), C = v(ex1, hE, ey1), D = v(ex0, hE, ey1);
    const R1 = v(xm, hR, ey0 + half), R2 = v(xm, hR, ey1 - half);
    add(g, faces([[A, B, R1], [C, D, R2], [D, A, R1, R2], [B, C, R2, R1]]), mat);
    if (gable) {
      const [gx0, gy0, gx1, gy1] = gable, gm = (gx0 + gx1) / 2, hG = hE + (gm - gx0) * Math.tan(gablePitch * DEG);
      add(g, faces([[v(gx0, hE, gy1), v(gm, hG, gy1), v(gm, hG, gy0), v(gx0, hE, gy0)], [v(gm, hG, gy1), v(gx1, hE, gy1), v(gx1, hE, gy0), v(gm, hG, gy0)]]), mat);
      add(g, faces([[v(gx0 + 0.6, hE + 0.3, gy1 - 0.3), v(gx1 - 0.6, hE + 0.3, gy1 - 0.3), v(gm, hG - 0.3, gy1 - 0.3)]]), M.gable);
    }
    for (const [x0, y0, x1, y1] of [[ex0, ey0, ex1, ey0], [ex0, ey1, ex1, ey1], [ex0, ey0, ex0, ey1], [ex1, ey0, ex1, ey1]]) {   // fascia along the eaves
      const m = add(g, UNIT_BOX, M.roofEdge, wx((x0 + x1) / 2), hE - 0.6, wz((y0 + y1) / 2));
      m.scale.set(Math.max(0.35, x1 - x0), 0.6, Math.max(0.35, y1 - y0));
    }
  }

  /* ------------------------------------------------ night room lights --- */
  buildLamps(L) {
    for (const id of SITE.lamps) {
      const room = roomById[id];
      if (room.level !== L.id) continue;
      const [x, y] = P.roomCentroid(room);
      const l = new THREE.PointLight(0xffffff, 0, 34, 1.4);
      l.position.set(wx(x), L.ffl + 8.5, wz(y));
      L.lamps.add(l);
    }
  }

  /* ----------------------------------------------------- state changes --- */
  // One place decides what every level shows: visibility, cut height, lift and labels.
  // A floor shows cut; floors below it stand at full height; floors above are hidden.
  applyLevels() {
    const roof = !!SITE.roof && this.layers.roof && !this.cadOn;      // under a roof every wall stands full height
    const whole = this.whole || roof, stack = this.mode === 'all' && !whole, active = this.active;
    const flatView = this.view !== 'iso' && !VIEWS[this.view].whole && !stack;
    for (const L of this.levels) {
      const show = whole || stack || L.id <= active;
      const cut = !whole && (stack || L.id === active) ? this.cut : Infinity;
      L.root.visible = show;
      L.root.position.y = stack ? L.id * EXPLODE : 0;
      for (const { m, y0, y1, whole: w } of CUTS[L.id]) {   // whole: a roof shown entire or not at all, never trimmed
        const v = Math.min(y1, cut) - y0;
        m.visible = w ? cut >= y1 : v > 0.005;
        if (m.visible && !w) m.scale.y = v;
      }
      // labels under a slab would print through it: only the floor you look at keeps them
      L.labels.visible = this.layers.labels && (whole || stack || L.id === active);
      L.labels.traverse(o => { if (o.material) { o.material.depthTest = !flatView; o.renderOrder = flatView ? 8 : 2; } });
      L.furniture.visible = this.layers.furniture;
      L.art.visible = this.layers.furniture && cut >= WALL_H;   // wall art only where the walls stand full height, never over a cut
      L.openings.visible = this.layers.openings;
      L.lamps.visible = !this.cadOn;
    }
    this.g.site.visible = this.layers.site && !this.cadOn;
    this.g.roof.visible = roof;
    this.g.dims.visible = this.layers.dims;
    this.g.vastu.visible = this.layers.vastu && !whole;
    this.g.vastu.position.y = active > 0 ? LEVELS[active].ffl - FFL : 0;
    const slider = document.getElementById('cut');
    slider.disabled = whole; slider.value = whole ? 10 : this.cut;
    this.showCut();
    this.dirty = this.shadows = true;
  }

  setCut(h) { this.cut = h; this.applyLevels(); }

  setLayer(name, on) {
    this.layers[name] = on;
    document.querySelector(`[data-layer="${name}"]`).checked = on;
    this.applyLevels();
  }

  setMode(mode, quiet = false) {
    this.mode = mode;
    document.querySelectorAll('#floor-switch button').forEach(b => b.classList.toggle('on', MODE_OF[b.dataset.floor] === mode));
    this.applyLevels();
    if (!quiet) this.setView(VIEWS[this.view].whole ? 'plan3d' : this.view);
  }

  setLight(name) {
    const L = LIGHTS[name];
    this.light = name;
    if (!this.cadOn) this.scene.background.set(L.bg);
    M.ground.color.set(L.bg);
    this.hemi.intensity = L.hemi;
    this.sun.intensity = L.sun;
    this.sun.position.set(...L.sunPos);
    this.fill.intensity = L.fill;
    for (const Lv of this.levels) Lv.lamps.children.forEach(l => { l.intensity = L.rooms; });
    document.body.classList.toggle('night', name === 'night' && !this.cadOn);
    this.dirty = this.shadows = true;
  }

  // CAD drawing: white fills + black outlines, black cut walls, no shadows.
  setCad(on) {
    this.cadOn = on;
    this.scene.traverse(o => {
      if (!o.isMesh || o.userData.keep) return;
      if (on) {
        o.userData.mat3d ??= o.material;
        o.material = o.userData.cad || M.cadWhite;
        if (o.userData.rug) o.visible = false;
        if (!o.userData.edges && lineDrawn(o)) {
          const src = o.geometry.userData.outline || o.geometry;
          const e = new THREE.LineSegments(cached('e' + src.uuid, () => new THREE.EdgesGeometry(src, 25)), M.cadLine);
          e.userData.keep = true; o.add(e); o.userData.edges = e;
        }
        if (o.userData.edges) o.userData.edges.visible = true;
      } else if (o.userData.mat3d) {
        o.material = o.userData.mat3d;
        if (o.userData.rug) o.visible = true;
        if (o.userData.edges) o.userData.edges.visible = false;
      }
    });
    this.scene.background.set(on ? 0xffffff : LIGHTS[this.light].bg);
    this.sun.castShadow = !on;
    document.body.classList.toggle('cad', on);
    document.body.classList.toggle('night', !on && this.light === 'night');
    this.applyLevels();
  }

  /* ------------------------------------------------------------ views --- */
  freeArea() {
    const W = this.el.clientWidth, H = this.el.clientHeight, pad = 12;
    const area = { x0: 0, y0: 0, x1: W, y1: H };
    const rect = id => { const el = document.getElementById(id); return el && getComputedStyle(el).display !== 'none' && !el.classList.contains('collapsed') ? el.getBoundingClientRect() : null; };
    if (W > 820) {
      const l = rect('leftcol'), r = rect('panel-right');
      if (l) area.x0 = l.right + pad;
      if (r) area.x1 = r.left - pad;
    }
    for (const id of ['titleblock', 'actions']) {
      const b = rect(id);
      if (b && b.right > area.x0 && b.left < area.x1) area.y0 = Math.max(area.y0, b.bottom + pad);
    }
    const bar = rect('views');
    if (bar) area.y1 = bar.top - pad;
    return area;
  }

  applyOffset(cam, area = this.freeArea()) {
    const W = this.el.clientWidth, H = this.el.clientHeight;
    const dx = (area.x0 + area.x1) / 2 - W / 2, dy = (area.y0 + area.y1) / 2 - H / 2;
    const fw = W + 2 * Math.abs(dx), fh = H + 2 * Math.abs(dy);
    cam.aspect = fw / fh;
    if (cam.isOrthographicCamera) { const hh = 60; Object.assign(cam, { left: -hh * fw / fh, right: hh * fw / fh, top: hh, bottom: -hh }); }
    cam.setViewOffset(fw, fh, Math.abs(dx) - dx, Math.abs(dy) - dy, W, H);
    cam.updateProjectionMatrix();
  }

  fitState(cam, dir, target, box) {
    const area = this.freeArea(), pad = 18;
    const W = this.el.clientWidth, H = this.el.clientHeight;
    this.applyOffset(cam, area);
    const pts = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) pts.push(new THREE.Vector3(x, y, z));
    const v = new THREE.Vector3();
    const fits = () => {
      cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      return pts.every(p => {
        v.copy(p).project(cam);
        const sx = (v.x + 1) / 2 * W, sy = (1 - v.y) / 2 * H;
        return v.z < 1 && sx > area.x0 + pad && sx < area.x1 - pad && sy > area.y0 + pad && sy < area.y1 - pad;
      });
    };
    const d = new THREE.Vector3(...dir).normalize();
    if (cam.isPerspectiveCamera) {
      let lo = 5, hi = 4000;
      for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; cam.position.copy(target).addScaledVector(d, m); cam.lookAt(target); if (fits()) hi = m; else lo = m; }
      return { pos: target.clone().addScaledVector(d, hi), target: target.clone(), zoom: 1 };
    }
    cam.position.copy(target).addScaledVector(d, 600); cam.lookAt(target);
    let lo = 0.02, hi = 60;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; cam.zoom = m; if (fits()) lo = m; else hi = m; }
    return { pos: cam.position.clone(), target: target.clone(), zoom: lo };
  }

  // Height of the floor being looked at (stacked view: halfway up the exploded stack).
  focusHeight() {
    if (this.whole) return 14;
    const top = LEVELS.at(-1);
    return this.mode === 'all' ? (FFL + top.ffl + top.id * EXPLODE) / 2 : LEVELS[this.active].ffl;
  }

  houseBox() {
    if (VIEWS[this.view].site) {
      const [X0, Y0, X1, Y1] = P.PLOT;
      return new THREE.Box3(new THREE.Vector3(wx(X0 - 3), 0, wz(Y0 - 7)), new THREE.Vector3(wx(X1 + 8), this.focusHeight() + 3, wz(Y1 + 4)));
    }
    if (this.whole) {
      const [x0, y0, x1, y1, h = LEVELS.at(-1).ffl + 11] = SITE.frame.whole;
      return new THREE.Box3(new THREE.Vector3(wx(x0), 0, wz(y0)), new THREE.Vector3(wx(x1), h, wz(y1)));
    }
    const top = this.mode === 'all' ? LEVELS.at(-1).ffl + LEVELS.at(-1).id * EXPLODE + 6 : this.focusHeight() + 3, [x0, y0, x1, y1] = SITE.frame.plan;
    return new THREE.Box3(new THREE.Vector3(wx(x0), 0, wz(y0)), new THREE.Vector3(wx(x1), top, wz(y1)));
  }

  setView(name, instant = false) {
    const V = VIEWS[name];
    this.view = name;
    const cam = V.cam === 'ortho' ? this.ortho : this.persp;
    if (V.fov) cam.fov = V.fov;
    if (this.camera !== cam) this.controls[this.camera === this.ortho ? 'ortho' : 'persp'].enabled = false;
    this.camera = cam;
    const ctl = this.controls[V.cam];
    ctl.enabled = true;
    const flat = V.cam === 'ortho';
    ctl.enableRotate = !V.cad;
    ctl.mouseButtons.LEFT = V.cad ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    ctl.touches.ONE = V.cad ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
    if (!!V.cad !== !!this.cadOn) this.setCad(!!V.cad);
    if (SITE.roof && name !== 'iso') this.layers.roof = !!V.whole;    // the street view shows the roof, plan views take it off
    document.querySelector('[data-layer="roof"]').checked = this.layers.roof;
    this.applyLevels();
    const box = this.houseBox(), target = box.getCenter(new THREE.Vector3()).setY(this.focusHeight());
    const s0 = { pos: cam.position.clone(), target: ctl.target.clone(), zoom: cam.zoom };
    const s1 = this.fitState(cam, V.dir, target, box);
    if (instant || flat !== this.lastFlat) this.applyState(cam, ctl, s1);
    else { this.applyState(cam, ctl, s0); this.tween = { cam, ctl, s0, s1, t0: performance.now(), dur: 750 }; }
    this.lastFlat = flat;
    document.getElementById('scalebar').hidden = !flat;
    document.querySelectorAll('#views button').forEach(b => b.classList.toggle('on', b.dataset.view === name));
    document.getElementById('hint').textContent = V.cad ? 'Drag to pan · scroll to zoom · click a room' : 'Drag to orbit · right-drag to pan · scroll to zoom · click a room';
    this.dirty = true;
  }

  applyState(cam, ctl, s) {
    cam.position.copy(s.pos); cam.zoom = s.zoom; ctl.target.copy(s.target);
    cam.lookAt(s.target); cam.updateProjectionMatrix(); ctl.update();
  }

  focusRoom(id) {
    const room = roomById[id], L = this.levels[room.level];
    const y = (room.grade ? 0 : L.ffl) + L.root.position.y;
    const xs = room.rects.flatMap(r => [r[0], r[2]]), ys = room.rects.flatMap(r => [r[1], r[3]]);
    const box = new THREE.Box3(new THREE.Vector3(wx(Math.min(...xs)) - 2, y, wz(Math.min(...ys)) - 2), new THREE.Vector3(wx(Math.max(...xs)) + 2, y + 3, wz(Math.max(...ys)) + 2));
    const target = box.getCenter(new THREE.Vector3()).setY(y);
    const cam = this.camera, ctl = this.controls[cam === this.ortho ? 'ortho' : 'persp'];
    const dir = cam.position.clone().sub(ctl.target).normalize();
    const s0 = { pos: cam.position.clone(), target: ctl.target.clone(), zoom: cam.zoom };
    const s1 = this.fitState(cam, dir.toArray(), target, box);
    this.applyState(cam, ctl, s0);
    this.tween = { cam, ctl, s0, s1, t0: performance.now(), dur: 700 };
  }

  /* ------------------------------------------------------- interaction --- */
  initInteraction() {
    const dom = this.renderer.domElement;
    this.ray = new THREE.Raycaster();
    this.pickables = [...this.floorMeshes, ...this.wallMeshes];
    dom.addEventListener('pointermove', e => { this.pointer = e; this.needsPick = true; });
    dom.addEventListener('pointerleave', () => { this.pointer = null; this.setHover(null); });
    dom.addEventListener('pointerdown', e => { this.down = this.walker ? null : [e.clientX, e.clientY]; });
    dom.addEventListener('pointerup', e => {
      if (!this.down) return;
      const moved = Math.hypot(e.clientX - this.down[0], e.clientY - this.down[1]);
      this.down = null;
      if (moved < 6) this.select(this.pick(e));
    });
    dom.addEventListener('dblclick', e => { const id = this.pick(e); if (id) this.focusRoom(id); });
    window.addEventListener('keydown', e => {
      if (this.walker) { this.walker.keys[e.code] = true; if (e.code === 'Escape') this.stopWalk(); return; }
      if (e.key === 'Escape') this.select(null);
      if (e.target.closest?.('input, textarea')) return;
      const k = Object.keys(VIEWS)[Number(e.key) - 1];
      if (k) this.setView(k);
      if (KEY_MODE[e.key]) this.setMode(KEY_MODE[e.key]);
    });
    window.addEventListener('keyup', e => { if (this.walker) this.walker.keys[e.code] = false; });
    this.look = new PointerLockControls(this.persp, dom);
    this.look.addEventListener('unlock', () => this.stopWalk());     // Esc
  }

  pick(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    const hit = this.ray.intersectObjects(this.pickables, false).find(h => shown(h.object));
    return hit?.object.userData.room || null;
  }

  tint(id, opacity) {
    for (const o of this.overlays.get(id) || []) { o.visible = opacity > 0; o.material.opacity = opacity; }
  }

  setHover(id, e) {
    if (id !== this.hovered) {
      if (this.hovered && this.hovered !== this.selected) this.tint(this.hovered, 0);
      this.hovered = id;
      if (id && id !== this.selected) this.tint(id, this.cadOn ? 0.05 : 0.07);
      document.querySelectorAll('#schedule .row').forEach(r => r.classList.toggle('hover', r.dataset.room === id));
      this.renderer.domElement.style.cursor = id ? 'pointer' : '';
      this.dirty = true;
    }
    const tip = document.getElementById('tooltip');
    if (!id || !e) { tip.hidden = true; return; }
    const room = roomById[id], s = P.roomSize(room);
    tip.innerHTML = `<b>${room.name}</b><span>${LEVELS[room.level].short} · ${P.ftIn(s.w)} × ${P.ftIn(s.d)} · ${P.sqft(P.roomArea(room))} sq.ft</span>`;
    tip.hidden = false;
    tip.style.transform = `translate(${e.clientX + 16}px, ${e.clientY + 16}px)`;
  }

  select(id) {
    if (this.selected) this.tint(this.selected, 0);
    this.selected = id;
    this.outline?.userData.dispose(); this.outline?.removeFromParent();
    this.outline = null;
    if (id) {
      const room = roomById[id], L = this.levels[room.level];
      // a room on another storey switches the floor shown
      if (this.mode !== 'all' && !this.whole && room.level !== this.active) this.setMode(L.key);
      this.tint(id, this.cadOn ? 0.08 : 0.12);
      const g = new THREE.Group();
      room.rects.forEach((_, i) => {
        const [a, b, c, d] = P.clearRect(room, i).map((v, k) => v + (k < 2 ? 0.45 : -0.45));   // inset so it never merges with the black walls
        const m = add(g, stripGeo([[wx(a), wz(b)], [wx(c), wz(b)], [wx(c), wz(d)], [wx(a), wz(d)], [wx(a), wz(b)]], 0.2, (room.grade ? 0.02 : L.ffl) + 0.05), M.outline);
        m.castShadow = false; m.renderOrder = 3;
      });
      g.userData.dispose = () => g.children.forEach(m => m.geometry.dispose());
      L.fx.add(g); this.outline = g;
    }
    this.fillInspector(id);
    document.querySelectorAll('#schedule .row').forEach(r => r.classList.toggle('on', r.dataset.room === id));
    this.dirty = true;
  }

  /* --------------------------------------------------------------- UI --- */
  initUI() {
    const $ = id => document.getElementById(id);
    // which house: title, picker (keys [ and ] step through the plans), and the controls this house needs
    document.title = `${META.name} · Plan`;
    $('tb-eyebrow').textContent = META.eyebrow;
    $('tb-title').textContent = META.name;
    $('stage').setAttribute('aria-label', `3D floor plan of the ${META.name}`);
    const go = id => { const q = new URLSearchParams(location.search); q.set('plan', id); q.delete('room'); location.search = q; };
    $('plan').innerHTML = PLANS.map(p => `<option value="${p.id}"${p === META ? ' selected' : ''}>${p.name}</option>`).join('');
    $('plan').addEventListener('change', e => go(e.target.value));
    window.addEventListener('keydown', e => {
      const k = { '[': -1, ']': 1 }[e.key];
      if (k && !e.target.closest?.('input, select, textarea')) go(PLANS[(PLANS.indexOf(META) + k + PLANS.length) % PLANS.length].id);
    });
    $('floor-sec').hidden = LEVELS.length < 2;
    $('floor-switch').innerHTML = LEVELS.map(L => `<button data-floor="${L.id}">${L.short}</button>`).join('') + '<button data-floor="all">Stack</button>';
    $('floor-switch').title = `Keys ${LEVELS.map(L => L.key.toUpperCase()).join(' / ')} / E`;
    $('roof-tog').hidden = !SITE.roof;
    document.querySelector('#views [data-view="site"]').hidden = !VIEWS.site;

    const total = LEVELS.reduce((s, L) => s + P.carpet(L.id), 0), lv = LEVELS.slice(0, 2);
    const [X0, Y0, X1, Y1] = P.PLOT || P.BLOCK;
    $('stats').innerHTML = [
      ['Carpet, house', `${P.sqft(total)} sq.ft`],
      ...(LEVELS.length > 1 ? [[lv.map(L => L.short).join(' · '), lv.map(L => P.sqft(P.carpet(L.id))).join(' · ')]] : []),
      P.PLOT ? ['Plot', `${X1 - X0}' × ${Y1 - Y0}' · ${((X1 - X0) * (Y1 - Y0) / 43560).toFixed(2)} acre`]
        : ['Footprint', `${P.ftIn(X1 - X0 + P.T_EXT)} × ${P.ftIn(Y1 - Y0 + P.T_EXT)}`],
      ['Facing', `${P.FACING} · ${META.form}`],
    ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');

    $('schedule').innerHTML = LEVELS.map(L => {
      const groups = P.GROUPS.map(gname => {
        const rows = P.ROOMS.filter(r => r.level === L.id && r.group === gname).map(r => `<button class="row" data-room="${r.id}"><span>${r.name}</span><span class="num">${r.void ? 'void' : P.sqft(P.roomArea(r))}</span></button>`).join('');
        return rows && `<div class="grp"><h3>${gname}</h3>${rows}</div>`;
      }).join('');
      return `<div class="lvl"><h3 class="lvl-h"><span>${L.name}</span><span class="num">${P.sqft(P.carpet(L.id))} sq.ft</span></h3>${groups}</div>`;
    }).join('') + `<div class="total"><span>Carpet area, house</span><span class="num">${P.sqft(total)} sq.ft</span></div>`
      + (P.annexArea ? `<div class="total"><span>Outbuildings</span><span class="num">${P.sqft(P.annexArea())} sq.ft</span></div>` : '');
    $('schedule').addEventListener('click', e => { const r = e.target.closest('.row'); if (r) { this.select(r.dataset.room); this.focusRoom(r.dataset.room); } });
    $('schedule').addEventListener('pointerover', e => { const r = e.target.closest('.row'); if (r && r.dataset.room !== this.hovered) this.setHover(r.dataset.room); });
    $('schedule').addEventListener('pointerleave', () => this.setHover(null));

    const cut = $('cut');
    cut.addEventListener('input', () => this.setCut(Number(cut.value)));
    document.querySelectorAll('[data-layer]').forEach(el => el.addEventListener('change', () => this.setLayer(el.dataset.layer, el.checked)));
    document.querySelectorAll('#floor-switch button').forEach(b => b.addEventListener('click', () => this.setMode(MODE_OF[b.dataset.floor])));
    document.querySelectorAll('#light button').forEach(b => b.addEventListener('click', () => {
      document.querySelectorAll('#light button').forEach(x => x.classList.toggle('on', x === b));
      this.setLight(b.dataset.light);
    }));
    document.querySelectorAll('#views button').forEach(b => b.addEventListener('click', () => this.setView(b.dataset.view)));
    $('i-close').addEventListener('click', () => { this.select(null); if (innerWidth <= 820) $('panel-right').classList.remove('open'); });
    $('i-focus').addEventListener('click', () => this.selected && this.focusRoom(this.selected));
    $('btn-shot').addEventListener('click', () => this.snapshot());
    $('btn-walk').hidden = matchMedia('(pointer: coarse)').matches;   // mouse-look needs a mouse
    $('btn-walk').addEventListener('click', () => this.walk());
    $('btn-glb').addEventListener('click', () => this.saveModel());
    $('btn-stl').addEventListener('click', () => this.savePrint());
    $('btn-refs').addEventListener('click', () => $('refs').showModal());
    $('refs').addEventListener('click', e => { if (e.target === $('refs') || e.target.closest('[data-close]')) $('refs').close(); });
    for (const [btn, panel, other] of [['btn-layers', 'panel-left', 'panel-right'], ['btn-rooms', 'panel-right', 'panel-left']]) {
      $(btn).addEventListener('click', () => { $(other).classList.remove('open'); $(panel).classList.toggle('open'); });
    }
    document.querySelectorAll('[data-collapse]').forEach(b => b.addEventListener('click', () => {
      const p = b.closest('.side'); p.classList.toggle('collapsed');
      b.setAttribute('aria-expanded', !p.classList.contains('collapsed'));
      this.applyOffset(this.camera); this.dirty = true;
    }));
  }

  showCut() {
    document.getElementById('cut-val').textContent = this.whole || this.cut >= WALL_H ? 'Full height' : P.ftIn(this.cut);
  }

  fillInspector(id) {
    const $ = x => document.getElementById(x), box = $('inspector');
    box.hidden = !id;
    if (!id) return;
    const room = roomById[id], s = P.roomSize(room), area = P.roomArea(room);
    const [cx, cy] = P.roomCentroid(room), [zd, zn] = P.vastuZone(cx, cy, room.annex ? P.PLOT : P.BLOCK);
    const names = ids => ids.map(r => roomById[r].name).join(' · ');
    const wins = P.roomWindows(id), faces = [...new Set(wins.map(w => w.faces))];
    const stack = [];
    if (room.level < LEVELS.length - 1) stack.push(['Above it', names(P.roomsAbove(id)) || 'Open sky', '']);
    if (room.level > 0) stack.push(['Below it', names(P.roomsBelow(id)) || '—', '']);
    $('i-group').textContent = `${LEVELS[room.level].name} · ${room.group}${room.outdoor ? ' · outdoor' : ''}`;
    $('i-name').textContent = room.name;
    $('i-local').textContent = room.local || '';
    const finishName = { wet: 'Anti-skid tile', tile: 'Vitrified tile', wood: 'Wood floor', marble: 'Marble', paver: 'Pavers', oxide: 'Red-oxide floor', stone: 'Granite', carpet: 'Carpet', roof: 'Weathering tiles', lawn: 'Lawn', pebble: 'Pebbles', deck: 'Deck tiles', soft: 'Rubber play tiles' }[room.floor];
    $('i-chips').innerHTML = `<span class="chip">Vastu · ${zd === 'C' ? 'Centre' : zd} ${zn}</span><span class="chip">${room.void ? 'Open void' : finishName}</span>`;
    $('i-facts').innerHTML = [
      ['Clear size', `${P.ftIn(s.w)} × ${P.ftIn(s.d)}`, `${P.metres(s.w)} × ${P.metres(s.d)} m`],
      ['Area', `${P.sqft(area)} sq.ft`, `${P.sqm(area)} m²`],
      ['Access from', names(P.access(id)) || (room.outdoor ? 'Open garden' : 'Outside'), ''],
      ['Windows', wins.length ? `${wins.length} · faces ${faces.join(', ')}` : room.outdoor || room.void ? 'Open' : 'None (inner room)', ''],
      ...stack,
    ].map(([k, v, m]) => `<div><dt>${k}</dt><dd>${v}${m ? `<small>${m}</small>` : ''}</dd></div>`).join('');
    $('i-notes').innerHTML = room.notes.map(n => `<li>${n}</li>`).join('');
    const panel = $('panel-right');
    panel.classList.add('open');
    if (panel.classList.contains('collapsed')) { panel.classList.remove('collapsed'); this.applyOffset(this.camera); }
  }

  snapshot() {
    const r = this.renderer, pr = r.getPixelRatio(), W = this.el.clientWidth, H = this.el.clientHeight;
    r.setPixelRatio(Math.min(3, pr * 2));
    r.setSize(W, H, false);
    r.shadowMap.needsUpdate = true;
    r.render(this.scene, this.camera);
    const a = document.createElement('a');
    a.download = `${META.id}-${this.mode}-${this.view}.png`;
    a.href = r.domElement.toDataURL('image/png');
    a.click();
    r.setPixelRatio(pr); r.setSize(W, H, false);
    this.dirty = true;
  }

  /* --------------------------------------------------- walk + export --- */
  // Hide the plan's ink (room names, dimensions, door swings, stair arrows) and `more`; returns the undo.
  hideInk(more = []) {
    const off = [...more, this.g.dims, this.g.vastu, ...this.levels.flatMap(L => [L.labels, L.fx])];
    this.scene.traverse(o => { if (o.userData.keep) off.push(o); });
    const was = off.map(o => o.visible);
    off.forEach(o => { o.visible = false; });
    return () => off.forEach((o, i) => { o.visible = was[i]; });
  }

  // Runs fn on the house as built (every floor full height, no ink, no paper ground); fn must read it synchronously.
  asBuilt(fn) {
    const { view, cadOn } = this;
    this.view = 'street';
    if (cadOn) this.setCad(false); else this.applyLevels();
    const undo = this.hideInk([this.ground, ...this.levels.map(L => L.lamps)]);
    this.scene.updateMatrixWorld(true);
    try { return fn(); } finally {
      undo(); this.view = view;
      if (cadOn) this.setCad(true); else this.applyLevels();
    }
  }

  // The house as a .glb (metres, colours, paintings) for Blender, Windows 3D Viewer or a phone's AR viewer.
  async saveModel() {
    const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
    const glb = this.asBuilt(() => {
      const root = new THREE.Group(), held = [];
      root.scale.setScalar(0.3048);                                          // feet → metres
      root.children.push(...this.scene.children.filter(o => o.isGroup));     // pushed, not added: the scene keeps its groups
      // userData carries CAD materials and outline geometry; the exporter would write them all into the file
      const clear = x => { if (x && Object.keys(x.userData).length) { held.push([x, x.userData]); x.userData = {}; } };
      this.scene.traverse(o => { clear(o); clear(o.geometry); [o.material].flat().forEach(clear); });
      const p = new GLTFExporter().parseAsync(root, { binary: true });       // reads the scene now, encodes the textures after
      held.forEach(([x, u]) => { x.userData = u; });
      return p;
    });
    download(new Blob([await glb]), `${META.id}.glb`);
  }

  // One STL per floor at 1:100, so the floors lift off one another. Glass, doors, flat paint and anything outside
  // the street-view frame (compound wall, gate, palms) stay out.
  savePrint() {
    const [x0, y0, x1, y1] = SITE.frame.whole, size = new THREE.Vector3();
    const frame = new THREE.Box3(new THREE.Vector3(wx(x0), -1, wz(y0)), new THREE.Vector3(wx(x1), 1e4, wz(y1)));
    // ponytail: a glass railing goes with the glass, so its top rail prints floating (the slicer supports it)
    const solid = o => o.isMesh && shown(o) && !o.userData.keep && !o.userData.rug && o.material !== M.glass
      && Math.min(...new THREE.Box3().setFromObject(o).getSize(size).toArray()) > 0.05;
    const files = this.asBuilt(() => this.levels.map(L => {
      const meshes = [];
      for (const g of [L.floors, L.walls, L.stairs, L.arch, L.furniture, L.art, ...(L.id ? [] : [this.g.base])])
        g.traverse(o => { if (solid(o)) meshes.push(o); });
      return [L, stl(meshes, frame)];
    }));
    for (const [L, data] of files) download(new Blob([data]), `${META.id}-1to100-${L.short.toLowerCase()}.stl`);
  }

  // Walk at eye height from the street: W A S D or arrows, mouse to look, Shift to run, Esc to stop. Walls,
  // columns, railings and the plinth stop you; doors stand open; floors, steps and stairs carry you up and down.
  walk() {
    const view = this.view, cam = this.persp, eye = 5.25;
    this.select(null);
    this.setView('street', true);                                            // every floor full height
    const [x0, y0, x1, y1] = SITE.frame.whole, c = new THREE.Vector3(wx((x0 + x1) / 2), 0, wz((y0 + y1) / 2));
    const d = new THREE.Vector3(VIEWS.street.dir[0], 0, VIEWS.street.dir[2]).normalize();
    const out = Math.min((x1 - x0) / 2 / Math.abs(d.x), (y1 - y0) / 2 / Math.abs(d.z)) + 6;   // just outside the frame, street side
    this.walker = {
      view, eye, keys: {}, t: performance.now(), ray: new THREE.Raycaster(), undo: this.hideInk(),
      pos: c.clone().addScaledVector(d, out),
      walls: [this.g.base, ...this.levels.flatMap(L => [L.walls, L.arch, ...L.stairs.children.filter(o => o.userData.wall)])],
      floors: [this.g.base, this.g.site, ...this.levels.flatMap(L => [L.floors, L.stairs])],
    };
    this.tween = null;
    this.controls.persp.enabled = false;
    Object.assign(cam, { near: 0.2, fov: 70, aspect: this.el.clientWidth / this.el.clientHeight });
    cam.clearViewOffset(); cam.updateProjectionMatrix();
    cam.position.copy(this.walker.pos).setY(eye); cam.lookAt(c.setY(eye));
    document.body.classList.add('walking');
    document.getElementById('hint').textContent = 'W A S D or arrows to walk · mouse to look · Shift to run · Esc to stop';
    this.look.lock();
  }

  stopWalk() {
    const w = this.walker;
    if (!w) return;
    this.walker = null;
    w.undo();
    document.body.classList.remove('walking');
    this.persp.near = 1;
    if (this.look.isLocked) this.look.unlock();
    this.setView(w.view, true);
  }

  walkStep() {
    const w = this.walker, cam = this.persp, now = performance.now(), dt = Math.min(0.1, (now - w.t) / 1000);
    w.t = now;
    const on = (...codes) => codes.some(c => w.keys[c]) ? 1 : 0;
    const hit = (from, dir, far, targets) => {
      w.ray.set(from, dir); w.ray.far = far;
      return w.ray.intersectObjects(targets, true).find(h => shown(h.object) && !h.object.userData.keep && h.object.material !== M.glass);
    };
    const f = cam.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    const move = f.clone().multiplyScalar(on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'))
      .addScaledVector(new THREE.Vector3(-f.z, 0, f.x), on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'));
    const knee = w.pos.clone().setY(w.pos.y + 1.2);                         // anything taller than a step stops you
    if (move.lengthSq()) {
      move.setLength((on('ShiftLeft', 'ShiftRight') ? 12 : 5) * dt);         // feet per second
      for (let i = 0; i < 2 && move.lengthSq() > 1e-8; i++) {               // blocked: slide along the wall instead
        const h = hit(knee, move.clone().normalize(), move.length() + 1, w.walls);
        if (!h) { w.pos.add(move); break; }
        const n = h.face.normal.clone().transformDirection(h.object.matrixWorld).setY(0).normalize();
        move.addScaledVector(n, -move.dot(n));
      }
    }
    const ground = hit(knee.setX(w.pos.x).setZ(w.pos.z), DOWN, Infinity, w.floors);   // step up 1'-2", drop any height
    if (ground) w.pos.y += (ground.point.y - w.pos.y) * Math.min(1, dt * 12);
    cam.position.copy(w.pos).setY(w.pos.y + w.eye);
    this.dirty = true;
  }

  updateHud() {
    const cam = this.camera, ctl = this.controls[cam === this.ortho ? 'ortho' : 'persp'];
    const a = ctl.target.clone().project(cam), b = ctl.target.clone().add(new THREE.Vector3(1, 0, 0)).project(cam);
    const ang = Math.atan2(-(b.y - a.y) * this.el.clientHeight, (b.x - a.x) * this.el.clientWidth) + Math.PI / 2;
    document.getElementById('rose').style.setProperty('--a', `${ang}rad`);
    if (cam.isOrthographicCamera) {
      const pxPerFt = this.el.clientHeight * (1 / (cam.top - cam.bottom)) * cam.zoom * (cam.view ? cam.view.fullHeight / cam.view.height : 1);
      const ft = [5, 10, 20, 40, 80].find(f => f * pxPerFt > 70) || 80;
      const sb = document.getElementById('scalebar');
      sb.querySelector('.bar').style.width = `${ft * pxPerFt}px`;
      sb.querySelector('span').textContent = `${ft}'-0"`;
    }
  }

  onResize() {
    this.renderer.setSize(this.el.clientWidth, this.el.clientHeight);
    this.applyOffset(this.persp); this.applyOffset(this.ortho);
    this.dirty = true;
  }

  loop() {
    requestAnimationFrame(() => this.loop());
    if (this.tween) {
      const { cam, ctl, s0, s1, t0, dur } = this.tween;
      const k = Math.min(1, (performance.now() - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      cam.position.lerpVectors(s0.pos, s1.pos, e); ctl.target.lerpVectors(s0.target, s1.target, e);
      cam.zoom = s0.zoom + (s1.zoom - s0.zoom) * e; cam.updateProjectionMatrix();
      if (k >= 1) this.tween = null;
      this.dirty = true;
    }
    if (this.walker) this.walkStep();
    else this.controls[this.camera === this.ortho ? 'ortho' : 'persp'].update();   // update() would lookAt its target
    if (this.pointer && this.needsPick && !this.walker) { this.needsPick = false; this.setHover(this.pick(this.pointer), this.pointer); }
    if (this.dirty) {
      this.dirty = false;
      if (this.shadows) { this.renderer.shadowMap.needsUpdate = true; this.shadows = false; }
      // ponytail: ~560 draw calls on one floor, mostly cut-trimmed wall pieces; instance those if phones struggle
      this.renderer.render(this.scene, this.camera);
      this.updateHud();
    }
  }
}

// Labels are drawn into canvases, so wait (briefly) for the web fonts first.
const fonts = ['700 40px "Plus Jakarta Sans"', '500 40px "JetBrains Mono"', '600 40px "JetBrains Mono"'].map(f => document.fonts.load(f));
Promise.race([Promise.all(fonts), new Promise(r => setTimeout(r, 2500))]).finally(() => { window.villa = new Viewer(); });
