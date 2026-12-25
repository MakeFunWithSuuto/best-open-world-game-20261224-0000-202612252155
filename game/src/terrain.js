// Continuous heightfield, biome classification, and baked road/causeway carving for Meridian Reach.

import { WORLD, REGIONS } from './config.js';
import { clamp, lerp, smoothstep, fbm2D, ridgedNoise2D, distPointToSegment2D } from './math.js';

// High-ridge coastal road network (always dry above max tide +4.0m)
export const HIGH_ROADS = [
  // Chalk Overlook -> Amber Signal -> Salt-Crane Harbor -> Twin-Arch Aqueduct -> Sun-Dial -> Crown Orrery -> Windmill Spine -> Glass Lighthouse -> Basalt Monoliths -> Chalk Overlook
  [
    [-380, 440], [-210, 540], [10, 610], [140, 620], [280, 560], [365, 465],
    [455, 310], [480, 90], [600, -10], [660, -140], [630, -350], [540, -560],
    [310, -610], [110, -605], [-40, -580], [-260, -550], [-450, -470], [-560, -340],
    [-660, -140], [-680, 120], [-575, 300], [-380, 440],
  ],
  // Spur from Chalk Overlook down to Driftwood Drydock slipway
  [
    [-380, 440], [-440, 290], [-465, 160], [-460, 65],
  ],
];

// Sunken stone causeways across the central tidal basin (dry at Low/Ebb tide, submerged at High tide)
export const SUNKEN_CAUSEWAYS = [
  // Main South-West Overlook ramp -> Sunken Belltower -> North Windmill Spine ramp
  [
    [-380, 440], [-285, 355], [-215, 250], [-125, 150], [-20, 40],
    [-25, -135], [-32, -310], [-36, -455], [-40, -580],
  ],
  // West Driftwood Drydock -> Sunken Belltower -> East Aqueduct canyon ramp
  [
    [-460, 65], [-290, 56], [-155, 48], [-20, 40],
    [130, 52], [270, 68], [390, 82], [480, 90],
  ],
  // Sunken Belltower -> South-East Salt-Crane Harbor slipway
  [
    [-20, 40], [95, 165], [205, 295], [295, 395], [365, 465],
  ],
];

// Gaussian-like landform mound helper
function hill(x, z, cx, cz, rx, rz, h) {
  const dx = (x - cx) / rx;
  const dz = (z - cz) / rz;
  const d2 = dx * dx + dz * dz;
  if (d2 > 9) return 0;
  return h * Math.exp(-d2 * 1.15);
}

