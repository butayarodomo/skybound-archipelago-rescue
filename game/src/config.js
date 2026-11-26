export const MODES = {
  FREE: 'free',
  RESCUE: 'rescue',
  LANDING: 'landing',
  RINGS: 'rings',
};

export const GRAPHICS_PRESETS = {
  low: {
    shadowMapSize: 1024,
    treeCount: 380,
    cloudCount: 22,
    pixelRatioCap: 1.0,
    waterDetail: 48,
  },
  medium: {
    shadowMapSize: 2048,
    treeCount: 700,
    cloudCount: 38,
    pixelRatioCap: 1.5,
    waterDetail: 72,
  },
  high: {
    shadowMapSize: 2048,
    treeCount: 1100,
    cloudCount: 54,
    pixelRatioCap: 2.0,
    waterDetail: 96,
  },
};

export const RUNWAY = {
  centerX: 0,
  centerZ: 0,
  elevation: 6.0,
  length: 900,
  width: 36,
  headingDeg: 0,
  thresholdZ: 450,
  endZ: -450,
  apronWidth: 160,
  apronLength: 1020,
};

export const ISLANDS = [
  { id: 'pulau-pelangi', name: 'Pulau Pelangi', x: -180, z: 40, radius: 1150, maxHeight: 165 },
  { id: 'mount-api', name: 'Mount Api', x: 250, z: -2350, radius: 1050, maxHeight: 540, isVolcano: true },
  { id: 'emerald-atoll', name: 'Emerald Atoll', x: -1950, z: -1450, radius: 780, maxHeight: 210, hasVillage: true },
  { id: 'coral-cove', name: 'Coral Cove', x: 1850, z: -1550, radius: 850, maxHeight: 240, hasVillage: true, hasBeacon: true },
  { id: 'twin-peaks', name: 'Twin Peaks', x: 2100, z: 1250, radius: 920, maxHeight: 390 },
  { id: 'palm-cay', name: 'Palm Cay', x: -2050, z: 1350, radius: 620, maxHeight: 120, hasVillage: true },
];

export const AIRCRAFT_SPECS = {
  gearHeight: 1.65,
  bellyHeight: 0.9,
  minTakeoffSpeed: 32,
  stallSpeed: 26,
  cruiseSpeed: 68,
  maxSpeed: 118,
  maxFuel: 100,
};

export const DEFAULT_SETTINGS = {
  quality: 'high',
  volume: 0.75,
  muted: false,
  mouseEnabled: false,
  mouseSensitivity: 1.0,
  defaultCamera: 'chase',
};

export const MISSION_DEFS = {
  free: {
    start: { x: 0, y: 7.65, z: 370, headingDeg: 0, throttle: 0.0, gearDown: true, speed: 0 },
  },
  rescue: {
    start: { x: 0, y: 7.65, z: 370, headingDeg: 0, throttle: 0.0, gearDown: true, speed: 0 },
    checkpoints: [
      { x: 0, y: 140, z: -550, radius: 55, label: 'Climb Out' },
      { x: 120, y: 240, z: -1350, radius: 55, label: 'Strait Crossing' },
      { x: 580, y: 310, z: -1920, radius: 55, label: 'Volcano Ridge' },
      { x: 1180, y: 210, z: -1750, radius: 55, label: 'Coral Approach' },
      { x: 1620, y: 95, z: -1450, radius: 65, label: 'Rescue Drop Zone' },
    ],
    rescueZone: { x: 1680, y: 45, z: -1320, radius: 85, maxAltitude: 120, label: 'Coral Cove Survivors' },
  },
  landing: {
    start: { x: 0, y: 185, z: 1650, headingDeg: 0, throttle: 0.42, gearDown: true, speed: 54 },
    gates: [
      { x: 0, y: 145, z: 1250, radius: 52, label: 'Outer Gate' },
      { x: 0, y: 90, z: 850, radius: 46, label: 'Glideslope' },
      { x: 0, y: 38, z: 520, radius: 40, label: 'Short Final' },
    ],
  },
  rings: {
    start: { x: 0, y: 210, z: 650, headingDeg: 0, throttle: 0.72, gearDown: false, speed: 68 },
    rings: [
      { x: 0, y: 205, z: 120, radius: 46 },
      { x: 40, y: 230, z: -580, radius: 46 },
      { x: 180, y: 300, z: -1320, radius: 46 },
      { x: 320, y: 420, z: -2020, radius: 46 },
      { x: -250, y: 380, z: -2450, radius: 48 },
      { x: -1100, y: 260, z: -1950, radius: 48 },
      { x: -1650, y: 180, z: -1350, radius: 48 },
      { x: -950, y: 150, z: -650, radius: 50 },
    ],
  },
};
