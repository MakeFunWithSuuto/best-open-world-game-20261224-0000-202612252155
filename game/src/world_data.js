// Expedition contracts, 18 tidal relics, field upgrades, and tide-aware route planning.

import { WORLD } from './config.js';
import { sampleTerrainHeight } from './terrain.js';
import { dist2D } from './math.js';

export const CONTRACT_DEFS = [
  {
    id: 'causeway-salvage',
    title: 'Causeway Salvage Run',
    desc: 'Cross the exposed Sunken Causeway at Low or Ebb Tide to inspect the Belltower and reach Salt-Crane Harbor.',
    reward: 60,
    steps: [
      { id: 'c1-1', label: 'Reach Sunken Belltower via Causeway', x: -20, z: 40, radius: 36, modeHint: 'Low/Ebb Tide Causeway' },
      { id: 'c1-2', label: 'Recover Brass Sextant at Basin Wreck', x: 118, z: 185, radius: 26, modeHint: 'Tidal Flats' },
      { id: 'c1-3', label: 'Deliver Sextant to Salt-Crane Harbor', x: 365, z: 465, radius: 38, modeHint: 'Harbor Pier' },
    ],
  },
  {
    id: 'lagoon-relay',
    title: 'High-Tide Lagoon Relay',
    desc: 'Ride the Tidecutter Sail-Skiff across the flooded basin through Tide-Lock Sea Gate to the Glass Lighthouse.',
    reward: 75,
    steps: [
      { id: 'c2-1', label: 'Launch from Salt-Crane or Drydock', x: 120, z: 220, radius: 60, modeHint: 'Sail-Skiff on Water' },
      { id: 'c2-2', label: 'Sail through Tide-Lock Sea Gate', x: -280, z: -390, radius: 48, modeHint: 'High Tide Channel' },
      { id: 'c2-3', label: 'Anchor beneath Glass Lighthouse', x: -505, z: -310, radius: 48, modeHint: 'Glass Headland' },
    ],
  },
  {
    id: 'meridian-beacons',
    title: 'Relight Meridian Beacons',
    desc: 'Climb three coastal lookout towers and ignite their survey braziers to calibrate the sea chart.',
    reward: 85,
    steps: [
      { id: 'c3-1', label: 'Ignite Amber Signal Tower', x: 140, z: 620, radius: 34, modeHint: 'South Ridge Road' },
      { id: 'c3-2', label: 'Ignite Glass Lighthouse Beacon', x: -560, z: -340, radius: 42, modeHint: 'NW Headland' },
      { id: 'c3-3', label: 'Ignite Windmill Spine Relay', x: -40, z: -580, radius: 42, modeHint: 'North Ridge' },
    ],
  },
  {
    id: 'aqueduct-survey',
    title: 'Ochre Aqueduct Survey',
    desc: 'Drive the Saltstrider along the red-rock canyon road to survey the Twin-Arch Aqueduct and Sun-Dial Terrace.',
    reward: 70,
    steps: [
      { id: 'c4-1', label: 'Pass beneath Twin-Arch Aqueduct', x: 480, z: 90, radius: 42, modeHint: 'Rover Canyon Road' },
      { id: 'c4-2', label: 'Calibrate Sun-Dial Terrace', x: 660, z: -140, radius: 36, modeHint: 'Ochre Mesa' },
    ],
  },
  {
    id: 'monolith-compass',
    title: 'Basalt Magnetic Survey',
    desc: 'Chart the leaning stone ring on the western cliffs and verify the Drydock channel markers.',
    reward: 65,
    steps: [
      { id: 'c5-1', label: 'Survey Basalt Monolith Ring', x: -680, z: 120, radius: 38, modeHint: 'West Cliff Road' },
      { id: 'c5-2', label: 'Inspect Driftwood Drydock', x: -460, z: 65, radius: 36, modeHint: 'West Cove' },
    ],
  },
  {
    id: 'orrery-alignment',
    title: 'Crown Orrery Alignment',
    desc: 'Ascend to the highest peak of Meridian Reach and align the celestial tide rings at Crown Observatory.',
    reward: 110,
    steps: [
      { id: 'c6-1', label: 'Reach Crown Ridge Switchback', x: 410, z: -595, radius: 44, modeHint: 'High Ridge Highway' },
      { id: 'c6-2', label: 'Align Crown Orrery Dome', x: 540, z: -560, radius: 44, modeHint: 'Summit (54m)' },
    ],
  },
];

