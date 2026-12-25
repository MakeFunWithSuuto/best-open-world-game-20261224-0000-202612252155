// WebGL2 3D rendering engine for TIDEMARK: sky dome, terrain, landmarks, vehicles, water, route ribbon, particles.

import { SKY_VERT, SKY_FRAG, TERRAIN_VERT, TERRAIN_FRAG, PROP_VERT, PROP_FRAG, WATER_VERT, WATER_FRAG } from './shaders.js';
import {
  buildTerrainMesh,
  buildWaterMesh,
  buildWorldStaticProps,
  buildDynamicAssetMeshes,
  buildRouteRibbonGeometry,
} from './geometry.js';
import { mat4Identity, mat4Perspective, mat4LookAt, mat4Multiply, mat4Transform } from './math.js';
import { sampleTerrainHeight } from './terrain.js';

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Shader compile error: ${info}`);
  }
  return sh;
}

function createProgram(gl, vsSrc, fsSrc) {
  const prog = gl.createProgram();
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`Program link error: ${gl.getProgramInfoLog(prog)}`);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return prog;
}

function invertMat4(m) {
  const inv = new Float32Array(16);
  const m00 = m[0], m01 = m[1], m02 = m[2], m03 = m[3];
  const m10 = m[4], m11 = m[5], m12 = m[6], m13 = m[7];
  const m20 = m[8], m21 = m[9], m22 = m[10], m23 = m[11];
  const m30 = m[12], m31 = m[13], m32 = m[14], m33 = m[15];

  const b00 = m00 * m11 - m01 * m10, b01 = m00 * m12 - m02 * m10;
  const b02 = m00 * m13 - m03 * m10, b03 = m01 * m12 - m02 * m11;
  const b04 = m01 * m13 - m03 * m11, b05 = m02 * m13 - m03 * m12;
  const b06 = m20 * m31 - m21 * m30, b07 = m20 * m32 - m22 * m30;
  const b08 = m20 * m33 - m23 * m30, b09 = m21 * m32 - m22 * m31;
  const b10 = m21 * m33 - m23 * m31, b11 = m22 * m33 - m23 * m32;

  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (Math.abs(det) < 1e-8) return mat4Identity();
  det = 1 / det;

  inv[0] = (m11 * b11 - m12 * b10 + m13 * b09) * det;
  inv[1] = (m02 * b10 - m01 * b11 - m03 * b09) * det;
  inv[2] = (m31 * b05 - m32 * b04 + m33 * b03) * det;
  inv[3] = (m22 * b04 - m21 * b05 - m23 * b03) * det;
  inv[4] = (m12 * b08 - m10 * b11 - m13 * b07) * det;
  inv[5] = (m00 * b11 - m02 * b08 + m03 * b07) * det;
  inv[6] = (m32 * b02 - m30 * b05 - m33 * b01) * det;
  inv[7] = (m20 * b05 - m22 * b02 + m23 * b01) * det;
  inv[8] = (m10 * b10 - m11 * b08 + m13 * b06) * det;
  inv[9] = (m01 * b08 - m00 * b10 - m03 * b06) * det;
  inv[10] = (m30 * b04 - m31 * b02 + m33 * b00) * det;
  inv[11] = (m21 * b02 - m20 * b04 - m23 * b00) * det;
  inv[12] = (m11 * b07 - m10 * b09 - m12 * b06) * det;
  inv[13] = (m00 * b09 - m01 * b07 + m02 * b06) * det;
  inv[14] = (m31 * b01 - m30 * b03 - m32 * b00) * det;
  inv[15] = (m20 * b03 - m21 * b01 + m22 * b00) * det;
  return inv;
}

function uploadPropVao(gl, prog, mesh) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);

  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

  const stride = 10 * 4;
  const locPos = gl.getAttribLocation(prog, 'aPos');
  const locNorm = gl.getAttribLocation(prog, 'aNorm');
  const locCol = gl.getAttribLocation(prog, 'aCol');
  const locEm = gl.getAttribLocation(prog, 'aEmissive');
  gl.enableVertexAttribArray(locPos);
  gl.vertexAttribPointer(locPos, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(locNorm);
  gl.vertexAttribPointer(locNorm, 3, gl.FLOAT, false, stride, 12);
  gl.enableVertexAttribArray(locCol);
  gl.vertexAttribPointer(locCol, 3, gl.FLOAT, false, stride, 24);
  gl.enableVertexAttribArray(locEm);
  gl.vertexAttribPointer(locEm, 1, gl.FLOAT, false, stride, 36);

  gl.bindVertexArray(null);
  return { vao, vbo, ibo, count: mesh.count };
}

export function createRenderer(canvas, landmarks) {
  const gl = canvas.getContext('webgl2', {
    antialias: true,
    alpha: false,
    depth: true,
    preserveDrawingBuffer: true,
  });
  if (!gl) throw new Error('WebGL2 is required to play TIDEMARK.');

  const skyProg = createProgram(gl, SKY_VERT, SKY_FRAG);
  const terrainProg = createProgram(gl, TERRAIN_VERT, TERRAIN_FRAG);
  const propProg = createProgram(gl, PROP_VERT, PROP_FRAG);
  const waterProg = createProgram(gl, WATER_VERT, WATER_FRAG);

  // Fullscreen triangle for procedural sky dome
  const skyVao = gl.createVertexArray();
  gl.bindVertexArray(skyVao);
  const skyVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, skyVbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const skyPosLoc = gl.getAttribLocation(skyProg, 'aPos');
  gl.enableVertexAttribArray(skyPosLoc);
  gl.vertexAttribPointer(skyPosLoc, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // Static terrain VAO
  const terrainMesh = buildTerrainMesh();
  const terrainVao = gl.createVertexArray();
  gl.bindVertexArray(terrainVao);
  const tVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, tVbo);
  gl.bufferData(gl.ARRAY_BUFFER, terrainMesh.vertices, gl.STATIC_DRAW);
  const tIbo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tIbo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, terrainMesh.indices, gl.STATIC_DRAW);
  const tStride = 11 * 4;
  for (const [name, size, offset] of [['aPos', 3, 0], ['aNorm', 3, 12], ['aCol', 3, 24], ['aMeta', 2, 36]]) {
    const loc = gl.getAttribLocation(terrainProg, name);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, tStride, offset);
  }
  gl.bindVertexArray(null);

  // Dynamic water VAO
  const waterMesh = buildWaterMesh();
  const waterVao = gl.createVertexArray();
  gl.bindVertexArray(waterVao);
  const wVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, wVbo);
  gl.bufferData(gl.ARRAY_BUFFER, waterMesh.vertices, gl.STATIC_DRAW);
  const wIbo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wIbo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, waterMesh.indices, gl.STATIC_DRAW);
  const wLocXZ = gl.getAttribLocation(waterProg, 'aXZ');
  const wLocBed = gl.getAttribLocation(waterProg, 'aBedY');
  gl.enableVertexAttribArray(wLocXZ);
  gl.vertexAttribPointer(wLocXZ, 2, gl.FLOAT, false, 12, 0);
  gl.enableVertexAttribArray(wLocBed);
  gl.vertexAttribPointer(wLocBed, 1, gl.FLOAT, false, 12, 8);
  gl.bindVertexArray(null);

  // Static world props (all 12 landmarks, bollards, wrecks, trees, boulders)
  const staticPropsVao = uploadPropVao(gl, propProg, buildWorldStaticProps(landmarks));

  // Reusable animated assets
  const rawAssets = buildDynamicAssetMeshes();
  const assets = {};
  for (const [k, m] of Object.entries(rawAssets)) {
    assets[k] = uploadPropVao(gl, propProg, m);
  }

  // Dynamic route ribbon VAO (rebuilt when route or tide changes significantly)
  let routeVao = null;
  let routeKey = '';

  const ident = mat4Identity();

  // Uniform location caches
  const skyU = {
    invVP: gl.getUniformLocation(skyProg, 'uInvViewProj'),
    camPos: gl.getUniformLocation(skyProg, 'uCamPos'),
    sunDir: gl.getUniformLocation(skyProg, 'uSunDir'),
    time: gl.getUniformLocation(skyProg, 'uTime'),
  };
  const terrainU = {
    vp: gl.getUniformLocation(terrainProg, 'uViewProj'),
    camPos: gl.getUniformLocation(terrainProg, 'uCamPos'),
    sunDir: gl.getUniformLocation(terrainProg, 'uSunDir'),
    waterY: gl.getUniformLocation(terrainProg, 'uWaterY'),
    time: gl.getUniformLocation(terrainProg, 'uTime'),
  };
  const propU = {
    vp: gl.getUniformLocation(propProg, 'uViewProj'),
    model: gl.getUniformLocation(propProg, 'uModel'),
    camPos: gl.getUniformLocation(propProg, 'uCamPos'),
    sunDir: gl.getUniformLocation(propProg, 'uSunDir'),
    time: gl.getUniformLocation(propProg, 'uTime'),
  };
  const waterU = {
    vp: gl.getUniformLocation(waterProg, 'uViewProj'),
    waterY: gl.getUniformLocation(waterProg, 'uWaterY'),
    time: gl.getUniformLocation(waterProg, 'uTime'),
    camPos: gl.getUniformLocation(waterProg, 'uCamPos'),
    sunDir: gl.getUniformLocation(waterProg, 'uSunDir'),
  };

  function drawProp(meshObj, modelMat) {
    if (!meshObj || meshObj.count === 0) return;
    gl.uniformMatrix4fv(propU.model, false, modelMat);
    gl.bindVertexArray(meshObj.vao);
    gl.drawElements(gl.TRIANGLES, meshObj.count, gl.UNSIGNED_INT, 0);
  }

  function ensureRouteMesh(routePoints, waterY) {
    const key = routePoints && routePoints.length > 1
      ? `${routePoints.length}:${Math.round(routePoints[0][0])},${Math.round(routePoints[0][1])}:${Math.round(routePoints[routePoints.length - 1][0])},${Math.round(routePoints[routePoints.length - 1][1])}:${Math.round(waterY * 2)}`
      : 'empty';
    if (key === routeKey && routeVao) return;
    routeKey = key;
    if (routeVao) {
      gl.deleteBuffer(routeVao.vbo);
      gl.deleteBuffer(routeVao.ibo);
      gl.deleteVertexArray(routeVao.vao);
      routeVao = null;
    }
    if (routePoints && routePoints.length >= 2) {
      routeVao = uploadPropVao(gl, propProg, buildRouteRibbonGeometry(routePoints, waterY));
    }
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  function renderFrame(state) {
    resize();
    const { camera, tide, player, rover, skiffs, relics, cairns, route, particles, landmarks: lms } = state;

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.BLEND);
    gl.clearColor(0.55, 0.72, 0.78, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const aspect = canvas.width / Math.max(1, canvas.height);
    const proj = mat4Perspective(camera.fov, aspect, 0.6, 2600);
    const view = mat4LookAt(camera.pos, camera.target, [0, 1, 0]);
    const vp = mat4Multiply(proj, view);
    const invVP = invertMat4(vp);
    const t = tide.elapsed;

    // 1. Procedural Sky Dome
    gl.depthMask(false);
    gl.useProgram(skyProg);
    gl.uniformMatrix4fv(skyU.invVP, false, invVP);
    gl.uniform3fv(skyU.camPos, camera.pos);
    gl.uniform3fv(skyU.sunDir, tide.sunDir);
    gl.uniform1f(skyU.time, t);
    gl.bindVertexArray(skyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);

    // 2. Continuous Heightfield Terrain
    gl.useProgram(terrainProg);
    gl.uniformMatrix4fv(terrainU.vp, false, vp);
    gl.uniform3fv(terrainU.camPos, camera.pos);
    gl.uniform3fv(terrainU.sunDir, tide.sunDir);
    gl.uniform1f(terrainU.waterY, tide.waterY);
    gl.uniform1f(terrainU.time, t);
    gl.bindVertexArray(terrainVao);
    gl.drawElements(gl.TRIANGLES, terrainMesh.count, gl.UNSIGNED_INT, 0);

    // 3. Static Landmarks, Foliage, Bollards, Shipwrecks & Dynamic Entities
    gl.useProgram(propProg);
    gl.uniformMatrix4fv(propU.vp, false, vp);
    gl.uniform3fv(propU.camPos, camera.pos);
    gl.uniform3fv(propU.sunDir, tide.sunDir);
    gl.uniform1f(propU.time, t);

    drawProp(staticPropsVao, ident);

    // Animated landmark mechanisms (Windmill blades, Crown Orrery rings, Lighthouse Fresnel sweep)
    for (const lm of lms) {
      if (lm.kind === 'windmills') {
        const offsets = [[-36, 10], [0, 0], [36, -12]];
        offsets.forEach(([ox, oz], idx) => {
          const wy = sampleTerrainHeight(lm.x + ox, lm.z + oz) + 19.5;
          const m = mat4Transform([lm.x + ox, wy, lm.z + oz + 4.3], 0, 0, t * (0.9 + idx * 0.14) + idx);
          drawProp(assets.windmillBlades, m);
        });
      } else if (lm.kind === 'orrery') {
        const m = mat4Transform([lm.x, lm.y + 32, lm.z], t * 0.28, Math.sin(t * 0.2) * 0.12, 0);
        drawProp(assets.orreryRings, m);
      } else if (lm.kind === 'lighthouse') {
        const m = mat4Transform([lm.x, lm.y + 47.8, lm.z], t * 0.45, 0, 0);
        drawProp(assets.lighthouseBeam, m);
      }
    }

    // Active Route Ribbon & Destination Beacon
    ensureRouteMesh(route?.points, tide.waterY);
    if (routeVao) {
      drawProp(routeVao, ident);
    }

    // Collectible Tide Relics (bobbing & spinning)
    for (let i = 0; i < relics.length; i++) {
      const r = relics[i];
      if (r.collected) continue;
      const baseH = Math.max(r.y, r.tideTag === 'high' ? tide.waterY : r.y);
      const bob = Math.sin(t * 2.6 + i) * 0.45;
      drawProp(assets.relicCrystal, mat4Transform([r.x, baseH + 1.1 + bob, r.z], t * 1.4 + i, 0, 0, 1.25, 1.25, 1.25));
    }

    // Player-placed Survey Cairns
    for (let i = 0; i < cairns.length; i++) {
      const c = cairns[i];
      drawProp(assets.surveyCairn, mat4Transform([c.x, c.y, c.z], c.yaw, 0, 0));
    }

    // Saltstrider Rover + 4 articulated spinning wheels + contact shadow
    {
      const rv = rover;
      const groundY = sampleTerrainHeight(rv.x, rv.z);
      drawProp(assets.shadowDisc, mat4Transform([rv.x, groundY + 0.08, rv.z], rv.yaw, rv.pitch, rv.roll, 2.2, 1, 3.0));
      drawProp(assets.roverBody, mat4Transform([rv.x, rv.y, rv.z], rv.yaw, rv.pitch, rv.roll));
      const wheelOffsets = [
        [-1.32, 0.68, 1.55, true],
        [1.32, 0.68, 1.55, true],
        [-1.32, 0.68, -1.55, false],
        [1.32, 0.68, -1.55, false],
      ];
      const cy = Math.cos(rv.yaw), sy = Math.sin(rv.yaw);
      for (const [lx, ly, lz, front] of wheelOffsets) {
        const wx = rv.x + lx * cy + lz * sy;
        const wz = rv.z - lx * sy + lz * cy;
        const wy = rv.y + ly - lz * Math.sin(rv.pitch) + lx * Math.sin(rv.roll);
        const wYaw = rv.yaw + (front ? rv.steerAngle : 0);
        drawProp(assets.roverWheel, mat4Transform([wx, wy, wz], wYaw, rv.wheelSpin, 0));
      }
    }

    // Tidecutter Sail-Skiffs (hull + wind-trimmed billowing sail)
    for (const sk of skiffs) {
      drawProp(assets.skiffHull, mat4Transform([sk.x, sk.y, sk.z], sk.yaw, sk.pitch, sk.heel));
      const mastX = sk.x + Math.sin(sk.yaw) * 0.55;
      const mastZ = sk.z + Math.cos(sk.yaw) * 0.55;
      drawProp(assets.skiffSail, mat4Transform([mastX, sk.y, mastZ], sk.yaw + sk.sailTrim, sk.pitch * 0.5, sk.heel));
    }

    // Surveyor Character (visible when on foot, or seated in skiff deck!)
    if (player.mode === 'foot') {
      const groundY = sampleTerrainHeight(player.x, player.z);
      drawProp(assets.shadowDisc, mat4Transform([player.x, groundY + 0.06, player.z], 0, 0, 0, 0.9, 1, 0.9));
      const strideTilt = Math.sin(player.walkCycle * 10) * Math.min(0.14, player.speed * 0.01);
      const bob = Math.abs(Math.sin(player.walkCycle * 10)) * Math.min(0.18, player.speed * 0.015);
      drawProp(assets.surveyor, mat4Transform([player.x, player.y + bob, player.z], player.yaw, strideTilt * 0.5, strideTilt));
    } else if (player.mode === 'skiff' && player.activeSkiff) {
      const sk = player.activeSkiff;
      const sx = sk.x - Math.sin(sk.yaw) * 0.85;
      const sz = sk.z - Math.cos(sk.yaw) * 0.85;
      drawProp(assets.surveyor, mat4Transform([sx, sk.y + 0.72, sz], sk.yaw, sk.pitch, sk.heel, 0.85, 0.85, 0.85));
    }

    // Dust plumes, sea-spray particles, and sky wind ribbons
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const s = p.size * (p.life / p.maxLife);
      drawProp(assets.particleCube, mat4Transform([p.x, p.y, p.z], p.yaw || 0, 0, 0, s * (p.stretchX || 1), s * (p.stretchY || 1), s * (p.stretchZ || 1)));
    }

    // Living coastal seabird flocks wheeling in thermal currents over the basin & landmarks
    const flockCenters = [
      [-120, 42, 160, 72, 0.24],
      [-260, 52, -290, 88, -0.21],
      [95, 48, 80, 95, 0.19],
      [-310, 40, 320, 46, 0.32],
    ];
    for (let f = 0; f < flockCenters.length; f++) {
      const [fx, fy, fz, rad, spd] = flockCenters[f];
      for (let b = 0; b < 4; b++) {
        const ang = t * spd + f * 1.7 + b * 0.42;
        const bx = fx + Math.cos(ang) * (rad + b * 8);
        const bz = fz + Math.sin(ang) * (rad + b * 6);
        const by = fy + Math.sin(t * 1.3 + b * 1.4 + f) * 3.5 + b * 2.2;
        const heading = Math.atan2(-Math.sin(ang) * spd, Math.cos(ang) * spd);
        const bank = spd > 0 ? 0.24 : -0.24;
        drawProp(assets.seabird, mat4Transform([bx, by, bz], heading, 0.05, bank, 1.35, 1.35, 1.35));
      }
    }

    // 4. Translucent Tidal Water Surface with Depth Refraction & Shoreline Foam
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.useProgram(waterProg);
    gl.uniformMatrix4fv(waterU.vp, false, vp);
    gl.uniform1f(waterU.waterY, tide.waterY);
    gl.uniform1f(waterU.time, t);
    gl.uniform3fv(waterU.camPos, camera.pos);
    gl.uniform3fv(waterU.sunDir, tide.sunDir);
    gl.bindVertexArray(waterVao);
    gl.drawElements(gl.TRIANGLES, waterMesh.count, gl.UNSIGNED_INT, 0);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  return { renderFrame, resize };
}
