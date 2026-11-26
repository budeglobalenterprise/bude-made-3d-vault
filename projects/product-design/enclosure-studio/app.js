import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { BOARD_PRESETS, CONNECTOR_LIB } from './presets.js';
import { buildEnclosureMeshes } from './geometry.js';
import { analyzeDFM } from './dfm.js';
import { generateOpenSCAD } from './scad-gen.js';

// Application State
let state = {
  preset: 'esp32',
  pcbL: 54.5,
  pcbW: 28.0,
  pcbT: 1.6,
  intZ: 18.0,
  pcbClr: 1.0,
  wall: 2.4,
  floorT: 2.0,
  lidT: 2.0,
  cornerR: 4.0,
  closure: 'lip',
  lipClr: 0.15,
  standH: 4.0,
  screwD: 2.7,
  mountEars: false,
  topVents: true,
  xray: false,
  holes: structuredClone(BOARD_PRESETS.esp32.holes),
  ports: structuredClone(BOARD_PRESETS.esp32.ports),
};
let viewMode = 'assembled';
let currentMeshes = null;

// Scene & Renderer
const wrap = document.getElementById('canvas-wrap');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, wrap.clientWidth / wrap.clientHeight, 0.5, 2000);
camera.position.set(110, 95, 130);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(wrap.clientWidth, wrap.clientHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.localClippingEnabled = true;
wrap.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

const clipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 500);

// Lights & Build Plate
scene.add(new THREE.AmbientLight(0xcbd5e1, 0.9));
const dir1 = new THREE.DirectionalLight(0xffffff, 1.25);
dir1.position.set(120, 180, 100);
scene.add(dir1);
const dir2 = new THREE.DirectionalLight(0x38bdf8, 0.45);
dir2.position.set(-100, 60, -120);
scene.add(dir2);

scene.add(new THREE.GridHelper(256, 16, 0x0ea5e9, 0x1e293b));
scene.add(new THREE.LineLoop(
  new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-128, 0.05, -128),
    new THREE.Vector3( 128, 0.05, -128),
    new THREE.Vector3( 128, 0.05,  128),
    new THREE.Vector3(-128, 0.05,  128),
  ]),
  new THREE.LineBasicMaterial({ color: 0x0ea5e9 })
));

const displayRoot = new THREE.Group();
displayRoot.rotation.x = -Math.PI / 2;
scene.add(displayRoot);

// Populate Connector Library dropdown
const libSel = document.getElementById('connectorLib');
Object.entries(CONNECTOR_LIB).forEach(([k, v]) => {
  const opt = document.createElement('option');
  opt.value = k;
  opt.textContent = v.label;
  libSel.appendChild(opt);
});

function syncInputsFromState() {
  ['pcbL', 'pcbW', 'intZ', 'pcbClr', 'wall', 'cornerR', 'lipClr', 'standH'].forEach((id) => {
    document.getElementById(id).value = state[id];
  });
  document.getElementById('closure').value   = state.closure;
  document.getElementById('screwD').value    = String(state.screwD);
  document.getElementById('mountEars').checked = state.mountEars;
  document.getElementById('topVents').checked  = state.topVents;
  document.getElementById('xray').checked      = state.xray;
  document.getElementById('preset').value      = state.preset;
}

function readInputsToState() {
  const num = (id, min) => Math.max(min, parseFloat(document.getElementById(id).value) || min);
  state.pcbL    = num('pcbL', 20);
  state.pcbW    = num('pcbW', 20);
  state.intZ    = num('intZ', 10);
  state.pcbClr  = num('pcbClr', 0.4);
  state.wall    = num('wall', 1.2);
  state.cornerR = num('cornerR', 0.8);
  state.lipClr  = num('lipClr', 0.05);
  state.standH  = num('standH', 2.0);
  state.closure = document.getElementById('closure').value;
  state.screwD  = parseFloat(document.getElementById('screwD').value);
  state.mountEars = document.getElementById('mountEars').checked;
  state.topVents  = document.getElementById('topVents').checked;
  state.xray      = document.getElementById('xray').checked;

  if (state.preset === 'custom') {
    const sx = state.pcbL / 2 - 4, sy = state.pcbW / 2 - 4;
    state.holes = [[-sx, -sy], [sx, -sy], [-sx, sy], [sx, sy]];
  }
}

