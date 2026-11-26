import * as THREE from 'three';

export function roundedRectShape(w, h, r) {
  const shape = new THREE.Shape();
  const rr = Math.min(r, Math.min(w, h) / 2 - 0.1);
  const hw = w / 2, hh = h / 2;
  shape.moveTo(-hw + rr, -hh);
  shape.lineTo( hw - rr, -hh);
  shape.quadraticCurveTo( hw, -hh,  hw, -hh + rr);
  shape.lineTo( hw,  hh - rr);
  shape.quadraticCurveTo( hw,  hh,  hw - rr,  hh);
  shape.lineTo(-hw + rr,  hh);
  shape.quadraticCurveTo(-hw,  hh, -hw,  hh - rr);
  shape.lineTo(-hw, -hh + rr);
  shape.quadraticCurveTo(-hw, -hh, -hw + rr, -hh);
  return shape;
}

export function roundedRectPath(w, h, r) {
  const path = new THREE.Path();
  const rr = Math.min(r, Math.min(w, h) / 2 - 0.1);
  const hw = w / 2, hh = h / 2;
  path.moveTo(-hw + rr, -hh);
  path.lineTo( hw - rr, -hh);
  path.quadraticCurveTo( hw, -hh,  hw, -hh + rr);
  path.lineTo( hw,  hh - rr);
  path.quadraticCurveTo( hw,  hh,  hw - rr,  hh);
  path.lineTo(-hw + rr,  hh);
  path.quadraticCurveTo(-hw,  hh, -hw,  hh - rr);
  path.lineTo(-hw, -hh + rr);
  path.quadraticCurveTo(-hw, -hh, -hw + rr, -hh);
  return path;
}

function extrudeZ(shape, depth, z = 0) {
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 20 });
  geo.translate(0, 0, z);
  return geo;
}

function buildCornerArcGeo(rOut, rIn, startAngle, height, zOffset) {
  const s = new THREE.Shape();
  const endAngle = startAngle + Math.PI / 2;
  s.absarc(0, 0, rOut, startAngle, endAngle, false);
  s.lineTo(rIn * Math.cos(endAngle), rIn * Math.sin(endAngle));
  s.absarc(0, 0, rIn, endAngle, startAngle, true);
  s.closePath();
  return extrudeZ(s, height, zOffset);
}

function buildWallPanelGeo(span, height, thickness, wallPorts, pcbZFromFloor) {
  const s = new THREE.Shape();
  s.moveTo(-span / 2, 0);
  s.lineTo( span / 2, 0);
  s.lineTo( span / 2, height);
  s.lineTo(-span / 2, height);
  s.closePath();

  let cutArea = 0;
  wallPorts.forEach((p) => {
    const zCenter = pcbZFromFloor + p.zFromPcb;
    if (p.shape === 'circle') {
      const r = Math.min(p.w / 2, span / 2 - 0.4, height / 2 - 0.4);
      const u = Math.max(-span / 2 + r + 0.3, Math.min(span / 2 - r - 0.3, p.offset));
      const z = Math.max(r + 0.3, Math.min(height - r - 0.3, zCenter));
      if (r > 0.4) {
        const hole = new THREE.Path();
        hole.absarc(u, z, r, 0, Math.PI * 2, true);
        s.holes.push(hole);
        cutArea += Math.PI * r * r;
      }
    } else {
      const hw = Math.min(p.w / 2, span / 2 - 0.4);
      const hh = Math.min(p.h / 2, height / 2 - 0.4);
      const u = Math.max(-span / 2 + hw + 0.3, Math.min(span / 2 - hw - 0.3, p.offset));
      const z = Math.max(hh + 0.3, Math.min(height - hh - 0.3, zCenter));
      if (hw > 0.3 && hh > 0.3) {
        const hole = new THREE.Path();
        hole.moveTo(u - hw, z - hh);
        hole.lineTo(u - hw, z + hh);
        hole.lineTo(u + hw, z + hh);
        hole.lineTo(u + hw, z - hh);
        hole.closePath();
        s.holes.push(hole);
        cutArea += 4 * hw * hh;
      }
    }
  });

  const geo = new THREE.ExtrudeGeometry(s, { depth: thickness, bevelEnabled: false, curveSegments: 20 });
  return { geo, cutArea };
}

