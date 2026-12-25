// Procedural 3D mesh builders for terrain, water, 12 landmarks, character, vehicles, foliage, and routes.

import { WORLD, PALETTE } from './config.js';
import { createRng, clamp, lerp, smoothstep } from './math.js';
import { sampleTerrainHeight, sampleTerrainNormal, getTerrainGridInfo } from './terrain.js';

// Reusable mesh accumulator (interleaved pos3, norm3, col3, emissive1)
export function createPropBuilder() {
  const verts = [];
  const indices = [];
  let vCount = 0;

  function addTri(a, b, c, col, emissive = 0) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;

    const base = vCount;
    const pts = [a, b, c];
    for (let i = 0; i < 3; i++) {
      const p = pts[i];
      verts.push(p[0], p[1], p[2], nx, ny, nz, col[0], col[1], col[2], emissive);
    }
    indices.push(base, base + 1, base + 2);
    vCount += 3;
  }

  function addQuad(a, b, c, d, col, emissive = 0) {
    addTri(a, b, c, col, emissive);
    addTri(a, c, d, col, emissive);
  }

  function addBox(cx, cy, cz, sx, sy, sz, col, yaw = 0, emissive = 0) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const co = Math.cos(yaw), si = Math.sin(yaw);
    const pt = (x, y, z) => [cx + x * co + z * si, cy + y, cz - x * si + z * co];
    const p0 = pt(-hx, -hy, -hz), p1 = pt(hx, -hy, -hz), p2 = pt(hx, hy, -hz), p3 = pt(-hx, hy, -hz);
    const p4 = pt(-hx, -hy, hz), p5 = pt(hx, -hy, hz), p6 = pt(hx, hy, hz), p7 = pt(-hx, hy, hz);
    addQuad(p4, p5, p6, p7, col, emissive);
    addQuad(p1, p0, p3, p2, col, emissive);
    addQuad(p5, p1, p2, p6, col, emissive);
    addQuad(p0, p4, p7, p3, col, emissive);
    addQuad(p7, p6, p2, p3, col, emissive);
    addQuad(p0, p1, p5, p4, col, emissive);
  }

  function addCylinder(cx, y0, cz, rBot, rTop, h, segs, col, emissive = 0, tiltX = 0, tiltZ = 0) {
    const topC = [cx + tiltX, y0 + h, cz + tiltZ];
    const botC = [cx, y0, cz];
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const b0 = [cx + Math.cos(a0) * rBot, y0, cz + Math.sin(a0) * rBot];
      const b1 = [cx + Math.cos(a1) * rBot, y0, cz + Math.sin(a1) * rBot];
      const t0 = [topC[0] + Math.cos(a0) * rTop, y0 + h, topC[2] + Math.sin(a0) * rTop];
      const t1 = [topC[0] + Math.cos(a1) * rTop, y0 + h, topC[2] + Math.sin(a1) * rTop];
      addQuad(b0, b1, t1, t0, col, emissive);
      if (rTop > 0.01) addTri(topC, t0, t1, col, emissive);
      if (rBot > 0.01) addTri(botC, b1, b0, col, emissive);
    }
  }

  function addCone(cx, y0, cz, radius, h, segs, col, emissive = 0) {
    const tip = [cx, y0 + h, cz];
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const b0 = [cx + Math.cos(a0) * radius, y0, cz + Math.sin(a0) * radius];
      const b1 = [cx + Math.cos(a1) * radius, y0, cz + Math.sin(a1) * radius];
      addTri(b0, b1, tip, col, emissive);
    }
  }

  function addDome(cx, y0, cz, radius, h, segs, rings, col, emissive = 0) {
    for (let r = 0; r < rings; r++) {
      const phi0 = (r / rings) * (Math.PI * 0.5);
      const phi1 = ((r + 1) / rings) * (Math.PI * 0.5);
      const yA = y0 + Math.sin(phi0) * h;
      const yB = y0 + Math.sin(phi1) * h;
      const rA = Math.cos(phi0) * radius;
      const rB = Math.cos(phi1) * radius;
      for (let s = 0; s < segs; s++) {
        const a0 = (s / segs) * Math.PI * 2;
        const a1 = ((s + 1) / segs) * Math.PI * 2;
        const p0 = [cx + Math.cos(a0) * rA, yA, cz + Math.sin(a0) * rA];
        const p1 = [cx + Math.cos(a1) * rA, yA, cz + Math.sin(a1) * rA];
        const p2 = [cx + Math.cos(a1) * rB, yB, cz + Math.sin(a1) * rB];
        const p3 = [cx + Math.cos(a0) * rB, yB, cz + Math.sin(a0) * rB];
        if (r === rings - 1) addTri(p0, p1, [cx, y0 + h, cz], col, emissive);
        else addQuad(p0, p1, p2, p3, col, emissive);
      }
    }
  }

  function addRing(cx, cy, cz, majorR, tubeR, segs, tiltX, tiltZ, col, emissive = 0) {
    const ctX = Math.cos(tiltX), stX = Math.sin(tiltX);
    const ctZ = Math.cos(tiltZ), stZ = Math.sin(tiltZ);
    const ringPt = (a, offY, offR) => {
      const r = majorR + offR;
      let x = Math.cos(a) * r;
      let y = offY;
      let z = Math.sin(a) * r;
      // Rotate around X then Z
      const y1 = y * ctX - z * stX;
      const z1 = y * stX + z * ctX;
      const x2 = x * ctZ - y1 * stZ;
      const y2 = x * stZ + y1 * ctZ;
      return [cx + x2, cy + y2, cz + z1];
    };
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const o0 = ringPt(a0, tubeR, 0), o1 = ringPt(a1, tubeR, 0);
      const u0 = ringPt(a0, -tubeR, 0), u1 = ringPt(a1, -tubeR, 0);
      const r0 = ringPt(a0, 0, tubeR), r1 = ringPt(a1, 0, tubeR);
      const l0 = ringPt(a0, 0, -tubeR), l1 = ringPt(a1, 0, -tubeR);
      addQuad(o0, o1, r1, r0, col, emissive);
      addQuad(r0, r1, u1, u0, col, emissive);
      addQuad(u0, u1, l1, l0, col, emissive);
      addQuad(l0, l1, o1, o0, col, emissive);
    }
  }

  function finish() {
    return {
      vertices: new Float32Array(verts),
      indices: new Uint32Array(indices),
      count: indices.length,
    };
  }

  return { addTri, addQuad, addBox, addCylinder, addCone, addDome, addRing, finish };
}

