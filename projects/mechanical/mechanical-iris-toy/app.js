import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';

const OUTER_R = 44.0;
const APERTURE_R = 26.0;
const BOX_H = 24.0;
const WALL_T = 3.2;
const BLADE_T = 2.4;
const PIVOT_R = 32.0;
const N_BLADES = 8;
const CAM_ARM = 11.5;

const wrap = document.getElementById('canvas-wrap');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, wrap.clientWidth / wrap.clientHeight, 0.5, 1500);
camera.position.set(0, 95, 115);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(wrap.clientWidth, wrap.clientHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
wrap.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

scene.add(new THREE.AmbientLight(0xdbeafe, 0.85));
const keyLight = new THREE.DirectionalLight(0xffffff, 1.3);
keyLight.position.set(80, 140, 90);
scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0xf59e0b, 0.5);
rimLight.position.set(-90, 50, -80);
scene.add(rimLight);

// 256x256 mm build plate
scene.add(new THREE.GridHelper(256, 16, 0xf59e0b, 0x1e293b));

const root = new THREE.Group();
root.rotation.x = -Math.PI / 2;
scene.add(root);

// Materials
const matBase  = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.25 });
const matBlade = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.32, metalness: 0.35 });
const matRing  = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, metalness: 0.3, transparent: true, opacity: 1.0 });

// 1. Base Cup
function createBaseGroup() {
  const grp = new THREE.Group();
  const shelfZ = BOX_H - BLADE_T - 4.0;

  // Floor
  const floorGeo = new THREE.CylinderGeometry(OUTER_R, OUTER_R, 2.4, 48);
  floorGeo.rotateX(Math.PI / 2);
  floorGeo.translate(0, 0, 1.2);
  grp.add(new THREE.Mesh(floorGeo, matBase));

  // Lower wall (floor to shelf)
  const lowerWallShape = new THREE.Shape();
  lowerWallShape.absarc(0, 0, OUTER_R, 0, Math.PI * 2, false);
  const lowerHole = new THREE.Path();
  lowerHole.absarc(0, 0, APERTURE_R, 0, Math.PI * 2, true);
  lowerWallShape.holes.push(lowerHole);
  const lowerGeo = new THREE.ExtrudeGeometry(lowerWallShape, { depth: shelfZ - 2.4, bevelEnabled: false, curveSegments: 48 });
  lowerGeo.translate(0, 0, 2.4);
  grp.add(new THREE.Mesh(lowerGeo, matBase));

  // Upper wall (shelf to top)
  const upperWallShape = new THREE.Shape();
  upperWallShape.absarc(0, 0, OUTER_R, 0, Math.PI * 2, false);
  const upperHole = new THREE.Path();
  upperHole.absarc(0, 0, OUTER_R - WALL_T, 0, Math.PI * 2, true);
  upperWallShape.holes.push(upperHole);
  const upperGeo = new THREE.ExtrudeGeometry(upperWallShape, { depth: BOX_H - shelfZ, bevelEnabled: false, curveSegments: 48 });
  upperGeo.translate(0, 0, shelfZ);
  grp.add(new THREE.Mesh(upperGeo, matBase));

  // 8 Pivot Pins
  const pinGeo = new THREE.CylinderGeometry(1.65, 1.65, BLADE_T - 0.2, 16);
  pinGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < N_BLADES; i++) {
    const a = (i * 2 * Math.PI) / N_BLADES;
    const pin = new THREE.Mesh(pinGeo, matBase);
    pin.position.set(PIVOT_R * Math.cos(a), PIVOT_R * Math.sin(a), shelfZ + (BLADE_T - 0.2) / 2);
    grp.add(pin);
  }
  return grp;
}

// 2. Single Crescent Blade
function createBladeGroup() {
  const grp = new THREE.Group();
  const s = new THREE.Shape();
  s.absarc(0, 0, 4.0, Math.PI * 0.65, Math.PI * 1.45, false);
  s.quadraticCurveTo(14, -4.5, 31.5, 12.8);
  s.quadraticCurveTo(21, 12.5, 11.5, 4.0);
  s.closePath();

  const hole = new THREE.Path();
  hole.absarc(0, 0, 1.9, 0, Math.PI * 2, true);
  s.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(s, { depth: BLADE_T, bevelEnabled: false, curveSegments: 24 });
  grp.add(new THREE.Mesh(geo, matBlade));

  // Top cam pin at [CAM_ARM, 0]
  const camPinGeo = new THREE.CylinderGeometry(1.65, 1.65, 2.8, 16);
  camPinGeo.rotateX(Math.PI / 2);
  const camPin = new THREE.Mesh(camPinGeo, matBlade);
  camPin.position.set(CAM_ARM, 0, BLADE_T + 1.4);
  grp.add(camPin);

  return grp;
}

