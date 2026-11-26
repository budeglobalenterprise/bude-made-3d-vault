import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';

// Every size and pivot comes from rover_6wd.scad via rover.json, and the printed parts are the
// real STLs (both written by export.mjs), so this view always matches what you print.
const G = await (await fetch('rover.json')).json();
const PRINTED = ['body', 'deck', 'rocker_R', 'rocker_L', 'bogie_R', 'bogie_L', 'diff_bar',
  'diff_links_x2', 'motor_caps_x6', 'headlight_lenses_x2'];
const loader = new STLLoader();
const geo = Object.fromEntries(await Promise.all(PRINTED.map(async (n) => [n, await loader.loadAsync(`${n}.stl`)])));

const D = (deg) => (deg * Math.PI) / 180;
const [BODY_L, BODY_W] = G.body;
const [RPX, RZ] = G.rocker_p;
const [BAR_X, BAR_Z, BAR_B] = G.bar;
const [LINK_T, LINK_W, LINK_LEN] = G.link;
const [N20_W, N20_H, N20_LEN] = G.n20;
const [WHEEL_D, WHEEL_W] = G.wheel;
const F = [G.axle_x[0] - RPX, G.axle_z - RZ];                                   // front axle (rocker frame)
const B = [G.bogie_p[0] - RPX, G.bogie_p[1] - RZ];                              // bogie pivot (rocker frame)
const MID = [G.axle_x[1] - G.bogie_p[0], G.axle_z - G.bogie_p[1]];              // bogie frame
const REAR = [G.axle_x[2] - G.bogie_p[0], G.axle_z - G.bogie_p[1]];

// ---- Scene ---------------------------------------------------------------------
const wrap = document.getElementById('canvas-wrap');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, wrap.clientWidth / wrap.clientHeight, 1, 3000);
camera.position.set(250, 190, 310);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(wrap.clientWidth, wrap.clientHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
wrap.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 55, 0);

scene.add(new THREE.AmbientLight(0xdbeafe, 0.85));
const key = new THREE.DirectionalLight(0xffffff, 1.35);
key.position.set(140, 220, 160);
scene.add(key);
const rim = new THREE.DirectionalLight(0x10b981, 0.45);
rim.position.set(-120, 60, -110);
scene.add(rim);
scene.add(new THREE.GridHelper(480, 24, 0x10b981, 0x1e293b));

const root = new THREE.Group();
root.rotation.x = -Math.PI / 2;   // SCAD frame: X forward, Y left, Z up
scene.add(root);
const assembly = new THREE.Group();
const bed = new THREE.Group();
bed.visible = false;
root.add(assembly, bed);

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.08, ...o });
const M = {
  body: mat(0xf1f5f9, { transparent: true, opacity: 0.5 }),
  deck: mat(0x0ea5e9),
  arm: mat(0xcbd5e1),
  diff: mat(0xf97316),
  cap: mat(0x334155),
  lens: mat(0xe0f2fe, { transparent: true, opacity: 0.7 }),
  tire: mat(0x111827, { roughness: 0.9 }),
  rim: mat(0x10b981, { roughness: 0.35, metalness: 0.3 }),
  motor: mat(0xd4a017, { roughness: 0.3, metalness: 0.75 }),
  bank: mat(0x2563eb, { roughness: 0.4 }),
  box: mat(0xf8fafc, { roughness: 0.3 }),
};
const mesh = (g, m) => new THREE.Mesh(g, m);
const box = (x, y, z, m) => mesh(new THREE.BoxGeometry(x, y, z), m);
// Rocker / bogie STLs are in print pose (plate on the bed, z outboard): stand them up on the right side
const platePose = (m, y0) => { m.rotation.x = Math.PI / 2; m.position.y = -y0; return m; };

// ---- Body + electronics ------------------------------------------------------------
const body = new THREE.Group();
body.position.z = G.body_bot;
body.add(mesh(geo.body, M.body));
assembly.add(body);