// Build continuous heightfield terrain mesh with biome/slope/road/causeway coloring
export function buildTerrainMesh() {
  const { grid, stride, heightGrid, roadGrid, causeGrid } = getTerrainGridInfo();
  const verts = new Float32Array(stride * stride * 11);
  const indices = new Uint32Array(grid * grid * 6);

  let vi = 0;
  for (let gz = 0; gz <= grid; gz++) {
    const wz = -WORLD.half + gz * WORLD.cellSize;
    for (let gx = 0; gx <= grid; gx++) {
      const wx = -WORLD.half + gx * WORLD.cellSize;
      const idx = gz * stride + gx;
      const h = heightGrid[idx];
      const n = sampleTerrainNormal(wx, wz);
      const roadW = roadGrid[idx];
      const causeW = causeGrid[idx];

      // Regional biome palette blending
      const slope = 1 - n[1];
      let col = [...PALETTE.sand];

      if (h > 2.2) {
        // Organic radial Ochre Mesa biome blend (smooth transition, no hard rectangle)
        const mesaD = Math.hypot((wx - 560) / 340, (wz - 15) / 340);
        const eastOchre = 1 - smoothstep(0.45, 1.05, mesaD);
        // Chalk cliffs in SW & NW
        const chalkZone = smoothstep(50, -320, wx);
        // Coastal sage grass on rolling mid-elevation slopes
        const grassMask = smoothstep(4.5, 11.5, h) * (1 - smoothstep(28, 42, h)) * (1 - smoothstep(0.20, 0.44, slope));

        col = [
          lerp(PALETTE.chalk[0], PALETTE.sage[0], grassMask * 0.78),
          lerp(PALETTE.chalk[1], PALETTE.sage[1], grassMask * 0.78),
          lerp(PALETTE.chalk[2], PALETTE.sage[2], grassMask * 0.78),
        ];

        // Warm ochre highlands on east mesa
        col = [
          lerp(col[0], PALETTE.ochre[0], eastOchre * (0.68 + slope * 0.32)),
          lerp(col[1], PALETTE.ochre[1], eastOchre * (0.68 + slope * 0.32)),
          lerp(col[2], PALETTE.ochre[2], eastOchre * (0.68 + slope * 0.32)),
        ];

        // Dark basalt rock on steep west cliffs & high alpine crown
        const basaltMask = smoothstep(0.32, 0.56, slope) * smoothstep(-100, -520, wx);
        const alpineMask = smoothstep(36, 52, h);
        col = [
          lerp(col[0], PALETTE.basalt[0], basaltMask * 0.8),
          lerp(col[1], PALETTE.basalt[1], basaltMask * 0.8),
          lerp(col[2], PALETTE.basalt[2], basaltMask * 0.8),
        ];
        col = [
          lerp(col[0], 0.86, alpineMask * 0.55),
          lerp(col[1], 0.84, alpineMask * 0.55),
          lerp(col[2], 0.79, alpineMask * 0.55),
        ];

        // Limestone brightness on Chalk Overlook cliffs
        const cliffChalk = smoothstep(0.24, 0.5, slope) * chalkZone * (1 - basaltMask);
        col = [
          lerp(col[0], PALETTE.chalk[0], cliffChalk * 0.7),
          lerp(col[1], PALETTE.chalk[1], cliffChalk * 0.7),
          lerp(col[2], PALETTE.chalk[2], cliffChalk * 0.7),
        ];
      } else {
        // Tidal flat sand & dark basin shoals
        const shoal = smoothstep(1.8, -2.5, h);
        col = [
          lerp(PALETTE.sand[0], 0.56, shoal * 0.6),
          lerp(PALETTE.sand[1], 0.58, shoal * 0.55),
          lerp(PALETTE.sand[2], 0.52, shoal * 0.45),
        ];
      }

      // Blend roads & sunken stone causeways cleanly
      if (roadW > 0.02) {
        col = [
          lerp(col[0], PALETTE.roadClay[0], roadW * 0.86),
          lerp(col[1], PALETTE.roadClay[1], roadW * 0.86),
          lerp(col[2], PALETTE.roadClay[2], roadW * 0.86),
        ];
      }
      if (causeW > 0.02) {
        col = [
          lerp(col[0], PALETTE.causewayStone[0], causeW * 0.92),
          lerp(col[1], PALETTE.causewayStone[1], causeW * 0.92),
          lerp(col[2], PALETTE.causewayStone[2], causeW * 0.92),
        ];
      }

      verts[vi++] = wx;
      verts[vi++] = h;
      verts[vi++] = wz;
      verts[vi++] = n[0];
      verts[vi++] = n[1];
      verts[vi++] = n[2];
      verts[vi++] = col[0];
      verts[vi++] = col[1];
      verts[vi++] = col[2];
      verts[vi++] = roadW;
      verts[vi++] = causeW;
    }
  }

  let ii = 0;
  for (let gz = 0; gz < grid; gz++) {
    for (let gx = 0; gx < grid; gx++) {
      const a = gz * stride + gx;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices[ii++] = a; indices[ii++] = c; indices[ii++] = b;
      indices[ii++] = b; indices[ii++] = c; indices[ii++] = d;
    }
  }

  return { vertices: verts, indices, count: indices.length };
}