export function buildEnclosureMeshes(cfg, matBase, matLid) {
  const innerX = cfg.pcbL + 2 * cfg.pcbClr;
  const innerY = cfg.pcbW + 2 * cfg.pcbClr;
  const outerX = innerX + 2 * cfg.wall;
  const outerY = innerY + 2 * cfg.wall;
  const baseH  = cfg.floorT + cfg.intZ;
  const rOut   = Math.min(cfg.cornerR, Math.min(outerX, outerY) / 2 - 0.5);
  const rIn    = Math.max(0.4, rOut - cfg.wall);
  const pcbZFromFloor = cfg.standH + cfg.pcbT;

  const baseGroup = new THREE.Group();
  const lidGroup  = new THREE.Group();

  // 1. Base Floor
  baseGroup.add(new THREE.Mesh(extrudeZ(roundedRectShape(outerX, outerY, rOut), cfg.floorT, 0), matBase));

  // 2. Four Rounded Corner Pillars
  const cx = outerX / 2 - rOut;
  const cy = outerY / 2 - rOut;
  const corners = [
    [ cx,  cy, 0],
    [-cx,  cy, Math.PI / 2],
    [-cx, -cy, Math.PI],
    [ cx, -cy, 3 * Math.PI / 2],
  ];
  corners.forEach(([x, y, ang]) => {
    const m = new THREE.Mesh(buildCornerArcGeo(rOut, rIn, ang, cfg.intZ, cfg.floorT), matBase);
    m.position.set(x, y, 0);
    baseGroup.add(m);
  });

  // 3. Four Planar Walls with Real Port Cutouts
  const spanX = Math.max(4, outerX - 2 * rOut);
  const spanY = Math.max(4, outerY - 2 * rOut);
  let totalCutArea = 0;

  // Front (-X): local u maps to +Y
  {
    const { geo, cutArea } = buildWallPanelGeo(spanY, cfg.intZ, cfg.wall, cfg.ports.filter(p => p.wall === 'front'), pcbZFromFloor);
    totalCutArea += cutArea;
    geo.rotateX(Math.PI / 2);
    geo.rotateZ(Math.PI / 2);
    geo.translate(-outerX / 2 + cfg.wall, 0, cfg.floorT);
    baseGroup.add(new THREE.Mesh(geo, matBase));
  }
  // Rear (+X): local u maps to +Y
  {
    const { geo, cutArea } = buildWallPanelGeo(spanY, cfg.intZ, cfg.wall, cfg.ports.filter(p => p.wall === 'rear'), pcbZFromFloor);
    totalCutArea += cutArea;
    geo.rotateX(Math.PI / 2);
    geo.rotateZ(Math.PI / 2);
    geo.translate(outerX / 2, 0, cfg.floorT);
    baseGroup.add(new THREE.Mesh(geo, matBase));
  }
  // Left (-Y): local u maps to +X
  {
    const { geo, cutArea } = buildWallPanelGeo(spanX, cfg.intZ, cfg.wall, cfg.ports.filter(p => p.wall === 'left'), pcbZFromFloor);
    totalCutArea += cutArea;
    geo.rotateX(Math.PI / 2);
    geo.translate(0, -outerY / 2 + cfg.wall, cfg.floorT);
    baseGroup.add(new THREE.Mesh(geo, matBase));
  }
  // Right (+Y): local u maps to +X
  {
    const { geo, cutArea } = buildWallPanelGeo(spanX, cfg.intZ, cfg.wall, cfg.ports.filter(p => p.wall === 'right'), pcbZFromFloor);
    totalCutArea += cutArea;
    geo.rotateX(Math.PI / 2);
    geo.translate(0, outerY / 2, cfg.floorT);
    baseGroup.add(new THREE.Mesh(geo, matBase));
  }

  // 4. PCB Standoffs at real board mounting hole coordinates
  const standShape = new THREE.Shape();
  standShape.absarc(0, 0, 3.0, 0, Math.PI * 2, false);
  const bore = new THREE.Path();
  bore.absarc(0, 0, cfg.screwD / 2, 0, Math.PI * 2, true);
  standShape.holes.push(bore);
  const standGeo = extrudeZ(standShape, cfg.standH, cfg.floorT);

  cfg.holes.forEach(([hx, hy]) => {
    const m = new THREE.Mesh(standGeo, matBase);
    m.position.set(hx, hy, 0);
    baseGroup.add(m);
  });

  // 5. Optional M3 Heat-Set Insert Corner Bosses
  const bx = innerX / 2 - 3.6;
  const by = innerY / 2 - 3.6;
  if (cfg.closure === 'm3') {
    const bossSolidH = Math.max(2, cfg.intZ - 6.0);
    const bossSolidShape = new THREE.Shape();
    bossSolidShape.absarc(0, 0, 3.6, 0, Math.PI * 2, false);
    const bossSolidGeo = extrudeZ(bossSolidShape, bossSolidH, cfg.floorT);

    const bossPocketShape = new THREE.Shape();
    bossPocketShape.absarc(0, 0, 3.6, 0, Math.PI * 2, false);
    const pocketHole = new THREE.Path();
    pocketHole.absarc(0, 0, 2.1, 0, Math.PI * 2, true);
    bossPocketShape.holes.push(pocketHole);
    const bossPocketGeo = extrudeZ(bossPocketShape, 6.0, cfg.floorT + bossSolidH);

    [[-bx, -by], [bx, -by], [-bx, by], [bx, by]].forEach(([x, y]) => {
      const m1 = new THREE.Mesh(bossSolidGeo, matBase);
      const m2 = new THREE.Mesh(bossPocketGeo, matBase);
      m1.position.set(x, y, 0);
      m2.position.set(x, y, 0);
      baseGroup.add(m1, m2);
    });
  }

  // 6. Optional Side Wall-Mount Ears
  if (cfg.mountEars) {
    const earShape = roundedRectShape(22, 12, 3.0);
    const earHole = new THREE.Path();
    earHole.absarc(0, 0, 2.1, 0, Math.PI * 2, true);
    earShape.holes.push(earHole);
    const earGeo = extrudeZ(earShape, 3.2, 0);
    [-1, 1].forEach((sy) => {
      const ear = new THREE.Mesh(earGeo, matBase);
      ear.position.set(0, sy * (outerY / 2 + 4.5), 0);
      baseGroup.add(ear);
    });
  }

  // 7. Lid Plate (with optional vents & M3 screw holes)
  const lidShape = roundedRectShape(outerX, outerY, rOut);
  if (cfg.closure === 'm3') {
    [[-bx, -by], [bx, -by], [-bx, by], [bx, by]].forEach(([x, y]) => {
      const h = new THREE.Path();
      h.absarc(x, y, 1.7, 0, Math.PI * 2, true);
      lidShape.holes.push(h);
    });
  }
  if (cfg.topVents) {
    const nSlots = 5;
    const slotLen = Math.max(8, innerY * 0.55);
    const slotW = 2.0;
    const pitch = Math.min(6.0, (innerX * 0.55) / nSlots);
    for (let i = 0; i < nSlots; i++) {
      const x = (i - (nSlots - 1) / 2) * pitch;
      const v = new THREE.Path();
      v.moveTo(x - slotW / 2, -slotLen / 2);
      v.lineTo(x + slotW / 2, -slotLen / 2);
      v.lineTo(x + slotW / 2,  slotLen / 2);
      v.lineTo(x - slotW / 2,  slotLen / 2);
      v.closePath();
      lidShape.holes.push(v);
    }
  }
  lidGroup.add(new THREE.Mesh(extrudeZ(lidShape, cfg.lidT, 0), matLid));

  // 8. Stepped Alignment Lip (when closure === 'lip')
  if (cfg.closure === 'lip') {
    const lipH = 3.5;
    const lipX = innerX - 2 * cfg.lipClr;
    const lipY = innerY - 2 * cfg.lipClr;
    const lipWall = 1.4;
    const lipShape = roundedRectShape(lipX, lipY, Math.max(0.4, rIn));
    lipShape.holes.push(roundedRectPath(lipX - 2 * lipWall, lipY - 2 * lipWall, Math.max(0.2, rIn - lipWall)));
    lidGroup.add(new THREE.Mesh(extrudeZ(lipShape, lipH, cfg.lidT), matLid));
  }

  // Analytical volume (mm^3)
  const volumeMm3 =
    (outerX * outerY - innerX * innerY) * cfg.intZ -
    totalCutArea * cfg.wall +
    outerX * outerY * (cfg.floorT + cfg.lidT) +
    cfg.holes.length * Math.PI * (9 - (cfg.screwD / 2) ** 2) * cfg.standH +
    (cfg.mountEars ? 2 * (22 * 12 - Math.PI * 2.1 * 2.1) * 3.2 : 0);

  return { baseGroup, lidGroup, outerX, outerY, baseH, totalH: baseH + cfg.lidT, volumeMm3 };
}