// 18 collectible Tide Relics scattered across cliffs, wrecks, causeways, and water channels
export const RELIC_DEFS = [
  { id: 'r01', name: 'Chalk Compass Rose', x: -335, z: 395, tideTag: 'any' },
  { id: 'r02', name: 'Causeway Milestone IV', x: -165, z: 195, tideTag: 'low' },
  { id: 'r03', name: 'Belltower Clapper Shard', x: -8, z: 62, tideTag: 'low' },
  { id: 'r04', name: 'Sunken Schooner Sextant', x: 118, z: 185, tideTag: 'low' },
  { id: 'r05', name: 'Salt-Crane Ledger Tube', x: 390, z: 430, tideTag: 'any' },
  { id: 'r06', name: 'Amber Glass Prism', x: 162, z: 600, tideTag: 'any' },
  { id: 'r07', name: 'Aqueduct Keystone Seal', x: 472, z: 128, tideTag: 'any' },
  { id: 'r08', name: 'Ochre Sun-Dial Plumb', x: 645, z: -120, tideTag: 'any' },
  { id: 'r09', name: 'Crown Brass Astrolabe', x: 525, z: -530, tideTag: 'any' },
  { id: 'r10', name: 'North Mill Vane Gear', x: -20, z: -555, tideTag: 'any' },
  { id: 'r11', name: 'North Causeway Anchor', x: -28, z: -225, tideTag: 'low' },
  { id: 'r12', name: 'Sea-Gate Buoy Lantern', x: -270, z: -355, tideTag: 'high' },
  { id: 'r13', name: 'Fresnel Lens Fragment', x: -535, z: -325, tideTag: 'any' },
  { id: 'r14', name: 'Basalt Lodestone Core', x: -662, z: 132, tideTag: 'any' },
  { id: 'r15', name: 'Drydock Shipwright Rule', x: -435, z: 82, tideTag: 'any' },
  { id: 'r16', name: 'West Shoal Amphora', x: -245, z: 54, tideTag: 'low' },
  { id: 'r17', name: 'Lagoon Coral Float', x: 215, z: 330, tideTag: 'high' },
  { id: 'r18', name: 'East Flood Marker', x: 235, z: 64, tideTag: 'low' },
];

export const UPGRADE_DEFS = [
  { id: 'rover-boost', name: 'Saltstrider Twin Turbine', desc: '+22% rover top speed & boost capacity', cost: 50, maxLevel: 3 },
  { id: 'skiff-sail', name: 'Tidecutter Winged Rig', desc: '+24% sail wind thrust & sharper tacking', cost: 50, maxLevel: 3 },
  { id: 'surveyor-stride', name: 'Surveyor Ridge Boots', desc: '+20% sprint speed, stamina & jump lift', cost: 40, maxLevel: 3 },
];