const elec = new THREE.Group();
const [BANK_L, BANK_W, BANK_H] = G.bank;
const BANK_X = -BODY_L / 2 + BANK_L / 2;
const bank = box(BANK_L, BANK_W, BANK_H, M.bank);
bank.position.set(BANK_X, 0, G.bank_z + BANK_H / 2);
const tb6612 = box(20, 20, 3, mat(0xef4444));
tb6612.position.set(40, 0, G.floor_t + 1.5);          // on the floor between the ribs, under the bank
const xiao = box(15, 21, 21, mat(0x0f172a, { roughness: 0.5 }));
xiao.position.set(BODY_L / 2 - 2.8 - 7.5, 0, G.cam_lens_z);
elec.add(bank, tb6612, xiao);
body.add(elec);

const lens = mesh(new THREE.CylinderGeometry(3.5, 3.5, 3, 20), mat(0x0b1220, { metalness: 0.6, roughness: 0.15 }));
lens.rotation.z = Math.PI / 2;
lens.position.set(BODY_L / 2 - 1, 0, G.cam_lens_z);
body.add(lens);

// Headlights: 2x WS2812B behind clear lenses. Mirrors the firmware: ice-blue running glow,
// warm-white beam when on, amber blink on the side you're turning to.
const LAMP = { beam: new THREE.Color(0xfff1d6), drl: new THREE.Color(0x0e5a8a), amber: new THREE.Color(0xff8a00), off: new THREE.Color(0x000000) };
const BEAM_LEN = 210, DIP = 0.07;
const beamGeo = new THREE.ConeGeometry(42, BEAM_LEN, 48, 1, true);
// Soft light shaft: fades along the beam (uv.y = 1 at the lamp) and toward the silhouette edges.
const beamShader = {
  vertexShader: `varying float vAlong; varying vec3 vN; varying vec3 vV;
    void main() {
      vAlong = uv.y;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `uniform vec3 tint; varying float vAlong; varying vec3 vN; varying vec3 vV;
    void main() {
      float edge = pow(abs(dot(vN, vV)), 1.6);
      gl_FragColor = vec4(tint * edge * vAlong * vAlong * 0.45, 1.0);
    }`,
};
const lamps = [-1, 1].map((side) => {   // +1 = left (+Y)
  const g = new THREE.Group();
  g.position.set(BODY_L / 2, side * G.lamp_y, G.cam_lens_z);
  const lensMat = mat(0x0b1220, { roughness: 0.15, metalness: 0.2, emissive: LAMP.drl.clone() });
  const lensDisc = mesh(new THREE.CircleGeometry(9, 40), lensMat);
  lensDisc.rotation.y = Math.PI / 2;
  lensDisc.position.x = 2.5;
  // Additive light shaft: only ever adds light, alpha untouched so it glows over the page background
  const beamMat = new THREE.ShaderMaterial({
    ...beamShader, uniforms: { tint: { value: new THREE.Color(0x000000) } },
    side: THREE.DoubleSide, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  const beam = mesh(beamGeo, beamMat);
  beam.rotation.set(0, DIP, Math.PI / 2); // apex at the lens, opening forward, dipped slightly
  beam.position.set(2.5 + (BEAM_LEN / 2) * Math.cos(DIP), 0, -(BEAM_LEN / 2) * Math.sin(DIP));
  g.add(lensDisc, beam);
  body.add(g);
  return { side, lensMat, beamMat, beam };
});
let lightsOn = false;

// ---- Deck + BOX-3 + differential bar --------------------------------------------------
const deck = new THREE.Group();
deck.add(mesh(geo.deck, M.deck));
const [CRADLE_X, CRADLE_LIFT, CRADLE_TILT] = G.cradle;
const [BOX_D, BOX_W, BOX_H] = G.box;
const cradle = new THREE.Group();
cradle.position.set(CRADLE_X, 0, G.deck_t + CRADLE_LIFT);
cradle.rotation.y = -D(CRADLE_TILT);
const s3 = box(BOX_D - 1, BOX_W - 1, BOX_H - 1, M.box);
s3.position.set(G.box_at[0], 0, G.box_at[1]);
const screen = box(0.6, BOX_W - 14, BOX_H - 18, new THREE.MeshBasicMaterial({ color: 0x0ea5e9 }));
screen.position.set(G.box_at[0] + BOX_D / 2, 0, G.box_at[1] + 2);
cradle.add(s3, screen);
deck.add(cradle);
assembly.add(deck);

const bar = mesh(geo.diff_bar, M.diff);
assembly.add(bar);

// ---- Rocker-bogie sides ------------------------------------------------------------------
const wheels = [];
function station(parent, [x, z], left) {
  const motor = box(N20_W - 0.2, N20_LEN, N20_H - 0.2, M.motor);
  motor.position.set(x, -(G.y_p0 + N20_LEN / 2), z);
  const cap = box(N20_W + 4, G.cap_t, N20_H + 4, M.cap);
  cap.position.set(x, -(G.y_p0 + N20_LEN + G.cap_t / 2), z);
  const w = new THREE.Group();
  w.position.set(x, -G.wheel_y, z);
  w.add(mesh(new THREE.CylinderGeometry(WHEEL_D / 2 - 1.2, WHEEL_D / 2 - 1.2, WHEEL_W, 40), M.tire));
  w.add(mesh(new THREE.CylinderGeometry(WHEEL_D * 0.3, WHEEL_D * 0.3, WHEEL_W + 0.6, 6), M.rim));
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI * 2) / 16;
    const lug = box(2.6, WHEEL_W - 2, 2.4, M.tire);
    lug.position.set((WHEEL_D / 2 - 1.2) * Math.cos(a), 0, (WHEEL_D / 2 - 1.2) * Math.sin(a));
    lug.rotation.y = -a;
    w.add(lug);
  }
  w.userData.left = left;
  wheels.push(w);
  parent.add(motor, cap, w);
}

function makeSide(left) {   // built as the right side, mirrored for the left
  const side = new THREE.Group();
  if (left) side.scale.y = -1;
  const rocker = new THREE.Group();
  rocker.position.set(RPX, 0, RZ);
  rocker.add(platePose(mesh(geo.rocker_R, M.arm), G.y_r0));
  station(rocker, F, left);
  const bogie = new THREE.Group();
  bogie.position.set(B[0], 0, B[1]);
  bogie.add(platePose(mesh(geo.bogie_R, M.arm), G.y_b0));
  station(bogie, MID, left);
  station(bogie, REAR, left);
  rocker.add(bogie);
  const link = box(LINK_T + 2, LINK_W, LINK_LEN + LINK_W, M.diff);
  side.add(rocker, link);
  assembly.add(side);
  return { side, rocker, bogie, link };
}
const sideL = makeSide(true);
const sideR = makeSide(false);

// t = rocker pitch (+ = front wheel up), p = bogie pitch (+ = mid wheel up), degrees, right-side frame
function pose(s, t, p) {
  s.rocker.rotation.y = -D(t);
  s.bogie.rotation.y = -D(p);
  s.link.position.set(RPX - G.lever * Math.cos(D(t)), -BAR_B, RZ - G.lever * Math.sin(D(t)) + LINK_LEN / 2);
}

// ---- Print bed: the same STLs, laid out the way they print ----------------------------------
const BED_LAYOUT = [
  ['body', -95, 70, M.body], ['deck', 95, 70, M.deck],
  ['rocker_R', -115, -25, M.arm], ['rocker_L', -115, -90, M.arm],
  ['bogie_R', 20, -25, M.arm], ['bogie_L', 20, -80, M.arm],
  ['diff_bar', 100, -55, M.diff], ['diff_links_x2', 145, -20, M.diff],
  ['motor_caps_x6', 20, -150, M.cap], ['headlight_lenses_x2', 150, -85, M.lens],
];
for (const [name, x, y, m] of BED_LAYOUT) {
  const g = geo[name];
  g.computeBoundingBox();
  const b = g.boundingBox;
  const part = mesh(g, m);
  part.position.set(x - (b.min.x + b.max.x) / 2, y - (b.min.y + b.max.y) / 2, -b.min.z);
  bed.add(part);
}

// ---- Controls ----------------------------------------------------------------------------
let viewMode = 'assembled';
let articulate = false;
let cmdL = 0, cmdR = 0;

function updateLayout() {
  const ex = viewMode === 'exploded' ? 1 : 0;
  assembly.visible = viewMode !== 'printbed';
  bed.visible = viewMode === 'printbed';
  deck.position.z = G.deck_z + ex * 45;
  bar.position.set(BAR_X, 0, BAR_Z + ex * 45);
  bank.position.x = BANK_X - ex * 95;   // slides out of the rear slot
  sideL.side.position.y = ex * 35;
  sideR.side.position.y = -ex * 35;
}

document.getElementById('xray').onchange = (e) => {
  elec.visible = e.target.checked;
  M.body.opacity = e.target.checked ? 0.5 : 1;
};
document.getElementById('articulate').onchange = (e) => (articulate = e.target.checked);

document.querySelectorAll('#viewMode button').forEach((btn) => {
  btn.onclick = () => {
    document.querySelectorAll('#viewMode button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    viewMode = btn.dataset.mode;
    updateLayout();
  };
});

function setDrive(l, r) {
  cmdL = l; cmdR = r;
  document.getElementById('rpmL').textContent = `${Math.round(l * 150)} RPM`;
  document.getElementById('rpmR').textContent = `${Math.round(r * 150)} RPM`;
}
const bindBtn = (id, l, r) => {
  const b = document.getElementById(id);
  b.onmousedown = b.ontouchstart = () => setDrive(l, r);
  b.onmouseup = b.onmouseleave = b.ontouchend = () => setDrive(0, 0);
};
bindBtn('btnFwd', 1, 1);
bindBtn('btnRev', -1, -1);
bindBtn('btnLeft', -0.8, 0.8);
bindBtn('btnRight', 0.8, -0.8);
document.getElementById('btnStop').onclick = () => setDrive(0, 0);

const lightsBox = document.getElementById('lights');
lightsBox.onchange = () => (lightsOn = lightsBox.checked);

addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'l' && !e.repeat) { lightsBox.checked = !lightsBox.checked; lightsOn = lightsBox.checked; }
  if (k === 'w' || k === 'arrowup') setDrive(1, 1);
  if (k === 's' || k === 'arrowdown') setDrive(-1, -1);
  if (k === 'a' || k === 'arrowleft') setDrive(-0.8, 0.8);
  if (k === 'd' || k === 'arrowright') setDrive(0.8, -0.8);
});
addEventListener('keyup', () => setDrive(0, 0));

addEventListener('resize', () => {
  camera.aspect = wrap.clientWidth / wrap.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(wrap.clientWidth, wrap.clientHeight);
});

// Deep links: #exploded, #printbed, #articulate
const hash = location.hash.slice(1);
document.querySelector(`#viewMode [data-mode="${hash}"]`)?.click();
if (hash === 'articulate') document.getElementById('articulate').click();

updateLayout();
(function animate() {
  requestAnimationFrame(animate);
  const now = performance.now() / 1000;
  wheels.forEach((w) => (w.rotation.y += (w.userData.left ? cmdL : cmdR) * 0.12));

  // Suspension demo: the rockers counter-rotate through the diff bar, the bogies swing freely
  const th = articulate ? 14 * Math.sin(now * 0.9) : 0;
  pose(sideR, th, articulate ? 18 * Math.sin(now * 1.3 + 1) : 0);
  pose(sideL, -th, articulate ? 18 * Math.sin(now * 1.1 + 2.2) : 0);
  bar.rotation.x = Math.asin((G.lever * Math.sin(D(th))) / BAR_B);

  const turn = cmdR - cmdL; // > 0 = turning left
  const blinkOn = Math.floor(now / 0.33) % 2 === 0;
  lamps.forEach((l) => {
    const indicating = l.side > 0 ? turn > 0.5 : turn < -0.5;
    const glow = indicating ? (blinkOn ? LAMP.amber : LAMP.off) : lightsOn ? LAMP.beam : LAMP.drl;
    l.lensMat.emissive.lerp(glow, indicating ? 1 : 0.12);
    l.beamMat.uniforms.tint.value.lerp(lightsOn && !indicating ? LAMP.beam : LAMP.off, 0.12);
  });
  controls.update();
  renderer.render(scene, camera);
})();
