// Live HUD controller: top compass ribbon, tide/wind telemetry, active contract, and 1:1 topographical minimap.

import { WORLD } from './config.js';
import { clamp, wrapAngle, dist2D } from './math.js';
import { sampleTerrainHeight, sampleRoadMask, sampleCausewayMask, HIGH_ROADS, SUNKEN_CAUSEWAYS, getRegionAt } from './terrain.js';
import { formatCompassWind } from './tide_weather.js';

// Pre-bake a crisp topographical base canvas from the actual terrain heightfield
export function bakeTopographyCanvas(size) {
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const ctx = off.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let py = 0; py < size; py++) {
    const wz = -WORLD.half + (py / (size - 1)) * WORLD.size;
    for (let px = 0; px < size; px++) {
      const wx = -WORLD.half + (px / (size - 1)) * WORLD.size;
      const h = sampleTerrainHeight(wx, wz);
      const hR = sampleTerrainHeight(wx + 12, wz);
      const hD = sampleTerrainHeight(wx, wz + 12);
      const shade = clamp(1.0 + (h - hR) * 0.035 + (h - hD) * 0.025, 0.72, 1.24);

      let r = 198, g = 188, b = 158;
      if (h < 1.2) {
        r = 166; g = 160; b = 136;
      } else {
        if (h > 38) {
          r = 216; g = 212; b = 200; // Crown Peak
        } else if (h > 10) {
          r = 124; g = 154; b = 112; // Sage Highlands
        } else {
          r = 215; g = 206; b = 178; // Chalk Cliffs & Beaches
        }
        // Smooth organic Ochre Mesa blend matching 3D terrain shader
        const mesaD = Math.hypot((wx - 560) / 340, (wz - 15) / 340);
        const mesaT = clamp(1 - (mesaD - 0.45) / 0.6, 0, 1);
        const mBlend = mesaT * mesaT * (3 - 2 * mesaT) * clamp((h - 6) / 10, 0, 1);
        r = r + (202 - r) * mBlend;
        g = g + (126 - g) * mBlend;
        b = b + (84 - b) * mBlend;
      }

      // Topographic contour bands every 6 meters
      const mod = ((h % 6) + 6) % 6;
      const contour = h > 1.0 && (mod < 0.42 || mod > 5.58);
      const factor = (contour ? 0.80 : 1.0) * shade;

      const idx = (py * size + px) * 4;
      data[idx] = clamp(r * factor, 0, 255);
      data[idx + 1] = clamp(g * factor, 0, 255);
      data[idx + 2] = clamp(b * factor, 0, 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return off;
}

// Bake raw elevation array at map resolution so live tide water matches 3D water pixel-for-pixel
export function bakeElevationMap(size) {
  const arr = new Float32Array(size * size);
  for (let py = 0; py < size; py++) {
    const wz = -WORLD.half + (py / (size - 1)) * WORLD.size;
    for (let px = 0; px < size; px++) {
      const wx = -WORLD.half + (px / (size - 1)) * WORLD.size;
      arr[py * size + px] = sampleTerrainHeight(wx, wz);
    }
  }
  return arr;
}

export function createHud() {
  const miniSize = 216;
  const topoBase = bakeTopographyCanvas(miniSize);
  const elevMap = bakeElevationMap(miniSize);

  const el = {
    region: document.getElementById('hud-region'),
    landmarks: document.getElementById('hud-landmarks'),
    relics: document.getElementById('hud-relics'),
    marks: document.getElementById('hud-marks'),
    compassCanvas: document.getElementById('compass-canvas'),
    compassTarget: document.getElementById('compass-target'),
    tidePhase: document.getElementById('tide-phase'),
    tideLevel: document.getElementById('tide-level'),
    tideBarFill: document.getElementById('tide-bar-fill'),
    tideStatus: document.getElementById('tide-status'),
    tideTimer: document.getElementById('tide-timer'),
    windLabel: document.getElementById('wind-label'),
    taskCounter: document.getElementById('task-counter'),
    taskTitle: document.getElementById('task-title'),
    taskDesc: document.getElementById('task-desc'),
    taskSteps: document.getElementById('task-steps'),
    routeSummary: document.getElementById('route-summary'),
    banner: document.getElementById('banner'),
    bannerKicker: document.getElementById('banner-kicker'),
    bannerTitle: document.getElementById('banner-title'),
    bannerSub: document.getElementById('banner-sub'),
    interactPrompt: document.getElementById('interact-prompt'),
    interactKey: document.getElementById('interact-key'),
    interactText: document.getElementById('interact-text'),
    modeBadge: document.getElementById('mode-badge'),
    speedValue: document.getElementById('speed-value'),
    meterLabel: document.getElementById('meter-label'),
    meterPct: document.getElementById('meter-pct'),
    meterFill: document.getElementById('meter-fill'),
    minimapCanvas: document.getElementById('minimap-canvas'),
    minimapCoords: document.getElementById('minimap-coords'),
  };

  const compassCtx = el.compassCanvas.getContext('2d');
  const miniCtx = el.minimapCanvas.getContext('2d');
  const waterOverlayCanvas = document.createElement('canvas');
  waterOverlayCanvas.width = miniSize;
  waterOverlayCanvas.height = miniSize;
  const waterOverlayCtx = waterOverlayCanvas.getContext('2d');
  let lastWaterKey = -999;

  let bannerTimer = 0;
  let lastTaskRenderKey = '';

  function showBanner(kicker, title, sub, duration = 4.2) {
    el.bannerKicker.textContent = kicker;
    el.bannerTitle.textContent = title;
    el.bannerSub.textContent = sub;
    el.banner.classList.remove('hidden');
    bannerTimer = duration;
  }

  function updateWaterLayer(waterY) {
    const key = Math.round(waterY * 12);
    if (key === lastWaterKey) return;
    lastWaterKey = key;
    const img = waterOverlayCtx.createImageData(miniSize, miniSize);
    const d = img.data;
    for (let i = 0; i < elevMap.length; i++) {
      const depth = waterY - elevMap[i];
      const idx = i * 4;
      if (depth > 0) {
        if (depth < 0.65) {
          // Crisp shoreline foam ring on minimap
          d[idx] = 228; d[idx + 1] = 244; d[idx + 2] = 242; d[idx + 3] = 210;
        } else {
          const t = clamp(depth / 5.0, 0, 1);
          d[idx] = Math.round(50 - t * 28);
          d[idx + 1] = Math.round(162 - t * 68);
          d[idx + 2] = Math.round(164 - t * 44);
          d[idx + 3] = 220;
        }
      } else {
        d[idx + 3] = 0;
      }
    }
    waterOverlayCtx.putImageData(img, 0, 0);
  }

  function renderCompass(state) {
    const { camera, landmarks, activeTarget, player } = state;
    const w = el.compassCanvas.width;
    const h = el.compassCanvas.height;
    compassCtx.clearRect(0, 0, w, h);

    const cx = w * 0.5;
    const fovSpan = Math.PI * 0.95;
    const pxPerRad = w / fovSpan;

    // Cardinal & intercardinal markers matching world map (-Z = North, +Z = South, +X = East, -X = West)
    const cards = [
      { label: 'N', ang: Math.PI }, { label: 'NE', ang: Math.PI * 0.75 },
      { label: 'E', ang: Math.PI * 0.5 }, { label: 'SE', ang: Math.PI * 0.25 },
      { label: 'S', ang: 0 }, { label: 'SW', ang: -Math.PI * 0.25 },
      { label: 'W', ang: -Math.PI * 0.5 }, { label: 'NW', ang: -Math.PI * 0.75 },
    ];

    compassCtx.strokeStyle = 'rgba(242, 236, 225, 0.28)';
    compassCtx.lineWidth = 1;
    for (let deg = 0; deg < 360; deg += 15) {
      const rad = (deg * Math.PI) / 180;
      const diff = wrapAngle(rad - camera.yaw);
      if (Math.abs(diff) > fovSpan * 0.52) continue;
      const x = cx + diff * pxPerRad;
      compassCtx.beginPath();
      compassCtx.moveTo(x, 28);
      compassCtx.lineTo(x, deg % 45 === 0 ? 39 : 34);
      compassCtx.stroke();
    }

    compassCtx.font = '600 11px system-ui, sans-serif';
    compassCtx.textAlign = 'center';
    for (const c of cards) {
      const diff = wrapAngle(c.ang - camera.yaw);
      if (Math.abs(diff) > fovSpan * 0.5) continue;
      const x = cx + diff * pxPerRad;
      compassCtx.fillStyle = c.label === 'N' ? '#e5b54f' : 'rgba(242, 236, 225, 0.85)';
      compassCtx.fillText(c.label, x, 19);
    }

    // Landmark diamond icons on compass
    for (const lm of landmarks) {
      const ang = Math.atan2(lm.x - player.x, lm.z - player.z);
      const diff = wrapAngle(ang - camera.yaw);
      if (Math.abs(diff) > fovSpan * 0.48) continue;
      const x = cx + diff * pxPerRad;
      compassCtx.fillStyle = lm.discovered ? '#4ac2b8' : 'rgba(242, 236, 225, 0.55)';
      compassCtx.beginPath();
      compassCtx.moveTo(x, 24);
      compassCtx.lineTo(x + 4, 29);
      compassCtx.lineTo(x, 34);
      compassCtx.lineTo(x - 4, 29);
      compassCtx.closePath();
      compassCtx.fill();
    }

    // Active contract/waypoint target diamond
    if (activeTarget) {
      const ang = Math.atan2(activeTarget.x - player.x, activeTarget.z - player.z);
      const diff = clamp(wrapAngle(ang - camera.yaw), -fovSpan * 0.46, fovSpan * 0.46);
      const x = cx + diff * pxPerRad;
      compassCtx.fillStyle = '#e04f33';
      compassCtx.strokeStyle = '#f2ece1';
      compassCtx.lineWidth = 1.5;
      compassCtx.beginPath();
      compassCtx.moveTo(x, 12);
      compassCtx.lineTo(x + 6, 21);
      compassCtx.lineTo(x, 30);
      compassCtx.lineTo(x - 6, 21);
      compassCtx.closePath();
      compassCtx.fill();
      compassCtx.stroke();

      const d = Math.round(dist2D(player.x, player.z, activeTarget.x, activeTarget.z));
      el.compassTarget.textContent = `${activeTarget.label} — ${d} m`;
    }

    // Center bearing needle
    compassCtx.fillStyle = '#e5b54f';
    compassCtx.beginPath();
    compassCtx.moveTo(cx, 3);
    compassCtx.lineTo(cx + 4, 9);
    compassCtx.lineTo(cx - 4, 9);
    compassCtx.closePath();
    compassCtx.fill();
  }

  function worldToMini(wx, wz) {
    return [
      ((wx + WORLD.half) / WORLD.size) * miniSize,
      ((wz + WORLD.half) / WORLD.size) * miniSize,
    ];
  }

  function renderMinimap(state) {
    const { tide, landmarks, rover, skiffs, player, route, activeTarget, cairns } = state;
    updateWaterLayer(tide.waterY);

    miniCtx.clearRect(0, 0, miniSize, miniSize);
    miniCtx.drawImage(topoBase, 0, 0);
    miniCtx.drawImage(waterOverlayCanvas, 0, 0);

    // Draw High Ridge Roads (always dry warm ochre)
    miniCtx.strokeStyle = 'rgba(232, 200, 146, 0.85)';
    miniCtx.lineWidth = 2.0;
    for (const poly of HIGH_ROADS) {
      miniCtx.beginPath();
      poly.forEach(([x, z], idx) => {
        const [mx, my] = worldToMini(x, z);
        if (idx === 0) miniCtx.moveTo(mx, my);
        else miniCtx.lineTo(mx, my);
      });
      miniCtx.stroke();
    }

    // Draw Sunken Causeways (dashed bright cream when dry, teal when submerged)
    const dry = tide.waterY < WORLD.causewayHeight + 0.25;
    miniCtx.save();
    miniCtx.setLineDash([4, 3]);
    miniCtx.strokeStyle = dry ? '#f6efe0' : 'rgba(145, 224, 226, 0.55)';
    miniCtx.lineWidth = 2.1;
    for (const poly of SUNKEN_CAUSEWAYS) {
      miniCtx.beginPath();
      poly.forEach(([x, z], idx) => {
        const [mx, my] = worldToMini(x, z);
        if (idx === 0) miniCtx.moveTo(mx, my);
        else miniCtx.lineTo(mx, my);
      });
      miniCtx.stroke();
    }
    miniCtx.restore();

    // Active plotted Route line
    if (route && route.points && route.points.length >= 2) {
      miniCtx.strokeStyle = '#e04f33';
      miniCtx.lineWidth = 2.8;
      miniCtx.beginPath();
      route.points.forEach(([x, z], idx) => {
        const [mx, my] = worldToMini(x, z);
        if (idx === 0) miniCtx.moveTo(mx, my);
        else miniCtx.lineTo(mx, my);
      });
      miniCtx.stroke();
    }

    // Landmarks
    for (const lm of landmarks) {
      const [mx, my] = worldToMini(lm.x, lm.z);
      miniCtx.fillStyle = lm.discovered ? '#e5b54f' : '#f2ece1';
      miniCtx.strokeStyle = '#141d24';
      miniCtx.lineWidth = 1.2;
      miniCtx.beginPath();
      miniCtx.arc(mx, my, lm.discovered ? 3.2 : 2.4, 0, Math.PI * 2);
      miniCtx.fill();
      miniCtx.stroke();
    }

    // Survey Cairns
    miniCtx.fillStyle = '#4ac2b8';
    for (const c of cairns) {
      const [mx, my] = worldToMini(c.x, c.z);
      miniCtx.fillRect(mx - 2, my - 2, 4, 4);
    }

    // Parked vehicles (Rover square, Skiffs triangles)
    const [rx, ry] = worldToMini(rover.x, rover.z);
    miniCtx.fillStyle = '#f2a43b';
    miniCtx.strokeStyle = '#141d24';
    miniCtx.lineWidth = 1;
    miniCtx.fillRect(rx - 3.5, ry - 3.5, 7, 7);
    miniCtx.strokeRect(rx - 3.5, ry - 3.5, 7, 7);

    for (const sk of skiffs) {
      const [sx, sy] = worldToMini(sk.x, sk.z);
      miniCtx.fillStyle = '#5ee8dc';
      miniCtx.beginPath();
      miniCtx.moveTo(sx, sy - 4.5);
      miniCtx.lineTo(sx + 3.8, sy + 3.5);
      miniCtx.lineTo(sx - 3.8, sy + 3.5);
      miniCtx.closePath();
      miniCtx.fill();
      miniCtx.stroke();
    }

    // Active Target ring
    if (activeTarget) {
      const [tx, ty] = worldToMini(activeTarget.x, activeTarget.z);
      miniCtx.strokeStyle = '#e04f33';
      miniCtx.lineWidth = 2;
      miniCtx.beginPath();
      miniCtx.arc(tx, ty, 6.5, 0, Math.PI * 2);
      miniCtx.stroke();
    }

    // Player heading cone + dot (matches camera yaw: sin(yaw) on X, cos(yaw) on Z)
    const [px, py] = worldToMini(player.x, player.z);
    const ang = state.camera.yaw;
    const screenAng = Math.atan2(Math.cos(ang), Math.sin(ang));
    miniCtx.fillStyle = 'rgba(242, 236, 225, 0.28)';
    miniCtx.beginPath();
    miniCtx.moveTo(px, py);
    miniCtx.arc(px, py, 24, screenAng - 0.45, screenAng + 0.45);
    miniCtx.closePath();
    miniCtx.fill();

    miniCtx.fillStyle = '#ffffff';
    miniCtx.strokeStyle = '#141d24';
    miniCtx.lineWidth = 1.8;
    miniCtx.beginPath();
    miniCtx.arc(px, py, 4.4, 0, Math.PI * 2);
    miniCtx.fill();
    miniCtx.stroke();
  }

  function updateHud(state, dt) {
    const { player, rover, tide, landmarks, relics, contracts, activeContractIndex, route, interactPrompt, marks } = state;

    if (bannerTimer > 0) {
      bannerTimer -= dt;
      if (bannerTimer <= 0) el.banner.classList.add('hidden');
    }

    const region = getRegionAt(player.x, player.z);
    el.region.textContent = region.name;

    const discCount = landmarks.filter((l) => l.discovered).length;
    const relCount = relics.filter((r) => r.collected).length;
    el.landmarks.textContent = `${discCount} / ${landmarks.length}`;
    el.relics.textContent = `${relCount} / ${relics.length}`;
    el.marks.textContent = `${marks}`;

    // Tide & wind telemetry
    el.tidePhase.textContent = tide.phaseName;
    el.tidePhase.dataset.phase = tide.phaseName.toLowerCase().replace(/\s+/g, '-');
    el.tideLevel.textContent = `${tide.waterY >= 0 ? '+' : ''}${tide.waterY.toFixed(1)} m`;
    const tidePct = clamp((tide.waterY - WORLD.minTide) / (WORLD.maxTide - WORLD.minTide), 0, 1) * 100;
    el.tideBarFill.style.width = `${tidePct.toFixed(1)}%`;
    el.tideStatus.textContent = tide.causewayStatus;
    const mins = Math.floor(tide.timeToShift / 60);
    const secs = String(tide.timeToShift % 60).padStart(2, '0');
    el.tideTimer.textContent = `Shift in ${mins}:${secs}`;
    el.windLabel.textContent = `Wind ${formatCompassWind(tide.windAngle)} · ${Math.round(tide.windSpeed)} kt`;

    // Active contract & steps
    const contract = contracts[activeContractIndex];
    const doneContracts = contracts.filter((c) => c.completed).length;
    const taskKey = `${activeContractIndex}:${contract.stepIndex}:${contract.completed}:${doneContracts}`;
    if (taskKey !== lastTaskRenderKey) {
      lastTaskRenderKey = taskKey;
      el.taskCounter.textContent = `${activeContractIndex + 1} / ${contracts.length}`;
      el.taskTitle.textContent = contract.title;
      el.taskDesc.textContent = contract.desc;
      el.taskSteps.innerHTML = contract.steps
        .map((st, idx) => {
          const cls = st.done ? 'done' : idx === contract.stepIndex ? 'current' : '';
          return `<li class="${cls}"><span>${st.label}</span><em>${st.modeHint}</em></li>`;
        })
        .join('');
    }
    if (route) {
      el.routeSummary.textContent = `Route: ${route.routeKind} (${Math.round(route.distance)}m)`;
    }

    // Traversal mode, speed, stamina/boost meter
    const kmh = Math.round(player.speed * 3.6);
    el.speedValue.textContent = `${kmh}`;
    if (player.mode === 'foot') {
      el.modeBadge.textContent = player.inWater ? 'WADING' : 'ON FOOT';
      el.modeBadge.dataset.mode = 'foot';
      el.meterLabel.textContent = 'Stamina';
      el.meterPct.textContent = `${Math.round(player.stamina)}%`;
      el.meterFill.style.width = `${player.stamina.toFixed(0)}%`;
    } else if (player.mode === 'rover') {
      el.modeBadge.textContent = rover.flooded ? 'ROVER FLOODED' : 'SALTSTRIDER ROVER';
      el.modeBadge.dataset.mode = 'rover';
      el.meterLabel.textContent = 'Turbine Boost';
      el.meterPct.textContent = `${Math.round(rover.boost)}%`;
      el.meterFill.style.width = `${rover.boost.toFixed(0)}%`;
    } else {
      const sk = player.activeSkiff;
      const eff = sk ? Math.round(sk.windEfficiency * 100) : 70;
      el.modeBadge.textContent = sk?.beached ? 'SKIFF BEACHED' : 'TIDECUTTER SKIFF';
      el.modeBadge.dataset.mode = 'skiff';
      el.meterLabel.textContent = `Sail Trim (${eff}% Wind)`;
      const b = sk ? sk.boost : 100;
      el.meterPct.textContent = `${Math.round(b)}%`;
      el.meterFill.style.width = `${b.toFixed(0)}%`;
    }

    // Contextual interaction prompt
    if (interactPrompt) {
      el.interactPrompt.classList.remove('hidden');
      el.interactKey.textContent = interactPrompt.key;
      el.interactText.textContent = interactPrompt.text;
    } else {
      el.interactPrompt.classList.add('hidden');
    }

    // Coordinates
    const ew = player.x >= 0 ? `E ${Math.round(player.x)}` : `W ${Math.round(-player.x)}`;
    const ns = player.z >= 0 ? `S ${Math.round(player.z)}` : `N ${Math.round(-player.z)}`;
    el.minimapCoords.textContent = `${ew} · ${ns}`;

    renderCompass(state);
    renderMinimap(state);
  }

  return { updateHud, showBanner };
}