// Graph nodes for tide-aware route planning across roads, causeways, and water channels
const ROUTE_NODES = [
  { id: 'chalk', x: -380, z: 440, kind: 'road' },
  { id: 'sw-ramp', x: -215, z: 250, kind: 'causeway' },
  { id: 'bell', x: -20, z: 40, kind: 'causeway' },
  { id: 'n-cause', x: -32, z: -310, kind: 'causeway' },
  { id: 'windmill', x: -40, z: -580, kind: 'road' },
  { id: 'w-cause', x: -240, z: 52, kind: 'causeway' },
  { id: 'drydock', x: -460, z: 65, kind: 'road' },
  { id: 'e-cause', x: 245, z: 65, kind: 'causeway' },
  { id: 'aqueduct', x: 480, z: 90, kind: 'road' },
  { id: 'se-cause', x: 180, z: 270, kind: 'causeway' },
  { id: 'harbor', x: 365, z: 465, kind: 'road' },
  { id: 'amber', x: 140, z: 620, kind: 'road' },
  { id: 'sundial', x: 660, z: -140, kind: 'road' },
  { id: 'orrery', x: 540, z: -560, kind: 'road' },
  { id: 'lighthouse', x: -560, z: -340, kind: 'road' },
  { id: 'monoliths', x: -680, z: 120, kind: 'road' },
  { id: 'seagate', x: -280, z: -390, kind: 'water' },
  { id: 'lagoon', x: 120, z: 210, kind: 'water' },
  { id: 'nw-bay', x: -160, z: -180, kind: 'water' },
];

const ROUTE_EDGES = [
  // High Ridge Highway ring (always passable by foot/rover)
  ['chalk', 'amber', 'road'], ['amber', 'harbor', 'road'], ['harbor', 'aqueduct', 'road'],
  ['aqueduct', 'sundial', 'road'], ['sundial', 'orrery', 'road'], ['orrery', 'windmill', 'road'],
  ['windmill', 'lighthouse', 'road'], ['lighthouse', 'monoliths', 'road'], ['monoliths', 'chalk', 'road'],
  ['chalk', 'drydock', 'road'], ['drydock', 'monoliths', 'road'],
  // Sunken Causeways (fast shortcut when waterY < 0.85)
  ['chalk', 'sw-ramp', 'causeway'], ['sw-ramp', 'bell', 'causeway'],
  ['bell', 'n-cause', 'causeway'], ['n-cause', 'windmill', 'causeway'],
  ['drydock', 'w-cause', 'causeway'], ['w-cause', 'bell', 'causeway'],
  ['bell', 'e-cause', 'causeway'], ['e-cause', 'aqueduct', 'causeway'],
  ['bell', 'se-cause', 'causeway'], ['se-cause', 'harbor', 'causeway'],
  // High-Tide Sail Channels (passable by skiff when waterY > 1.2)
  ['harbor', 'lagoon', 'water'], ['lagoon', 'bell', 'water'], ['bell', 'nw-bay', 'water'],
  ['nw-bay', 'seagate', 'water'], ['seagate', 'lighthouse', 'water'],
  ['drydock', 'bell', 'water'], ['drydock', 'nw-bay', 'water'],
];

const NODE_BY_ID = Object.fromEntries(ROUTE_NODES.map((n) => [n.id, n]));

export function createContracts() {
  return CONTRACT_DEFS.map((c) => ({
    ...c,
    completed: false,
    stepIndex: 0,
    steps: c.steps.map((s) => ({ ...s, done: false, y: sampleTerrainHeight(s.x, s.z) })),
  }));
}

export function createRelics() {
  return RELIC_DEFS.map((r) => ({
    ...r,
    y: sampleTerrainHeight(r.x, r.z),
    collected: false,
  }));
}

export function createUpgradeState() {
  return {
    'rover-boost': 0,
    'skiff-sail': 0,
    'surveyor-stride': 0,
  };
}