// 3. Slotted Cam Ring
function createCamRingGroup() {
  const grp = new THREE.Group();
  const ringH = 4.0;
  const s = new THREE.Shape();
  s.absarc(0, 0, OUTER_R, 0, Math.PI * 2, false);
  const centerHole = new THREE.Path();
  centerHole.absarc(0, 0, APERTURE_R, 0, Math.PI * 2, true);
  s.holes.push(centerHole);

  for (let i = 0; i < N_BLADES; i++) {
    const a = (i * 2 * Math.PI) / N_BLADES;
    const r1 = APERTURE_R + 2.0;
    const r2 = OUTER_R - WALL_T - 2.2;
    const slotW = 2.0;
    const nx = -Math.sin(a) * slotW;
    const ny =  Math.cos(a) * slotW;
    const slot = new THREE.Path();
    slot.moveTo(r1 * Math.cos(a) + nx, r1 * Math.sin(a) + ny);
    slot.lineTo(r2 * Math.cos(a) + nx, r2 * Math.sin(a) + ny);
    slot.lineTo(r2 * Math.cos(a) - nx, r2 * Math.sin(a) - ny);
    slot.lineTo(r1 * Math.cos(a) - nx, r1 * Math.sin(a) - ny);
    slot.closePath();
    s.holes.push(slot);
  }

  const geo = new THREE.ExtrudeGeometry(s, { depth: ringH, bevelEnabled: false, curveSegments: 48 });
  grp.add(new THREE.Mesh(geo, matRing));
  return grp;
}

const baseGroup = createBaseGroup();
const camRingGroup = createCamRingGroup();
const bladeGroups = Array.from({ length: N_BLADES }, () => createBladeGroup());

root.add(baseGroup, camRingGroup, ...bladeGroups);

// State
let viewMode = 'assembled';
let autoCycle = true;
let phase = 0.55;

const elAp = document.getElementById('aperture');
const elSp = document.getElementById('speed');
const elAuto = document.getElementById('autoCycle');

elAp.oninput = () => {
  autoCycle = false;
  elAuto.classList.remove('active');
  elAuto.textContent = 'Auto-Cycle: OFF';
  updateKinematics();
};

elAuto.onclick = () => {
  autoCycle = !autoCycle;
  elAuto.classList.toggle('active', autoCycle);
  elAuto.textContent = autoCycle ? 'Auto-Cycle: ON' : 'Auto-Cycle: OFF';
};

document.getElementById('xray').onchange = (e) => {
  matRing.opacity = e.target.checked ? 0.35 : 1.0;
};

document.querySelectorAll('#viewMode button').forEach((btn) => {
  btn.onclick = () => {
    document.querySelectorAll('#viewMode button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    viewMode = btn.dataset.mode;
    updateKinematics();
  };
});

function updateKinematics() {
  const pct = parseFloat(elAp.value) / 100;
  document.getElementById('vOpen').textContent = `${Math.round(pct * 100)}%`;
  document.getElementById('vSpeed').textContent = `${parseFloat(elSp.value).toFixed(1)}×`;

  const shelfZ = BOX_H - BLADE_T - 4.0;
  // Blade swing from closed (142 deg) to open (86 deg)
  const bladeLocalDeg = 142 - pct * 56;
  const bladeLocalRad = (bladeLocalDeg * Math.PI) / 180;

  if (viewMode === 'printbed') {
    baseGroup.position.set(-OUTER_R - 6, 0, 0);
    camRingGroup.position.set(OUTER_R + 6, 0, 0);
    camRingGroup.rotation.z = 0;
    bladeGroups.forEach((b, i) => {
      const col = i % 4, row = Math.floor(i / 4);
      b.position.set(-55 + col * 36, -OUTER_R - 22 - row * 24, 0);
      b.rotation.z = 0;
    });
    return;
  }

  baseGroup.position.set(0, 0, 0);
  const explodeBlade = viewMode === 'exploded' ? 16 : 0;
  const explodeRing  = viewMode === 'exploded' ? 36 : 0;

  // Compute exact cam pin polar angle for blade 0 so the cam ring's slot tracks the pin!
  const cx = PIVOT_R + CAM_ARM * Math.cos(bladeLocalRad);
  const cy = CAM_ARM * Math.sin(bladeLocalRad);
  const camSlotAngle = Math.atan2(cy, cx);

  camRingGroup.position.set(0, 0, shelfZ + BLADE_T + 0.3 + explodeRing);
  camRingGroup.rotation.z = camSlotAngle;

  bladeGroups.forEach((b, i) => {
    const a = (i * 2 * Math.PI) / N_BLADES;
    // Slight 0.04 mm stagger in Z avoids Z-fighting in WebGL
    b.position.set(PIVOT_R * Math.cos(a), PIVOT_R * Math.sin(a), shelfZ + explodeBlade + (i % 2) * 0.04);
    b.rotation.z = a + bladeLocalRad;
  });
}

function exportSTL(group, filename) {
  const exporter = new STLExporter();
  group.updateMatrixWorld(true);
  const bin = exporter.parse(group, { binary: true });
  const blob = new Blob([bin], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

document.getElementById('expBase').onclick  = () => exportSTL(baseGroup, 'iris_base.stl');
document.getElementById('expRing').onclick  = () => exportSTL(camRingGroup, 'iris_cam_ring.stl');
document.getElementById('expBlade').onclick = () => exportSTL(bladeGroups[0], 'iris_blade.stl');
document.getElementById('expPlate').onclick = () => {
  const prev = viewMode;
  viewMode = 'printbed';
  updateKinematics();
  exportSTL(root, 'iris_full_plate.stl');
  viewMode = prev;
  updateKinematics();
};

addEventListener('resize', () => {
  camera.aspect = wrap.clientWidth / wrap.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(wrap.clientWidth, wrap.clientHeight);
});

updateKinematics();
(function animate() {
  requestAnimationFrame(animate);
  if (autoCycle && viewMode !== 'printbed') {
    phase += 0.025 * parseFloat(elSp.value);
    elAp.value = ((Math.sin(phase) * 0.5 + 0.5) * 100).toFixed(0);
    updateKinematics();
  }
  controls.update();
  renderer.render(scene, camera);
})();