function renderPortList() {
  const list = document.getElementById('portList');
  list.innerHTML = '';
  state.ports.forEach((port, idx) => {
    const card = document.createElement('div');
    card.className = 'port-card';
    card.innerHTML = `
      <div class="port-head">
        <input type="text" value="${port.label}" data-k="label">
        <button class="port-del" title="Remove port">✕</button>
      </div>
      <div class="port-grid">
        <label>Wall
          <select data-k="wall">
            <option value="front" ${port.wall === 'front' ? 'selected' : ''}>Front (-X)</option>
            <option value="rear"  ${port.wall === 'rear'  ? 'selected' : ''}>Rear (+X)</option>
            <option value="left"  ${port.wall === 'left'  ? 'selected' : ''}>Left (-Y)</option>
            <option value="right" ${port.wall === 'right' ? 'selected' : ''}>Right (+Y)</option>
          </select>
        </label>
        <label>Shape
          <select data-k="shape">
            <option value="rect"   ${port.shape === 'rect'   ? 'selected' : ''}>Rect</option>
            <option value="circle" ${port.shape === 'circle' ? 'selected' : ''}>Circle</option>
          </select>
        </label>
        <label>Offset (mm)<input type="number" step="0.5" value="${port.offset}" data-k="offset"></label>
        <label>${port.shape === 'circle' ? 'Dia (mm)' : 'Width (mm)'}<input type="number" min="1" step="0.5" value="${port.w}" data-k="w"></label>
        <label>${port.shape === 'circle' ? '—' : 'Height (mm)'}<input type="number" min="1" step="0.5" value="${port.h}" data-k="h" ${port.shape === 'circle' ? 'disabled' : ''}></label>
        <label>Z / PCB (mm)<input type="number" step="0.5" value="${port.zFromPcb}" data-k="zFromPcb"></label>
      </div>
    `;
    card.querySelector('.port-del').onclick = () => {
      state.ports.splice(idx, 1);
      renderPortList();
      rebuild();
    };
    card.querySelectorAll('input, select').forEach((el) => {
      el.addEventListener('input', () => {
        const k = el.dataset.k;
        port[k] = (el.type === 'number') ? (parseFloat(el.value) || 0) : el.value;
        if (k === 'shape') {
          if (port.shape === 'circle') port.h = port.w;
          renderPortList();
        }
        rebuild();
      });
    });
    list.appendChild(card);
  });
}

function rebuild() {
  displayRoot.clear();

  const matBase = new THREE.MeshStandardMaterial({
    color: 0x334155, roughness: 0.45, metalness: 0.15,
    transparent: state.xray, opacity: state.xray ? 0.35 : 1.0,
    side: THREE.DoubleSide, clippingPlanes: [clipPlane]
  });
  const matLid = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9, roughness: 0.38, metalness: 0.2,
    transparent: state.xray, opacity: state.xray ? 0.45 : 1.0,
    side: THREE.DoubleSide, clippingPlanes: [clipPlane]
  });

  currentMeshes = buildEnclosureMeshes(state, matBase, matLid);
  const { baseGroup, lidGroup, outerX, outerY, baseH, totalH, volumeMm3 } = currentMeshes;

  // Section cut plane range
  const cutPct = parseFloat(document.getElementById('sectionCut').value) / 100;
  const maxSpan = (viewMode === 'printbed' ? outerX + 10 : outerX / 2) + 10;
  clipPlane.constant = -maxSpan + cutPct * (maxSpan * 2);

  // Ghost PCB with mounting hole pads
  if (state.xray) {
    const pcbGrp = new THREE.Group();
    const pcbMesh = new THREE.Mesh(
      new THREE.BoxGeometry(state.pcbL, state.pcbW, state.pcbT),
      new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.5, transparent: true, opacity: 0.85 })
    );
    pcbMesh.position.z = state.floorT + state.standH + state.pcbT / 2;
    pcbGrp.add(pcbMesh);
    state.holes.forEach(([hx, hy]) => {
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(2.2, 2.2, state.pcbT + 0.2, 16),
        new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
      );
      pad.rotation.x = Math.PI / 2;
      pad.position.set(hx, hy, state.floorT + state.standH + state.pcbT / 2);
      pcbGrp.add(pad);
    });
    pcbGrp.userData.nonExport = true;
    baseGroup.add(pcbGrp);
  }

  // Layout mode
  if (viewMode === 'printbed') {
    baseGroup.position.set(-outerX / 2 - 5, 0, 0);
    lidGroup.position.set( outerX / 2 + 5, 0, 0);
  } else if (viewMode === 'exploded') {
    lidGroup.rotation.x = Math.PI;
    lidGroup.position.set(0, 0, baseH + state.lidT + 26);
  } else {
    lidGroup.rotation.x = Math.PI;
    lidGroup.position.set(0, 0, baseH + state.lidT);
  }

  displayRoot.add(baseGroup, lidGroup);

  // Telemetry & DFM
  const dfm = analyzeDFM(state, outerX, outerY, baseH, totalH, viewMode, volumeMm3);
  document.getElementById('mOuter').textContent = `${outerX.toFixed(1)} × ${outerY.toFixed(1)} × ${totalH.toFixed(1)} mm`;
  const mFit = document.getElementById('mFit');
  mFit.textContent = dfm.fitsBed ? `FITS (${dfm.plateX.toFixed(0)}×${dfm.plateY.toFixed(0)} mm)` : `EXCEEDS (${dfm.plateX.toFixed(0)}×${dfm.plateY.toFixed(0)} mm)`;
  mFit.className = dfm.fitsBed ? 'ok' : 'warn';
  document.getElementById('mMass').textContent = `${dfm.cm3.toFixed(1)} cm³ · ${dfm.gramsPLA.toFixed(1)} g · ${dfm.filamentM.toFixed(1)} m`;
  document.getElementById('mTime').textContent = `~${dfm.estMinutes} min`;

  const dfmList = document.getElementById('dfmList');
  dfmList.innerHTML = '';
  dfm.issues.forEach((it) => {
    const d = document.createElement('div');
    d.className = `dfm-item ${it.level}`;
    d.textContent = `⚠ ${it.msg}`;
    dfmList.appendChild(d);
  });
  dfm.passes.forEach((msg) => {
    const d = document.createElement('div');
    d.className = 'dfm-item';
    d.textContent = `✓ ${msg}`;
    dfmList.appendChild(d);
  });
}