// Raw uncarved natural elevation of Meridian Reach
function rawElevation(x, z) {
  const r = Math.hypot(x, z);
  const basinDepth = -2.9 + smoothstep(260, 560, r) * 16.5;

  // Major landforms surrounding the central tidal basin
  let h = basinDepth;
  // Chalk Overlook (SW plateau)
  h += hill(x, z, -410, 460, 290, 250, 20);
  // Glass Headland (NW sea cape)
  h += hill(x, z, -570, -340, 260, 240, 18);
  // Basalt Ridge (West wall)
  h += hill(x, z, -720, 90, 250, 310, 28);
  // Windmill Spine (North ridge)
  h += hill(x, z, -30, -610, 380, 220, 25);
  // Crown Peak (NE grand summit — dramatic horizon mountain anchor!)
  h += hill(x, z, 550, -570, 310, 300, 52);
  h += hill(x, z, 360, -670, 180, 160, 22);
  // Ochre Mesa (East red-rock highlands)
  h += hill(x, z, 620, -60, 270, 320, 32);
  h += hill(x, z, 520, 180, 220, 210, 15);
  // Southern Cliffs (Amber Signal promontory)
  h += hill(x, z, 130, 650, 290, 210, 22);

  // Dramatic coastal sea stacks rising from the outer basin rim for horizon depth
  h += hill(x, z, -390, -170, 38, 38, 22);
  h += hill(x, z, 285, -245, 42, 42, 24);
  h += hill(x, z, 195, -430, 46, 46, 20);

  // Carve navigable tidal channels into the basin
  // NW channel through Tide-Lock Sea Gate (-280, -390)
  h -= hill(x, z, -280, -390, 130, 170, 16);
  // SE Kelp Lagoon harbor bay (260, 410)
  h -= hill(x, z, 260, 380, 170, 150, 13);
  // West Driftwood cove (-380, 60)
  h -= hill(x, z, -360, 65, 140, 120, 11);

  // Outer ocean dropoff past r > 940m so the reach is a natural archipelago
  const outerDrop = smoothstep(890, 1160, r) * 26;
  h -= outerDrop;

  // Multi-scale coastal erosion & ridge detail
  const macro = (fbm2D(x * 0.0022 + 11.4, z * 0.0022 - 7.1, 4) - 0.48) * 14;
  const ridge = (ridgedNoise2D(x * 0.0034 - 3.2, z * 0.0034 + 9.7, 3) - 0.35) * 10;
  const landMask = smoothstep(1.0, 14.0, h);
  h += macro * (0.28 + 0.72 * landMask) + ridge * landMask * 0.85;

  // Terraced strata effect on Ochre Mesa
  if (x > 260 && z > -320 && z < 340 && h > 8) {
    const step = 4.5;
    const terraced = Math.floor(h / step) * step + smoothstep(0.65, 1.0, (h % step) / step) * step;
    const mesaBlend = smoothstep(260, 440, x) * smoothstep(340, 180, z);
    h = lerp(h, terraced, mesaBlend * 0.55);
  }

  // Flat central sandbar podium beneath the Sunken Belltower (-20, 40)
  const bellDist = Math.hypot(x + 20, z - 40);
  if (bellDist < 75) {
    const t = 1 - smoothstep(26, 75, bellDist);
    h = lerp(h, 0.5, t);
  }

  // Subtle sand ripples on tidal flats
  if (h < 1.2) {
    h += (fbm2D(x * 0.02, z * 0.02, 2) - 0.5) * 0.55;
  }

  return clamp(h, -9.5, 68);
}