// Build water grid covering the entire world + outer sea with baked bed height for shoreline foam
export function buildWaterMesh() {
  const segs = 160;
  const stride = segs + 1;
  const extent = 1480;
  const verts = new Float32Array(stride * stride * 3);
  const indices = new Uint32Array(segs * segs * 6);

  let vi = 0;
  for (let gz = 0; gz <= segs; gz++) {
    const wz = -extent + (gz / segs) * extent * 2;
    for (let gx = 0; gx <= segs; gx++) {
      const wx = -extent + (gx / segs) * extent * 2;
      const bed = (Math.abs(wx) <= WORLD.half && Math.abs(wz) <= WORLD.half)
        ? sampleTerrainHeight(wx, wz)
        : -12;
      verts[vi++] = wx;
      verts[vi++] = wz;
      verts[vi++] = bed;
    }
  }

  let ii = 0;
  for (let gz = 0; gz < segs; gz++) {
    for (let gx = 0; gx < segs; gx++) {
      const a = gz * stride + gx;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices[ii++] = a; indices[ii++] = c; indices[ii++] = b;
      indices[ii++] = b; indices[ii++] = c; indices[ii++] = d;
    }
  }

  return { vertices: verts, indices, count: indices.length };
}

// Build static world landmarks, causeway bollards, coastal trees, boulders, and sunken shipwrecks
export function buildWorldStaticProps(landmarks) {
  const b = createPropBuilder();
  const stone = [0.82, 0.79, 0.72];
  const warmStone = [0.76, 0.62, 0.48];
  const darkStone = [0.27, 0.30, 0.34];
  const timber = [0.46, 0.30, 0.19];
  const red = PALETTE.vermilion;
  const brass = PALETTE.brass;
  const cream = [0.94, 0.91, 0.83];

  for (const lm of landmarks) {
    const x = lm.x;
    const z = lm.z;
    const y = lm.y;

    if (lm.kind === 'watch-arch') {
      // Chalk Watch Cairn: sweeping twin limestone pillars & survey banner arch
      b.addBox(x - 8, y + 6, z - 4, 3.6, 14, 3.6, stone, 0.45);
      b.addBox(x + 8, y + 6, z + 4, 3.6, 14, 3.6, stone, 0.45);
      b.addBox(x, y + 13.5, z, 22, 2.8, 4.2, cream, 0.45);
      b.addCylinder(x + 12, y, z - 8, 1.4, 0.9, 10, 6, stone);
      b.addBox(x + 12, y + 11.2, z - 8, 2.2, 2.2, 2.2, brass, 0.3, 0.95);
      // Survey tent & timber crate camp
      b.addCone(x - 16, y, z + 10, 5.2, 5.5, 4, red);
      b.addBox(x - 9, y + 1.1, z + 14, 3.2, 2.2, 2.4, timber, 0.2);
    } else if (lm.kind === 'belltower') {
      // The Sunken Belltower: stepped stone plinth + tall arched belfry + bronze spire
      b.addBox(x, y + 2, z, 22, 6, 22, darkStone, 0);
      b.addBox(x, y + 6, z, 15, 4, 15, stone, 0);
      b.addBox(x, y + 16, z, 10.5, 18, 10.5, warmStone, 0);
      // Four belfry corner columns
      for (const ox of [-3.8, 3.8]) {
        for (const oz of [-3.8, 3.8]) {
          b.addBox(x + ox, y + 29, z + oz, 2.2, 9, 2.2, cream, 0);
        }
      }
      // Bronze bell hanging in the open arch
      b.addCylinder(x, y + 26.5, z, 2.4, 1.3, 3.6, 8, brass, 0.4);
      // Tapered roof + vermilion lantern finial
      b.addCone(x, y + 33.5, z, 8.2, 9.5, 4, red);
      b.addCylinder(x, y + 42, z, 0.7, 0.4, 5, 6, brass, 0.9);
    } else if (lm.kind === 'lighthouse') {
      // The Glass Lighthouse: 50m red-and-chalk banded coastal beacon
      b.addCylinder(x, y - 3, z, 12.5, 11.5, 8, 10, darkStone);
      b.addCylinder(x, y + 5, z, 9.4, 8.2, 11, 12, cream);
      b.addCylinder(x, y + 16, z, 8.2, 7.0, 10, 12, red);
      b.addCylinder(x, y + 26, z, 7.0, 5.8, 10, 12, cream);
      b.addCylinder(x, y + 36, z, 5.8, 5.2, 7, 12, red);
      // Gallery deck & glowing Fresnel lantern room
      b.addCylinder(x, y + 43, z, 7.4, 7.4, 1.8, 12, darkStone);
      b.addCylinder(x, y + 44.8, z, 4.6, 4.6, 6.2, 10, [1.0, 0.92, 0.62], 1.0);
      b.addDome(x, y + 51, z, 5.4, 5.0, 10, 4, red);
      b.addBox(x + 15, y + 4, z + 6, 13, 8, 9, cream, 0.3);
      b.addCone(x + 15, y + 8, z + 6, 8.5, 4.5, 4, red);
    } else if (lm.kind === 'aqueduct') {
      // Twin-Arch Aqueduct: 130m-long double-tier monumental canyon bridge
      const yaw = 0.22;
      const co = Math.cos(yaw), si = Math.sin(yaw);
      for (let i = -2; i <= 2; i++) {
        const px = x + i * 26 * co;
        const pz = z - i * 26 * si;
        const py = sampleTerrainHeight(px, pz);
        b.addBox(px, py + 15, pz, 8.5, 38, 10.5, warmStone, yaw);
      }
      // Upper water-channel deck + side parapets
      b.addBox(x, y + 31, z, 126, 5.5, 11.5, warmStone, yaw);
      b.addBox(x, y + 34.8, z, 126, 2.2, 12.2, cream, yaw);
      b.addBox(x, y + 19, z, 108, 3.6, 9.2, stone, yaw);
    } else if (lm.kind === 'orrery') {
      // Crown Orrery Dome: grand summit observatory visible from 2km away
      b.addCylinder(x, y - 5, z, 24, 22, 11, 12, darkStone);
      b.addCylinder(x, y + 6, z, 18, 17, 13, 14, cream);
      b.addDome(x, y + 19, z, 17.5, 16, 14, 5, [0.22, 0.45, 0.49]);
      b.addCylinder(x, y + 34, z, 3.2, 2.2, 8, 8, brass, 0.85);
      // Four grand buttress pylons
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        b.addBox(x + Math.cos(a) * 21, y + 9, z + Math.sin(a) * 21, 5, 22, 5, stone, a);
      }
    } else if (lm.kind === 'harbor') {
      // Salt-Crane Harbor: long timber pier + twin vermilion gantry cranes + beacon
      b.addBox(x - 16, 3.4, z - 16, 54, 4.5, 16, timber, 0.65);
      b.addBox(x - 36, 1.5, z - 36, 28, 3.0, 12, timber, 0.65);
      // Two tall red loading cranes
      for (const offset of [-10, 14]) {
        const cx = x + offset;
        const cz = z + offset * 0.4;
        b.addBox(cx, y + 11, cz, 2.4, 24, 2.4, red, 0.2);
        b.addBox(cx - 8, y + 22, cz - 7, 22, 2.0, 2.0, red, 0.65);
        b.addBox(cx - 16, y + 15, cz - 14, 0.8, 14, 0.8, brass, 0);
      }
      b.addBox(x + 22, y + 4.5, z + 14, 15, 9, 10, cream, 0.4);
      b.addCylinder(x - 44, 3.2, z - 42, 1.2, 0.8, 9, 8, brass, 0.9);
    } else if (lm.kind === 'windmills') {
      // Three tall coastal ridge windmills (rotating sails built in animated layer)
      const offsets = [[-36, 10], [0, 0], [36, -12]];
      for (const [ox, oz] of offsets) {
        const wy = sampleTerrainHeight(x + ox, z + oz);
        b.addCylinder(x + ox, wy - 2, z + oz, 6.2, 4.0, 22, 10, cream);
        b.addDome(x + ox, wy + 20, z + oz, 4.4, 4.2, 10, 3, red);
      }
    } else if (lm.kind === 'monoliths') {
      // Seven tall hexagonal leaning basalt columns around a brass compass slab
      b.addCylinder(x, y + 0.5, z, 11, 10, 1.8, 10, brass, 0.35);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const mx = x + Math.cos(a) * 21;
        const mz = z + Math.sin(a) * 21;
        const my = sampleTerrainHeight(mx, mz);
        const h = 19 + (i % 3) * 5.5;
        b.addCylinder(mx, my - 3, mz, 3.6, 2.4, h, 6, darkStone, 0, Math.cos(a) * -3.5, Math.sin(a) * -3.5);
        if (i % 2 === 0) {
          b.addBox(mx + Math.cos(a) * -3.5, my + h - 2, mz + Math.sin(a) * -3.5, 1.6, 1.6, 1.6, brass, 0, 0.85);
        }
      }
    } else if (lm.kind === 'seagate') {
      // Tide-Lock Sea Gate: massive twin sea pylons flanking the NW flood channel
      const gap = 30;
      const yaw = -0.65;
      const co = Math.cos(yaw), si = Math.sin(yaw);
      for (const side of [-1, 1]) {
        const px = x + side * gap * co;
        const pz = z - side * gap * si;
        b.addBox(px, 10, pz, 13, 34, 15, darkStone, yaw);
        b.addBox(px, 27, pz, 15, 4, 17, cream, yaw);
        b.addCylinder(px, 29, pz, 2.4, 1.6, 8, 8, brass, 0.9);
      }
      // Overhead signal chains / lintel arch
      b.addBox(x, 26, z, 64, 3.4, 5.2, red, yaw);
    } else if (lm.kind === 'sundial') {
      // Sun-Dial Terrace: stepped ochre podium + giant angled gnomon obelisk
      b.addCylinder(x, y - 3, z, 22, 20, 4.5, 12, warmStone);
      b.addCylinder(x, y + 1.5, z, 15, 14, 2.5, 12, cream);
      b.addCylinder(x - 4, y + 3, z + 4, 3.4, 1.1, 28, 6, brass, 0.25, 12, -10);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        b.addBox(x + Math.cos(a) * 16, y + 4.5, z + Math.sin(a) * 16, 1.8, 3.6, 1.8, red, a);
      }
    } else if (lm.kind === 'drydock') {
      // Driftwood Drydock: timber boatyard slipway + ribbed ship frame
      b.addBox(x + 14, 1.8, z + 6, 38, 3.2, 13, timber, -0.2);
      b.addBox(x - 10, y + 4, z - 8, 16, 8, 10, cream, -0.2);
      b.addCone(x - 10, y + 8, z - 8, 9.5, 4.5, 4, red);
      for (let i = -3; i <= 3; i++) {
        b.addBox(x + 10 + i * 4.5, 4.8, z + 18, 1.1, 7.5, 1.1, timber, 0.3);
        b.addBox(x + 10 + i * 4.5, 4.8, z + 26, 1.1, 7.5, 1.1, timber, -0.3);
      }
      b.addCylinder(x + 30, 2.2, z + 3, 1.1, 0.8, 8, 8, brass, 0.9);
    } else if (lm.kind === 'signal-tower') {
      // Amber Signal Tower: slender clifftop fire-beacon
      b.addBox(x, y + 4, z, 13, 10, 13, stone, 0.2);
      b.addCylinder(x, y + 9, z, 5.2, 3.2, 22, 8, warmStone);
      b.addCylinder(x, y + 31, z, 5.4, 6.2, 2.4, 8, darkStone);
      b.addDome(x, y + 33.4, z, 3.6, 4.2, 8, 3, [1.0, 0.68, 0.22], 1.0);
    }
  }

  // Sunken causeway stone bollards & tide-depth gauges along the basin crossroads
  const bollardRuns = [
    [[-215, 250], [-20, 40], 7],
    [[-20, 40], [-36, -420], 9],
    [[-280, 56], [-20, 40], 6],
    [[-20, 40], [270, 68], 7],
    [[-20, 40], [285, 385], 8],
  ];
  for (const [a, c, count] of bollardRuns) {
    for (let i = 1; i < count; i++) {
      const t = i / count;
      const bx = lerp(a[0], c[0], t);
      const bz = lerp(a[1], c[1], t);
      const dx = c[0] - a[0], dz = c[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      const px = -dz / len, pz = dx / len;
      for (const side of [-1, 1]) {
        const pxw = bx + px * side * 9.5;
        const pzw = bz + pz * side * 9.5;
        const py = sampleTerrainHeight(pxw, pzw);
        b.addCylinder(pxw, py - 0.5, pzw, 0.85, 0.65, 3.8, 6, stone);
        b.addBox(pxw, py + 3.5, pzw, 1.1, 0.8, 1.1, brass, 0, 0.72);
      }
    }
  }

  // Sunken wooden shipwrecks on the tidal flats (dramatic low-tide discovery landmarks!)
  const wrecks = [
    [118, 185, 0.6],
    [-190, -105, -0.8],
    [175, -145, 1.2],
  ];
  for (const [wx, wz, yaw] of wrecks) {
    const wy = sampleTerrainHeight(wx, wz);
    b.addBox(wx, wy + 1.6, wz, 18, 3.8, 6.2, timber, yaw);
    b.addCylinder(wx, wy + 2.5, wz, 0.6, 0.35, 13, 6, timber, 0, Math.cos(yaw) * 3.0, Math.sin(yaw) * 2.0);
    b.addBox(wx + Math.cos(yaw) * 2, wy + 9, wz + Math.sin(yaw) * 2, 7.5, 4.5, 0.4, cream, yaw + 0.3);
  }

  // Procedural coastal cypress trees, shrubs, wildgrass tufts, and sculptural rock crags across highlands & shores
  const rng = createRng(4029);
  for (let i = 0; i < 680; i++) {
    const x = (rng() * 2 - 1) * 960;
    const z = (rng() * 2 - 1) * 960;
    const h = sampleTerrainHeight(x, z);
    if (h < 2.4 || h > 46) continue;
    const n = sampleTerrainNormal(x, z);
    if (n[1] < 0.70) continue;

    // Keep clear of landmarks & road centers
    let tooClose = false;
    for (const lm of landmarks) {
      if (Math.hypot(x - lm.x, z - lm.z) < 42) { tooClose = true; break; }
    }
    if (tooClose) continue;

    const roll = rng();
    if (h > 6.0 && roll < 0.46) {
      // Stylized coastal cypress / umbrella pine
      const scale = 0.85 + rng() * 0.95;
      const trunkH = 3.6 * scale;
      b.addCylinder(x, h - 0.5, z, 0.45 * scale, 0.3 * scale, trunkH, 5, timber);
      const foliageCol = x > 220
        ? [0.46 + rng() * 0.08, 0.50 + rng() * 0.08, 0.30]
        : [0.24 + rng() * 0.08, 0.44 + rng() * 0.10, 0.29 + rng() * 0.06];
      if (rng() < 0.5) {
        b.addCone(x, h + trunkH - 1.2, z, 2.8 * scale, 7.2 * scale, 6, foliageCol);
        b.addCone(x, h + trunkH + 2.4 * scale, z, 2.0 * scale, 5.2 * scale, 6, foliageCol);
      } else {
        b.addDome(x, h + trunkH - 0.4, z, 3.6 * scale, 2.8 * scale, 7, 3, foliageCol);
      }
    } else if (roll < 0.74) {
      // Coastal rosemary shrub / golden grass cluster for rich close-up ground texture
      const r = 1.1 + rng() * 1.4;
      const bushCol = rng() < 0.4 ? [0.56, 0.61, 0.32] : [0.28, 0.48, 0.34];
      b.addDome(x, h - 0.2, z, r, r * 0.72, 6, 2, bushCol);
      b.addDome(x + r * 0.7, h - 0.2, z + r * 0.4, r * 0.7, r * 0.55, 5, 2, [0.44, 0.54, 0.31]);
    } else {
      // Layered limestone / ochre / basalt rock outcrop cluster
      const r = 1.7 + rng() * 3.1;
      const rockCol = x > 240 ? warmStone : x < -450 ? darkStone : stone;
      b.addDome(x, h - r * 0.35, z, r, r * 0.92, 6, 2, rockCol);
      b.addDome(x + r * 0.65, h - r * 0.3, z - r * 0.4, r * 0.65, r * 0.65, 5, 2, rockCol);
    }
  }

  // Hand-placed foreground cliff crags & coastal shrubs framing Chalk Overlook ridge
  const overlookProps = [
    [-388, 398, 3.6, 'rock'], [-326, 412, 3.2, 'rock'], [-334, 384, 2.4, 'shrub'],
    [-376, 392, 2.2, 'shrub'], [-352, 385, 1.9, 'shrub'], [-318, 395, 2.8, 'rock'],
  ];
  for (const [ox, oz, rad, kind] of overlookProps) {
    const oy = sampleTerrainHeight(ox, oz);
    if (kind === 'rock') {
      b.addDome(ox, oy - rad * 0.35, oz, rad, rad * 0.85, 6, 2, stone);
      b.addDome(ox + rad * 0.6, oy - rad * 0.3, oz + rad * 0.3, rad * 0.55, rad * 0.55, 5, 2, cream);
    } else {
      b.addDome(ox, oy - 0.2, oz, rad, rad * 0.68, 6, 2, [0.32, 0.51, 0.34]);
      b.addDome(ox + rad * 0.55, oy - 0.2, oz - rad * 0.35, rad * 0.7, rad * 0.52, 5, 2, [0.58, 0.62, 0.34]);
    }
  }

  return b.finish();
}

