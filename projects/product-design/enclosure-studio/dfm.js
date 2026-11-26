// Real-time Design for Manufacturability (DFM) & Printability Analyzer

export function analyzeDFM(cfg, outerX, outerY, baseH, totalH, viewMode, volumeMm3) {
  const issues = [];
  const passes = [];

  // 1. Nozzle perimeter check (0.4 mm standard FDM nozzle)
  const perimeters = cfg.wall / 0.4;
  if (Math.abs(perimeters - Math.round(perimeters)) < 0.05 && cfg.wall >= 1.6) {
    passes.push(`Wall ${cfg.wall.toFixed(1)} mm = ${Math.round(perimeters)} clean 0.4 mm perimeters`);
  } else if (cfg.wall < 1.6) {
    issues.push({ level: 'warn', msg: `Wall ${cfg.wall.toFixed(1)} mm is thin (< 4 perimeters)` });
  } else {
    passes.push(`Wall ${cfg.wall.toFixed(1)} mm (${perimeters.toFixed(1)}× 0.4 mm nozzle)`);
  }

  // 2. Lid clearance check
  if (cfg.closure === 'lip') {
    if (cfg.lipClr < 0.10) {
      issues.push({ level: 'warn', msg: `Lid clearance ${cfg.lipClr.toFixed(2)} mm may bind on FDM` });
    } else if (cfg.lipClr <= 0.25) {
      passes.push(`Snap/sliding lid clearance ${cfg.lipClr.toFixed(2)} mm (optimal FDM)`);
    } else {
      issues.push({ level: 'warn', msg: `Lid clearance ${cfg.lipClr.toFixed(2)} mm may feel loose` });
    }
  } else {
    passes.push(`M3 heat-set bosses (Ø4.2 mm pocket, Ø3.4 mm lid bore)`);
  }

  // 3. Build plate fit (256 x 256 mm)
  const earExtra = cfg.mountEars ? 24 : 0;
  const plateX = viewMode === 'printbed' ? outerX * 2 + 10 : outerX;
  const plateY = outerY + earExtra;
  const fitsBed = plateX <= 256 && plateY <= 256;
  if (!fitsBed) {
    issues.push({ level: 'err', msg: `Footprint ${plateX.toFixed(0)}×${plateY.toFixed(0)} mm exceeds 256×256 mm bed` });
  }

  // 4. Cutout collision & margin checks
  const floorT = cfg.floorT;
  const lipEng = cfg.closure === 'lip' ? 3.5 : 0;
  const usableZMax = cfg.intZ - lipEng - 1.0;

  cfg.ports.forEach((port) => {
    const wallLen = (port.wall === 'front' || port.wall === 'rear')
      ? (cfg.pcbW + 2 * cfg.pcbClr)
      : (cfg.pcbL + 2 * cfg.pcbClr);
    const safeSpan = wallLen - 2 * Math.max(0, cfg.cornerR - cfg.wall);
    const halfW = port.w / 2;
    if (Math.abs(port.offset) + halfW > safeSpan / 2) {
      issues.push({ level: 'warn', msg: `"${port.label}" (${port.wall}) approaches corner fillet` });
    }
    const zBot = cfg.standH + cfg.pcbT + port.zFromPcb - port.h / 2;
    const zTop = zBot + port.h;
    if (zBot < 0.8) {
      issues.push({ level: 'err', msg: `"${port.label}" cuts into enclosure floor` });
    }
    if (zTop > usableZMax) {
      issues.push({ level: 'warn', msg: `"${port.label}" overlaps lid lip zone` });
    }
  });

  // 5. Volume, mass, filament length & rough print time
  const cm3 = Math.max(0.1, volumeMm3 / 1000);
  const gramsPLA = cm3 * 1.24;
  const filamentM = cm3 / (Math.PI * 0.875 * 0.875 * 10); // 1.75mm filament cross-section
  const estMinutes = Math.round(cm3 * 2.1 + 8);

  return {
    fitsBed,
    plateX,
    plateY,
    cm3,
    gramsPLA,
    filamentM,
    estMinutes,
    issues,
    passes,
    floorT,
  };
}