// Distance to nearest polyline in a set of paths
function nearestPathInfo(x, z, polylines) {
  let bestDist = Infinity;
  for (let p = 0; p < polylines.length; p++) {
    const pts = polylines[p];
    for (let i = 0; i < pts.length - 1; i++) {
      const res = distPointToSegment2D(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
      if (res.dist < bestDist) bestDist = res.dist;
    }
  }
  return bestDist;
}

// Compute final carved terrain height & road/causeway weights
function computeSample(x, z) {
  let h = rawElevation(x, z);
  const roadDist = nearestPathInfo(x, z, HIGH_ROADS);
  const causeDist = nearestPathInfo(x, z, SUNKEN_CAUSEWAYS);

  let roadWeight = 0;
  let causewayWeight = 0;

  if (causeDist < 22) {
    causewayWeight = 1 - smoothstep(6.5, 14.5, causeDist);
    const blend = 1 - smoothstep(9.0, 22.0, causeDist);
    // Keep causeway flat at +0.60m across the basin, smoothly ramping up onto surrounding hills
    const targetH = h < 2.2 ? WORLD.causewayHeight : Math.max(WORLD.causewayHeight, h * 0.92 + 0.4);
    h = lerp(h, targetH, blend * 0.92);
  }

  if (roadDist < 24) {
    roadWeight = 1 - smoothstep(6.0, 13.5, roadDist);
    const blend = 1 - smoothstep(8.0, 24.0, roadDist);
    // Ensure high road stays dry and gently graded
    const safeH = Math.max(h, 6.2);
    h = lerp(h, safeH, blend * 0.72);
  }

  // Smooth landing plateaus at key elevated landmarks
  const pads = [
    [-380, 440, 24, 22], // Chalk Watch
    [-560, -340, 20, 22], // Glass Lighthouse
    [540, -560, 52, 28], // Crown Orrery
    [365, 465, 5.2, 22], // Salt-Crane Harbor
    [-460, 65, 3.2, 20], // Driftwood Drydock
    [660, -140, 29, 24], // Sun-Dial Terrace
    [-40, -580, 26, 26], // Windmill Spine
    [-680, 120, 24, 28], // Basalt Monolith Ring
    [140, 620, 23, 20], // Amber Signal
  ];
  for (let i = 0; i < pads.length; i++) {
    const [px, pz, py, pr] = pads[i];
    const d = Math.hypot(x - px, z - pz);
    if (d < pr * 2.2) {
      const t = 1 - smoothstep(pr * 0.7, pr * 2.2, d);
      h = lerp(h, py, t * 0.85);
    }
  }

  return { h, roadWeight, causewayWeight };
}

// Bake heightfield + road/causeway masks onto a fast lookup grid
const GRID = WORLD.gridRes;
const STRIDE = GRID + 1;
const heightGrid = new Float32Array(STRIDE * STRIDE);
const roadGrid = new Float32Array(STRIDE * STRIDE);
const causeGrid = new Float32Array(STRIDE * STRIDE);

export function initTerrain() {
  for (let gz = 0; gz <= GRID; gz++) {
    const wz = -WORLD.half + gz * WORLD.cellSize;
    for (let gx = 0; gx <= GRID; gx++) {
      const wx = -WORLD.half + gx * WORLD.cellSize;
      const idx = gz * STRIDE + gx;
      const s = computeSample(wx, wz);
      heightGrid[idx] = s.h;
      roadGrid[idx] = s.roadWeight;
      causeGrid[idx] = s.causewayWeight;
    }
  }
  // Two gentle smoothing passes on road corridors so driving feels silky
  const tmp = new Float32Array(heightGrid);
  for (let pass = 0; pass < 2; pass++) {
    for (let gz = 1; gz < GRID; gz++) {
      for (let gx = 1; gx < GRID; gx++) {
        const idx = gz * STRIDE + gx;
        const w = Math.max(roadGrid[idx], causeGrid[idx]);
        if (w > 0.15) {
          const avg = (
            heightGrid[idx - 1] + heightGrid[idx + 1] +
            heightGrid[idx - STRIDE] + heightGrid[idx + STRIDE] +
            heightGrid[idx] * 2
          ) / 6;
          tmp[idx] = lerp(heightGrid[idx], avg, w * 0.65);
        } else {
          tmp[idx] = heightGrid[idx];
        }
      }
    }
    heightGrid.set(tmp);
  }
}

function sampleGridBilinear(grid, x, z) {
  const fx = clamp((x + WORLD.half) / WORLD.cellSize, 0, GRID - 0.001);
  const fz = clamp((z + WORLD.half) / WORLD.cellSize, 0, GRID - 0.001);
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const i00 = iz * STRIDE + ix;
  const a = lerp(grid[i00], grid[i00 + 1], tx);
  const b = lerp(grid[i00 + STRIDE], grid[i00 + STRIDE + 1], tx);
  return lerp(a, b, tz);
}

export function sampleTerrainHeight(x, z) {
  return sampleGridBilinear(heightGrid, x, z);
}

export function sampleRoadMask(x, z) {
  return sampleGridBilinear(roadGrid, x, z);
}

export function sampleCausewayMask(x, z) {
  return sampleGridBilinear(causeGrid, x, z);
}

export function sampleTerrainNormal(x, z) {
  const eps = 2.5;
  const hL = sampleTerrainHeight(x - eps, z);
  const hR = sampleTerrainHeight(x + eps, z);
  const hD = sampleTerrainHeight(x, z - eps);
  const hU = sampleTerrainHeight(x, z + eps);
  const nx = hL - hR;
  const ny = eps * 2;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

export function getRegionAt(x, z) {
  let best = REGIONS[1];
  let bestScore = Infinity;
  for (let i = 0; i < REGIONS.length; i++) {
    const r = REGIONS[i];
    const d = Math.hypot(x - r.x, z - r.z) / r.radius;
    if (d < bestScore) {
      bestScore = d;
      best = r;
    }
  }
  return best;
}

export function sampleSurfaceKind(x, z, waterY) {
  const h = sampleTerrainHeight(x, z);
  if (h < waterY - 0.15) return 'water';
  if (sampleCausewayMask(x, z) > 0.4) return 'stone';
  if (sampleRoadMask(x, z) > 0.4) return 'road';
  if (h < waterY + 1.2) return 'sand';
  if (x > 260 && z > -320 && z < 340) return 'ochre';
  if (h > 10 && h < 34) return 'grass';
  return 'chalk';
}

export function getTerrainGridInfo() {
  return { grid: GRID, stride: STRIDE, heightGrid, roadGrid, causeGrid };
}