// Build reusable unit animated meshes (character, rover, skiff, windmill blades, orrery rings, beacon crystal, cairn)
export function buildDynamicAssetMeshes() {
  return {
    surveyor: buildSurveyorMesh(),
    roverBody: buildRoverBodyMesh(),
    roverWheel: buildRoverWheelMesh(),
    skiffHull: buildSkiffHullMesh(),
    skiffSail: buildSkiffSailMesh(),
    windmillBlades: buildWindmillBladesMesh(),
    orreryRings: buildOrreryRingsMesh(),
    lighthouseBeam: buildLighthouseBeamMesh(),
    relicCrystal: buildRelicCrystalMesh(),
    surveyCairn: buildCairnMesh(),
    shadowDisc: buildShadowDiscMesh(),
    particleCube: buildParticleCubeMesh(),
    seabird: buildSeabirdMesh(),
  };
}

function buildSeabirdMesh() {
  const b = createPropBuilder();
  const white = [0.98, 0.97, 0.94];
  const wingTip = [0.22, 0.28, 0.33];
  // Sleek soaring gull silhouette (double-sided wings)
  b.addBox(0, 0, 0, 0.45, 0.32, 1.4, white, 0, 0.25);
  // Left & right swept wings
  b.addQuad([-0.2, 0.05, 0.35], [-2.1, 0.55, -0.15], [-2.1, 0.55, -0.7], [-0.2, 0.05, -0.4], white, 0.2);
  b.addQuad([-0.2, 0.05, -0.4], [-2.1, 0.55, -0.7], [-2.1, 0.55, -0.15], [-0.2, 0.05, 0.35], white, 0.2);
  b.addTri([-2.1, 0.55, -0.15], [-3.4, 0.25, -0.65], [-2.1, 0.55, -0.7], wingTip, 0.15);
  b.addQuad([0.2, 0.05, -0.4], [2.1, 0.55, -0.7], [2.1, 0.55, -0.15], [0.2, 0.05, 0.35], white, 0.2);
  b.addQuad([0.2, 0.05, 0.35], [2.1, 0.55, -0.15], [2.1, 0.55, -0.7], [0.2, 0.05, -0.4], white, 0.2);
  b.addTri([2.1, 0.55, -0.7], [3.4, 0.25, -0.65], [2.1, 0.55, -0.15], wingTip, 0.15);
  return b.finish();
}