// Compute live tide-aware route polyline from (sx, sz) to (tx, tz)
export function computeTideRoute(sx, sz, tx, tz, waterY, mode) {
  const causewayDry = waterY < WORLD.causewayHeight + 0.35;
  const basinNavigable = waterY > 1.15;

  // If sailing in open water, plot direct/channel water route
  if (mode === 'skiff' && basinNavigable) {
    const startNode = findNearestNode(sx, sz, ['water', 'causeway', 'road']);
    const endNode = findNearestNode(tx, tz, ['water', 'causeway', 'road']);
    const path = runDijkstra(startNode.id, endNode.id, (type) => {
      if (type === 'water') return 0.72;
      if (type === 'causeway') return 0.85;
      return 3.0;
    });
    const pts = [[sx, sz], ...path.map((n) => [n.x, n.z]), [tx, tz]];
    return {
      points: densifyPolyline(pts, 28),
      routeKind: 'High-Tide Sail Channel',
      distance: polylineLength(pts),
    };
  }

  // On foot or in rover: prefer dry causeways if tide is low, else route via High Ridge Highway
  const allowedStart = causewayDry ? ['road', 'causeway'] : ['road'];
  const startNode = findNearestNode(sx, sz, allowedStart);
  const endNode = findNearestNode(tx, tz, causewayDry ? ['road', 'causeway'] : ['road', 'causeway']);

  const path = runDijkstra(startNode.id, endNode.id, (type) => {
    if (type === 'water') return 999;
    if (type === 'causeway') return causewayDry ? 0.82 : 6.5;
    return 1.0;
  });

  const usedCauseway = path.some((n) => n.kind === 'causeway');
  const pts = [[sx, sz], ...path.map((n) => [n.x, n.z]), [tx, tz]];

  // If very close, go direct
  if (dist2D(sx, sz, tx, tz) < 170) {
    const direct = [[sx, sz], [tx, tz]];
    return {
      points: densifyPolyline(direct, 20),
      routeKind: causewayDry ? 'Direct Sightline' : 'Direct Trail',
      distance: dist2D(sx, sz, tx, tz),
    };
  }

  return {
    points: densifyPolyline(pts, 28),
    routeKind: usedCauseway
      ? (causewayDry ? 'Sunken Causeway (Dry)' : 'Causeway Flooded — Use Skiff')
      : 'High Ridge Road (Dry)',
    distance: polylineLength(pts),
  };
}

function findNearestNode(x, z, kinds) {
  let best = ROUTE_NODES[0];
  let bestD = Infinity;
  for (let i = 0; i < ROUTE_NODES.length; i++) {
    const n = ROUTE_NODES[i];
    if (!kinds.includes(n.kind)) continue;
    const d = dist2D(x, z, n.x, n.z);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

function runDijkstra(startId, endId, costScale) {
  const dist = new Map();
  const prev = new Map();
  const unvisited = new Set(ROUTE_NODES.map((n) => n.id));
  dist.set(startId, 0);

  while (unvisited.size > 0) {
    let u = null;
    let best = Infinity;
    for (const id of unvisited) {
      const d = dist.get(id) ?? Infinity;
      if (d < best) {
        best = d;
        u = id;
      }
    }
    if (!u || u === endId) break;
    unvisited.delete(u);

    const nu = NODE_BY_ID[u];
    for (let i = 0; i < ROUTE_EDGES.length; i++) {
      const [a, b, type] = ROUTE_EDGES[i];
      const v = a === u ? b : b === u ? a : null;
      if (!v || !unvisited.has(v)) continue;
      const nv = NODE_BY_ID[v];
      const scale = costScale(type);
      if (scale >= 500) continue;
      const alt = best + dist2D(nu.x, nu.z, nv.x, nv.z) * scale;
      if (alt < (dist.get(v) ?? Infinity)) {
        dist.set(v, alt);
        prev.set(v, u);
      }
    }
  }

  const out = [];
  let cur = endId;
  while (cur) {
    out.push(NODE_BY_ID[cur]);
    if (cur === startId) break;
    cur = prev.get(cur);
  }
  out.reverse();
  return out;
}

function polylineLength(pts) {
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    len += dist2D(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
  }
  return len;
}

function densifyPolyline(pts, stepMeters) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const d = dist2D(ax, az, bx, bz);
    const segs = Math.max(1, Math.ceil(d / stepMeters));
    for (let s = 0; s < segs; s++) {
      const t = s / segs;
      out.push([ax + (bx - ax) * t, az + (bz - az) * t]);
    }
  }
  if (pts.length > 0) out.push(pts[pts.length - 1]);
  return out;
}