function downloadBlob(data, filename, mime = 'application/octet-stream') {
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function exportSTL(group, filename) {
  const exporter = new STLExporter();
  const clone = group.clone();
  clone.traverse((obj) => {
    if (obj.userData?.nonExport && obj.parent) obj.parent.remove(obj);
  });
  clone.updateMatrixWorld(true);
  downloadBlob(exporter.parse(clone, { binary: true }), filename);
}

// Event Wiring
document.getElementById('preset').addEventListener('change', (e) => {
  const p = BOARD_PRESETS[e.target.value];
  if (!p) return;
  state.preset = e.target.value;
  state.pcbL = p.pcbL; state.pcbW = p.pcbW; state.pcbT = p.pcbT;
  state.intZ = p.intZ; state.standH = p.standH; state.screwD = p.screwD;
  state.holes = structuredClone(p.holes);
  state.ports = structuredClone(p.ports);
  syncInputsFromState();
  renderPortList();
  rebuild();
});

document.querySelectorAll('.left-panel input, .left-panel select:not(#preset), #xray, #sectionCut').forEach((el) => {
  el.addEventListener('input', () => {
    readInputsToState();
    rebuild();
  });
});

document.getElementById('addPort').onclick = () => {
  const spec = CONNECTOR_LIB[libSel.value];
  state.ports.push({
    id: 'p' + Date.now(),
    wall: 'front',
    label: spec.label,
    shape: spec.shape,
    offset: 0,
    w: spec.w,
    h: spec.h,
    zFromPcb: spec.h / 2 + 1.0,
  });
  renderPortList();
  rebuild();
};

document.querySelectorAll('#viewMode button').forEach((btn) => {
  btn.onclick = () => {
    document.querySelectorAll('#viewMode button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    viewMode = btn.dataset.mode;
    rebuild();
  };
});

document.querySelectorAll('.cam-pills button').forEach((btn) => {
  btn.onclick = () => {
    const m = btn.dataset.cam;
    if (m === 'iso')   camera.position.set(110, 95, 130);
    if (m === 'top')   camera.position.set(0, 170, 0.1);
    if (m === 'front') camera.position.set(0, 22, 160);
    if (m === 'side')  camera.position.set(160, 22, 0);
    controls.target.set(0, 12, 0);
    controls.update();
  };
});

document.getElementById('expBase').onclick = () => exportSTL(currentMeshes.baseGroup, 'enclosure_base.stl');
document.getElementById('expLid').onclick  = () => exportSTL(currentMeshes.lidGroup,  'enclosure_lid.stl');
document.getElementById('expBoth').onclick = () => {
  const plate = new THREE.Group();
  const b = currentMeshes.baseGroup.clone();
  const l = currentMeshes.lidGroup.clone();
  b.rotation.set(0, 0, 0); l.rotation.set(0, 0, 0);
  b.position.set(-currentMeshes.outerX / 2 - 5, 0, 0);
  l.position.set( currentMeshes.outerX / 2 + 5, 0, 0);
  plate.add(b, l);
  exportSTL(plate, 'enclosure_plate.stl');
};
document.getElementById('expScad').onclick = () => downloadBlob(generateOpenSCAD(state), 'enclosure_custom.scad', 'text/plain');

document.getElementById('saveJson').onclick = () => downloadBlob(JSON.stringify(state, null, 2), 'enclosure_profile.json', 'application/json');
document.getElementById('loadJsonBtn').onclick = () => document.getElementById('loadJsonFile').click();
document.getElementById('loadJsonFile').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  state = { ...state, ...JSON.parse(await f.text()) };
  syncInputsFromState();
  renderPortList();
  rebuild();
});

addEventListener('resize', () => {
  camera.aspect = wrap.clientWidth / wrap.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(wrap.clientWidth, wrap.clientHeight);
});

syncInputsFromState();
renderPortList();
rebuild();
(function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
})();