function buildSurveyorMesh() {
  const b = createPropBuilder();
  const coat = [0.16, 0.31, 0.39];
  const scarf = PALETTE.vermilion;
  const pack = [0.58, 0.39, 0.23];
  const hat = [0.89, 0.84, 0.72];
  const skin = [0.86, 0.72, 0.59];
  const boots = [0.22, 0.19, 0.17];

  // Legs
  b.addBox(-0.22, 0.55, 0, 0.24, 1.1, 0.26, boots);
  b.addBox(0.22, 0.55, 0, 0.24, 1.1, 0.26, boots);
  // Coastal cloak / torso
  b.addCylinder(0, 0.85, 0, 0.55, 0.36, 1.15, 7, coat);
  // Explorer backpack + rolled map tube
  b.addBox(0, 1.48, -0.44, 0.62, 0.76, 0.34, pack);
  b.addCylinder(0, 1.92, -0.46, 0.14, 0.14, 0.75, 6, PALETTE.brass, 0.25, 0.3, 0);
  // Flowing vermilion survey scarf
  b.addBox(0, 1.88, -0.15, 0.72, 0.22, 0.55, scarf);
  b.addBox(0.18, 1.56, -0.66, 0.22, 0.72, 0.14, scarf, 0.25);
  // Head + wide sun-brim expedition hat
  b.addDome(0, 2.02, 0, 0.28, 0.34, 8, 3, skin);
  b.addCylinder(0, 2.26, 0, 0.66, 0.64, 0.08, 10, hat);
  b.addCone(0, 2.34, 0, 0.34, 0.28, 8, hat);
  // Brass survey staff held at side
  b.addCylinder(0.56, 0.1, 0.12, 0.06, 0.05, 2.5, 6, PALETTE.brass, 0.15);
  b.addBox(0.56, 2.66, 0.12, 0.24, 0.24, 0.24, [1.0, 0.86, 0.42], 0.5, 0.95);
  return b.finish();
}

