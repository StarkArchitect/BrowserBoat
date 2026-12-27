export const CINEMATIC_FPS = 60;
export const CINEMATIC_DURATION = 26.0;
export const CINEMATIC_TOTAL_FRAMES = 1560;

export const SHOT_DEFS = [
  { id: 1, name: 'ACCELERATION', start: 0.0, end: 2.28, camera: 'rear-low' },
  { id: 2, name: 'THE FIRST SHEAR', start: 2.28, end: 5.52, camera: 'rear-shear' },
  { id: 3, name: 'FALLING GLASS & SKYWALK', start: 5.52, end: 9.54, camera: 'side-skywalk' },
  { id: 4, name: 'THE ESCAPE LINE', start: 9.54, end: 14.55, camera: 'rear-escape' },
  { id: 5, name: 'THE JUMP', start: 14.55, end: 18.23, camera: 'jump-sequence' },
  { id: 6, name: 'LANDING & RECOVERY', start: 18.23, end: 21.65, camera: 'rear-landing' },
  { id: 7, name: 'THE REAL DESTINATION', start: 21.65, end: 26.0, camera: 'tunnel-finale' }
];

export const HERO_CUT_FRAME = 910; // 15.1667s — switch to front tracking camera
export const SIGNATURE_COVER_TIME = 17.707;
export const PRE_LANDING_CUT_FRAME = 1084; // 18.0667s — cut back to low rear tracking camera
export const SAFE_LINE_TIME = 24.81;

export const STATIONS = {
  LEAD_IN: -220,
  START: 0,
  CABLE_CAR_PASS: 68,
  CIVIC_PLAZA: 455,
  SKYWALK: 547,
  WATER_MAIN: 666,
  RAMP_START: 816.53,
  RAMP_END: 896.99,
  RAMP_RISE: 2.65,
  FAR_DECK_START: 963.32,
  SAFE_LINE: 1430,
  ROAD_END: 1740
};

export const ROAD_WIDTH = 20.0;
export const ROAD_HALF_WIDTH = ROAD_WIDTH * 0.5;
export const BAY_WATER_Y = -2.0;

export const TOWERS = {
  LEFT: { x: 21.3, y: 16.5, z: -885 },
  RIGHT: { x: -48.0, y: 16.5, z: -886 }
};

export const VEHICLE_SPECS = {
  length: 4.76,
  width: 2.04,
  height: 1.15,
  wheelbase: 2.634,
  wheels: {
    fl: { x: -0.860, y: 0.350, z: -1.273, radius: 0.350, width: 0.275, front: true, left: true },
    fr: { x:  0.860, y: 0.350, z: -1.273, radius: 0.350, width: 0.275, front: true, left: false },
    rl: { x: -0.883, y: 0.370, z:  1.361, radius: 0.370, width: 0.335, front: false, left: true },
    rr: { x:  0.883, y: 0.370, z:  1.361, radius: 0.370, width: 0.335, front: false, left: false }
  }
};

export const QUALITY_PRESETS = {
  LOW: {
    label: 'LOW',
    maxPixelRatio: 1.0,
    shadows: false,
    shadowMapSize: 512,
    particleScale: 0.35,
    rainCount: 160,
    buildingDetail: 0,
    waterGrid: 48,
    envIntensity: 0.72
  },
  MEDIUM: {
    label: 'MEDIUM',
    maxPixelRatio: 1.35,
    shadows: true,
    shadowMapSize: 1024,
    particleScale: 0.65,
    rainCount: 380,
    buildingDetail: 1,
    waterGrid: 72,
    envIntensity: 0.85
  },
  HIGH: {
    label: 'HIGH',
    maxPixelRatio: 1.75,
    shadows: true,
    shadowMapSize: 2048,
    particleScale: 1.0,
    rainCount: 700,
    buildingDetail: 2,
    waterGrid: 96,
    envIntensity: 0.96
  },
  ULTRA: {
    label: 'ULTRA',
    maxPixelRatio: 2.0,
    shadows: true,
    shadowMapSize: 2048,
    particleScale: 1.35,
    rainCount: 1050,
    buildingDetail: 2,
    waterGrid: 120,
    envIntensity: 1.05
  }
};

export const CAMERA_MODES = [
  { id: 'auto', label: 'DIRECTOR' },
  { id: 'rear', label: 'REAR CHASE' },
  { id: 'front', label: 'FRONT TRACK' },
  { id: 'side', label: 'SIDE TRACK' },
  { id: 'hood', label: 'HOOD' },
  { id: 'low', label: 'LOW CINE' },
  { id: 'orbit', label: 'MANUAL ORBIT' }
];
