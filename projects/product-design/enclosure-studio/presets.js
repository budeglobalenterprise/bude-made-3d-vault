// Real-world PCB footprints, mounting hole patterns (relative to PCB center),
// and standard connector cutout library (dimensions in mm).

export const CONNECTOR_LIB = {
  usbc:     { label: 'USB-C Receptacle',      shape: 'rect',   w: 9.2,  h: 3.4,  d: 0 },
  microusb: { label: 'Micro-USB',             shape: 'rect',   w: 8.0,  h: 3.2,  d: 0 },
  dc5521:   { label: 'DC Barrel 5.5×2.1',     shape: 'circle', w: 8.2,  h: 8.2,  d: 8.2 },
  rj45:     { label: 'RJ45 Ethernet',         shape: 'rect',   w: 16.2, h: 13.8, d: 0 },
  hdmi:     { label: 'HDMI / Micro-HDMI',     shape: 'rect',   w: 15.2, h: 6.2,  d: 0 },
  gx12:     { label: 'GX12 Aviation Plug',    shape: 'circle', w: 12.2, h: 12.2, d: 12.2 },
  term2p:   { label: '2-Pin Screw Terminal',  shape: 'rect',   w: 11.0, h: 8.5,  d: 0 },
  button12: { label: '12mm Tactile/Push Btn', shape: 'circle', w: 12.2, h: 12.2, d: 12.2 },
};

export const BOARD_PRESETS = {
  esp32: {
    name: 'ESP32-DevKitC',
    pcbL: 54.5,
    pcbW: 28.0,
    pcbT: 1.6,
    intZ: 18.0,
    standH: 4.0,
    screwD: 2.7,
    holes: [
      [-24.25, -11.5],
      [ 24.25, -11.5],
      [-24.25,  11.5],
      [ 24.25,  11.5],
    ],
    ports: [
      { id: 'p1', wall: 'front', label: 'USB-C / Micro-USB', shape: 'rect', offset: 0, w: 10.0, h: 4.5, zFromPcb: 2.2 },
    ],
  },
  rpi5: {
    name: 'Raspberry Pi 4 / 5',
    pcbL: 85.0,
    pcbW: 56.0,
    pcbT: 1.6,
    intZ: 25.0,
    standH: 5.0,
    screwD: 2.7,
    // Standard RPi 58 x 49 mm M2.5 mounting pattern offset from center
    holes: [
      [-39.0, -24.5],
      [ 19.0, -24.5],
      [-39.0,  24.5],
      [ 19.0,  24.5],
    ],
    ports: [
      { id: 'p1', wall: 'rear', label: 'RJ45 Ethernet',  shape: 'rect', offset: -17.5, w: 16.5, h: 14.0, zFromPcb: 7.0 },
      { id: 'p2', wall: 'rear', label: 'Dual USB-A 1',   shape: 'rect', offset:   2.5, w: 15.0, h: 16.0, zFromPcb: 8.0 },
      { id: 'p3', wall: 'rear', label: 'Dual USB-A 2',   shape: 'rect', offset:  20.0, w: 15.0, h: 16.0, zFromPcb: 8.0 },
      { id: 'p4', wall: 'left', label: 'USB-C Power',    shape: 'rect', offset: -31.0, w: 10.0, h: 4.2,  zFromPcb: 2.1 },
      { id: 'p5', wall: 'left', label: 'Micro-HDMI 0',   shape: 'rect', offset: -16.5, w: 8.0,  h: 4.0,  zFromPcb: 2.0 },
    ],
  },
  arduino_uno: {
    name: 'Arduino Uno R3',
    pcbL: 68.6,
    pcbW: 53.3,
    pcbT: 1.6,
    intZ: 22.0,
    standH: 4.0,
    screwD: 3.2,
    // Asymmetric Uno mounting holes relative to center
    holes: [
      [-20.3, -24.1],
      [-19.0,  24.1],
      [ 31.8, -11.4],
      [ 31.8,  16.5],
    ],
    ports: [
      { id: 'p1', wall: 'front', label: 'USB-B Port',    shape: 'rect',   offset: -11.0, w: 12.5, h: 11.5, zFromPcb: 5.8 },
      { id: 'p2', wall: 'front', label: 'DC Barrel 12V', shape: 'circle', offset:  17.5, w: 10.0, h: 10.0, zFromPcb: 5.5 },
    ],
  },
  lm2596: {
    name: 'LM2596 Buck Converter',
    pcbL: 43.0,
    pcbW: 21.0,
    pcbT: 1.6,
    intZ: 18.0,
    standH: 3.5,
    screwD: 3.2,
    holes: [
      [-17.5,  7.0],
      [ 17.5, -7.0],
    ],
    ports: [
      { id: 'p1', wall: 'front', label: 'IN+ / IN- Wire',   shape: 'circle', offset: 0, w: 7.5, h: 7.5, zFromPcb: 4.5 },
      { id: 'p2', wall: 'rear',  label: 'OUT+ / OUT- Wire', shape: 'circle', offset: 0, w: 7.5, h: 7.5, zFromPcb: 4.5 },
    ],
  },
  custom: {
    name: 'Custom PCB',
    pcbL: 70.0,
    pcbW: 50.0,
    pcbT: 1.6,
    intZ: 24.0,
    standH: 4.0,
    screwD: 3.2,
    holes: [
      [-31.0, -21.0],
      [ 31.0, -21.0],
      [-31.0,  21.0],
      [ 31.0,  21.0],
    ],
    ports: [
      { id: 'p1', wall: 'front', label: 'USB-C Power', shape: 'rect', offset: 0, w: 9.5, h: 3.8, zFromPcb: 2.0 },
    ],
  },
};