function buildRoverBodyMesh() {
  const b = createPropBuilder();
  const hull = [0.89, 0.62, 0.24]; // Ochre-brass expedition body
  const frame = [0.19, 0.23, 0.27];
  const glass = [0.48, 0.79, 0.82];
  const accent = PALETTE.vermilion;
  const light = [1.0, 0.95, 0.72];

  // Lower chassis + skid plate
  b.addBox(0, 0.85, 0, 2.35, 0.68, 4.7, frame);
  // Sculpted hood & cargo bed
  b.addBox(0, 1.38, 0.35, 2.15, 0.62, 3.9, hull);
  b.addBox(0, 1.48, -1.65, 2.05, 0.58, 1.2, accent);
  // Roll-cage cabin + tinted windshield
  b.addBox(0, 2.02, 0.05, 1.85, 0.78, 1.95, glass);
  b.addBox(0, 2.48, 0.05, 1.92, 0.16, 2.05, frame);
  // Roof survey rack + amber beacon bar
  b.addBox(0, 2.74, -0.35, 1.35, 0.32, 1.0, [0.92, 0.89, 0.80]);
  b.addBox(0, 2.72, 0.75, 1.4, 0.22, 0.25, accent, 0, 0.9);
  // Twin front headlights & rear tail beacons
  b.addBox(-0.72, 1.35, 2.34, 0.42, 0.24, 0.14, light, 0, 1.0);
  b.addBox(0.72, 1.35, 2.34, 0.42, 0.24, 0.14, light, 0, 1.0);
  b.addBox(-0.75, 1.36, -2.36, 0.38, 0.22, 0.12, accent, 0, 0.85);
  b.addBox(0.75, 1.36, -2.36, 0.38, 0.22, 0.12, accent, 0, 0.85);
  // Radio whip antenna
  b.addCylinder(-0.85, 1.8, -1.9, 0.04, 0.02, 2.2, 5, frame);
  b.addBox(-0.85, 4.05, -1.9, 0.22, 0.22, 0.22, accent, 0, 0.95);
  return b.finish();
}

