// Global configuration, world dimensions, tidal parameters, and palette for TIDEMARK.

export const WORLD = {
  size: 2400,
  half: 1200,
  gridRes: 240,
  cellSize: 10,
  causewayHeight: 0.6,
  minTide: -2.2,
  maxTide: 4.0,
  tidePeriodSec: 360, // 6-minute full tidal cycle
  gravity: 26,
  playerSpawn: { x: -372, z: 424, yaw: 2.38 },
  roverSpawn: { x: -356, z: 414, yaw: 2.34 },
  skiffSpawns: [
    { id: 'skiff-east', name: 'Tidecutter East', x: 318, z: 432, yaw: -2.35 },
    { id: 'skiff-west', name: 'Tidecutter West', x: -410, z: 75, yaw: 1.48 },
  ],
};

export const PHYSICS = {
  footWalkSpeed: 10.5,
  footSprintSpeed: 17.5,
  footAccel: 38,
  footDrag: 11,
  footJumpVel: 11.4,
  coyoteTime: 0.14,
  footMaxSlope: 0.76,

  roverMaxSpeed: 42,
  roverBoostSpeed: 60,
  roverAccel: 29,
  roverReverse: 16,
  roverSteerRate: 2.35,
  roverLateralGrip: 7.4,
  roverDriftGrip: 2.1,
  roverFloodDepth: 1.55,

  skiffBaseSpeed: 30,
  skiffWindBonus: 22,
  skiffAccel: 18,
  skiffSteerRate: 2.0,
  skiffMinWaterDepth: 0.35,
  skiffDraft: 0.18,

  staminaDrain: 24,
  staminaRecover: 22,
  boostDrain: 34,
  boostRecover: 18,
};

export const REGIONS = [
  { id: 'chalk-overlook', name: 'Chalk Overlook', x: -390, z: 460, radius: 340, color: '#e3dbc6' },
  { id: 'meridian-basin', name: 'Meridian Basin', x: 0, z: 20, radius: 390, color: '#c4b89c' },
  { id: 'glass-headland', name: 'Glass Headland', x: -560, z: -340, radius: 350, color: '#d7d2be' },
  { id: 'ochre-mesa', name: 'Ochre Mesa', x: 540, z: 40, radius: 380, color: '#c77548' },
  { id: 'windmill-spine', name: 'Windmill Spine', x: -40, z: -580, radius: 360, color: '#789468' },
  { id: 'kelp-lagoon', name: 'Kelp Lagoon', x: 350, z: 460, radius: 340, color: '#4c9e99' },
  { id: 'crown-peak', name: 'Crown Observatory', x: 540, z: -560, radius: 360, color: '#9ea6a8' },
];

export const PALETTE = {
  skyZenith: [0.16, 0.38, 0.56],
  skyMid: [0.46, 0.68, 0.78],
  skyHorizon: [0.89, 0.87, 0.78],
  sunColor: [1.0, 0.91, 0.72],
  fogColor: [0.77, 0.84, 0.82],
  waterDeep: [0.08, 0.33, 0.42],
  waterShallow: [0.22, 0.64, 0.64],
  waterFoam: [0.94, 0.97, 0.95],
  vermilion: [0.88, 0.31, 0.2],
  brass: [0.9, 0.71, 0.31],
  chalk: [0.88, 0.85, 0.76],
  ochre: [0.77, 0.45, 0.27],
  sage: [0.37, 0.51, 0.34],
  basalt: [0.24, 0.28, 0.32],
  sand: [0.82, 0.76, 0.61],
  wetSand: [0.45, 0.43, 0.36],
  roadClay: [0.76, 0.64, 0.47],
  causewayStone: [0.68, 0.66, 0.6],
};