function buildRoverWheelMesh() {
  const b = createPropBuilder();
  const tire = [0.15, 0.17, 0.19];
  const hub = PALETTE.brass;
  // Build horizontal cylinder along X by stacking rotated segments
  const segs = 10;
  const r = 0.68;
  const w = 0.48;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const y0 = Math.cos(a0) * r, z0 = Math.sin(a0) * r;
    const y1 = Math.cos(a1) * r, z1 = Math.sin(a1) * r;
    b.addQuad([-w, y0, z0], [w, y0, z0], [w, y1, z1], [-w, y1, z1], tire);
    b.addTri([-w, 0, 0], [-w, y1, z1], [-w, y0, z0], i % 2 === 0 ? hub : tire);
    b.addTri([w, 0, 0], [w, y0, z0], [w, y1, z1], i % 2 === 0 ? hub : tire);
  }
  return b.finish();
}

function buildSkiffHullMesh() {
  const b = createPropBuilder();
  const cream = [0.93, 0.90, 0.82];
  const teal = [0.15, 0.46, 0.50];
  const timber = [0.54, 0.35, 0.20];
  const red = PALETTE.vermilion;

  // Main sleek trimaran hull
  b.addBox(0, 0.55, 0, 1.65, 0.72, 4.8, cream);
  // Pointed prow
  b.addTri([-0.82, 0.9, 2.4], [0.82, 0.9, 2.4], [0, 1.05, 4.2], cream);
  b.addTri([-0.82, 0.2, 2.4], [0, 1.05, 4.2], [-0.82, 0.9, 2.4], teal);
  b.addTri([0.82, 0.2, 2.4], [0.82, 0.9, 2.4], [0, 1.05, 4.2], teal);
  // Outrigger pontoons (left & right) + crossbeams
  b.addBox(-2.2, 0.42, -0.1, 0.48, 0.42, 4.1, teal);
  b.addBox(2.2, 0.42, -0.1, 0.48, 0.42, 4.1, teal);
  b.addBox(0, 0.86, 0.85, 4.6, 0.16, 0.32, timber);
  b.addBox(0, 0.86, -1.05, 4.6, 0.16, 0.32, timber);
  // Deck & stern lantern
  b.addBox(0, 0.96, -0.35, 1.35, 0.14, 3.4, timber);
  b.addCylinder(0, 1.0, 0.55, 0.14, 0.09, 6.2, 6, timber);
  b.addBox(0, 1.55, -2.2, 0.36, 0.36, 0.36, [1.0, 0.86, 0.42], 0, 0.95);
  // Vermilion hull stripe
  b.addBox(0, 0.72, 0, 1.72, 0.18, 4.6, red);
  return b.finish();
}

function buildSkiffSailMesh() {
  const b = createPropBuilder();
  const sail = [0.96, 0.84, 0.56];
  const stripe = PALETTE.vermilion;
  // Curved billowing lateen sail mounted at origin (0,0,0) = mast base
  const p0 = [0, 1.5, 0.05];
  const p1 = [0.55, 1.8, -2.95];
  const p2 = [0.65, 4.2, -2.15];
  const p3 = [0, 6.9, 0.05];
  // Double-sided sail panels with vermilion stripe band
  b.addQuad(p0, p1, p2, p3, sail);
  b.addQuad(p3, p2, p1, p0, sail);
  b.addBox(0.35, 3.6, -1.25, 0.25, 0.75, 2.35, stripe);
  // Boom spar
  b.addBox(0.28, 1.65, -1.45, 0.12, 0.12, 3.1, [0.46, 0.30, 0.18]);
  return b.finish();
}

function buildWindmillBladesMesh() {
  const b = createPropBuilder();
  const spar = [0.45, 0.29, 0.18];
  const canvas = [0.96, 0.93, 0.84];
  b.addBox(0, 0, 0, 1.4, 1.4, 1.6, PALETTE.vermilion);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const cx = Math.cos(a), sy = Math.sin(a);
    const px = -sy, py = cx;
    const inner = [cx * 1.0, sy * 1.0, 0.3];
    const outer = [cx * 12.5, sy * 12.5, 0.3];
    const side1 = [cx * 12.5 + px * 2.4, sy * 12.5 + py * 2.4, 0.5];
    const side0 = [cx * 2.4 + px * 1.9, sy * 2.4 + py * 1.9, 0.5];
    b.addQuad(inner, outer, side1, side0, canvas);
    b.addQuad(side0, side1, outer, inner, canvas);
    b.addQuad(inner, [cx * 12.6, sy * 12.6, 0.15], [cx * 12.6 + px * 0.4, sy * 12.6 + py * 0.4, 0.15], [cx * 1.0 + px * 0.4, sy * 1.0 + py * 0.4, 0.15], spar);
  }
  return b.finish();
}

function buildOrreryRingsMesh() {
  const b = createPropBuilder();
  const brass = PALETTE.brass;
  const glow = [1.0, 0.91, 0.62];
  b.addRing(0, 0, 0, 26, 0.78, 28, 0.42, 0.25, brass, 0.55);
  b.addRing(0, 0, 0, 20.5, 0.65, 24, -0.58, 0.48, glow, 0.72);
  b.addRing(0, 0, 0, 14.5, 0.55, 20, 0.85, -0.32, PALETTE.vermilion, 0.45);
  return b.finish();
}

function buildLighthouseBeamMesh() {
  const b = createPropBuilder();
  const beam = [1.0, 0.94, 0.72];
  // Twin sweeping light cones
  for (const dir of [-1, 1]) {
    const a = [0, 0, 0];
    const p1 = [dir * 160, 12, -14];
    const p2 = [dir * 160, 12, 14];
    const p3 = [dir * 160, -8, 14];
    const p4 = [dir * 160, -8, -14];
    b.addTri(a, p1, p2, beam, 1.0);
    b.addTri(a, p2, p3, beam, 1.0);
    b.addTri(a, p3, p4, beam, 1.0);
    b.addTri(a, p4, p1, beam, 1.0);
  }
  return b.finish();
}

function buildRelicCrystalMesh() {
  const b = createPropBuilder();
  const gold = [1.0, 0.82, 0.32];
  const teal = [0.35, 0.92, 0.88];
  b.addCone(0, 1.2, 0, 0.95, 1.6, 5, gold, 0.95);
  b.addCone(0, 1.2, 0, 0.95, -1.2, 5, teal, 0.85);
  b.addRing(0, 1.2, 0, 1.65, 0.11, 12, 0.35, 0.2, gold, 0.9);
  return b.finish();
}

function buildCairnMesh() {
  const b = createPropBuilder();
  const stone = [0.85, 0.82, 0.74];
  b.addCylinder(0, 0, 0, 1.15, 0.85, 0.7, 6, stone);
  b.addCylinder(0, 0.7, 0, 0.78, 0.52, 0.65, 6, stone);
  b.addCylinder(0, 1.35, 0, 0.45, 0.25, 0.55, 6, stone);
  b.addCylinder(0, 1.85, 0, 0.08, 0.06, 2.3, 5, PALETTE.brass, 0.3);
  b.addBox(0.5, 3.65, 0, 1.1, 0.65, 0.12, PALETTE.vermilion, 0, 0.95);
  return b.finish();
}

function buildShadowDiscMesh() {
  const b = createPropBuilder();
  const dark = [0.14, 0.19, 0.21];
  const segs = 12;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    b.addTri([0, 0.08, 0], [Math.cos(a1), 0.08, Math.sin(a1)], [Math.cos(a0), 0.08, Math.sin(a0)], dark);
  }
  return b.finish();
}

function buildParticleCubeMesh() {
  // Sculpted organic sea-foam / dust cloud puff instead of a sharp flat box
  const b = createPropBuilder();
  const puff = [0.97, 0.96, 0.92];
  b.addDome(0, -0.15, 0, 0.65, 0.65, 7, 3, puff, 0.72);
  b.addDome(0.28, -0.05, 0.18, 0.42, 0.44, 6, 2, [1.0, 0.98, 0.94], 0.78);
  b.addDome(-0.24, -0.08, -0.16, 0.38, 0.38, 6, 2, [0.92, 0.94, 0.91], 0.68);
  return b.finish();
}

// Build dynamic 3D glowing route ribbon + sleek brass guideposts floating gently above terrain/water
export function buildRouteRibbonGeometry(points, waterY) {
  const b = createPropBuilder();
  if (!points || points.length < 2) return b.finish();
  const brass = [0.98, 0.80, 0.34];
  const verm = PALETTE.vermilion;

  // Start slightly ahead of the player so the foreground stays uncluttered
  const startIdx = points.length > 3 ? 1 : 0;
  for (let i = startIdx; i < points.length - 1; i++) {
    const [ax, az] = points[i];
    const [bx, bz] = points[i + 1];
    const ay = Math.max(sampleTerrainHeight(ax, az), waterY) + 0.55;
    const by = Math.max(sampleTerrainHeight(bx, bz), waterY) + 0.55;
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    const px = (-dz / len) * 0.42;
    const pz = (dx / len) * 0.42;

    const col = i % 2 === 0 ? brass : verm;
    const p0 = [ax - px, ay, az - pz];
    const p1 = [ax + px, ay, az + pz];
    const p2 = [bx + px, by, bz + pz];
    const p3 = [bx - px, by, bz - pz];
    b.addQuad(p0, p1, p2, p3, col, 0.88);

    // Subtle brass survey trail markers every 4th segment
    if (i > startIdx && i % 4 === 0) {
      b.addCylinder(ax, ay - 0.5, az, 0.16, 0.1, 3.2, 5, col, 0.8);
      b.addCone(ax, ay + 2.7, az, 0.52, 1.15, 5, brass, 0.98);
    }
  }

  // Tall beacon pillar + halo ring at the active destination!
  const [tx, tz] = points[points.length - 1];
  const ty = Math.max(sampleTerrainHeight(tx, tz), waterY);
  b.addCylinder(tx, ty, tz, 0.95, 0.32, 62, 8, [1.0, 0.84, 0.38], 1.0);
  b.addRing(tx, ty + 16, tz, 6.8, 0.42, 18, 0, 0, verm, 1.0);
  return b.finish();
}
