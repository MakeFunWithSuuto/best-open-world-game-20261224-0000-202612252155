// Fullscreen Cartographic World Map (M key) with tide preview, custom route plotting, contracts & upgrades.

import { WORLD, REGIONS } from './config.js';
import { clamp } from './math.js';
import { HIGH_ROADS, SUNKEN_CAUSEWAYS } from './terrain.js';
import { UPGRADE_DEFS } from './world_data.js';
import { bakeTopographyCanvas, bakeElevationMap } from './hud.js';

export function createWorldMap(callbacks) {
  const modal = document.getElementById('map-modal');
  const canvas = document.getElementById('worldmap-canvas');
  const ctx = canvas.getContext('2d');
  const closeBtn = document.getElementById('map-close-btn');
  const contractsEl = document.getElementById('ledger-contracts');
  const landmarksEl = document.getElementById('ledger-landmarks');
  const lmCountEl = document.getElementById('ledger-lm-count');
  const upgradesEl = document.getElementById('ledger-upgrades');
  const marksEl = document.getElementById('ledger-marks');
  const previewBtns = [...document.querySelectorAll('[data-tide-preview]')];

  const mapW = canvas.width;
  const mapH = canvas.height;
  const mapSize = 540;
  const offX = Math.floor((mapW - mapSize) * 0.5);
  const offY = Math.floor((mapH - mapSize) * 0.5);

  const topoBase = bakeTopographyCanvas(mapSize);
  const elevMap = bakeElevationMap(mapSize);
  const waterCanvas = document.createElement('canvas');
  waterCanvas.width = mapSize;
  waterCanvas.height = mapSize;
  const waterCtx = waterCanvas.getContext('2d');
  let lastWaterKey = -999;

  let isOpen = false;
  let tidePreviewMode = 'live'; // 'live' | 'low' | 'high'

  closeBtn.addEventListener('click', () => setOpen(false));
  previewBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      tidePreviewMode = btn.dataset.tidePreview;
      previewBtns.forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * mapW;
    const sy = ((e.clientY - rect.top) / rect.height) * mapH;
    const nx = (sx - offX) / mapSize;
    const ny = (sy - offY) / mapSize;
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return;
    const wx = -WORLD.half + nx * WORLD.size;
    const wz = -WORLD.half + ny * WORLD.size;
    callbacks.onSetCustomWaypoint(wx, wz);
  });

  function setOpen(next, state = null) {
    isOpen = next;
    modal.classList.toggle('hidden', !isOpen);
    if (isOpen && state) {
      rebuildLedger(state);
      render(state);
    }
  }

  function worldToMap(wx, wz) {
    return [
      offX + ((wx + WORLD.half) / WORLD.size) * mapSize,
      offY + ((wz + WORLD.half) / WORLD.size) * mapSize,
    ];
  }

  function updateWaterOverlay(waterY) {
    const key = Math.round(waterY * 10);
    if (key === lastWaterKey) return;
    lastWaterKey = key;
    const img = waterCtx.createImageData(mapSize, mapSize);
    const d = img.data;
    for (let i = 0; i < elevMap.length; i++) {
      const depth = waterY - elevMap[i];
      const idx = i * 4;
      if (depth > 0) {
        if (depth < 0.55) {
          d[idx] = 236; d[idx + 1] = 248; d[idx + 2] = 245; d[idx + 3] = 225;
        } else {
          const t = clamp(depth / 5.5, 0, 1);
          d[idx] = Math.round(46 - t * 24);
          d[idx + 1] = Math.round(156 - t * 66);
          d[idx + 2] = Math.round(162 - t * 44);
          d[idx + 3] = 228;
        }
      } else {
        d[idx + 3] = 0;
      }
    }
    waterCtx.putImageData(img, 0, 0);
  }

  function rebuildLedger(state) {
    const { contracts, activeContractIndex, landmarks, upgrades, marks } = state;

    contractsEl.innerHTML = contracts
      .map((c, i) => {
        const active = i === activeContractIndex ? 'active' : '';
        const done = c.completed ? 'completed' : '';
        const stepTxt = c.completed ? 'Completed' : c.steps[c.stepIndex].label;
        return `<button type="button" class="ledger-card ${active} ${done}" data-contract-idx="${i}">
          <div class="lc-row"><strong>${c.title}</strong><span>+${c.reward} Marks</span></div>
          <div class="lc-sub">${stepTxt}</div>
        </button>`;
      })
      .join('');

    contractsEl.querySelectorAll('[data-contract-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onSelectContract(Number(btn.dataset.contractIdx));
        rebuildLedger(state);
      });
    });

    const disc = landmarks.filter((l) => l.discovered).length;
    lmCountEl.textContent = `${disc}/${landmarks.length}`;
    landmarksEl.innerHTML = landmarks
      .map((l) => {
        const cls = l.discovered ? 'lm-chip found' : 'lm-chip';
        return `<button type="button" class="${cls}" data-lm-x="${l.x}" data-lm-z="${l.z}" title="${l.lore}">
          <span>${l.discovered ? '◆' : '◇'} ${l.name}</span>
          <em>${Math.round(l.y)}m</em>
        </button>`;
      })
      .join('');

    landmarksEl.querySelectorAll('[data-lm-x]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onSetCustomWaypoint(Number(btn.dataset.lmX), Number(btn.dataset.lmZ), btn.textContent.trim());
      });
    });

    marksEl.textContent = `${marks}`;
    upgradesEl.innerHTML = UPGRADE_DEFS.map((u) => {
      const lv = upgrades[u.id] || 0;
      const cost = u.cost * (lv + 1);
      const maxed = lv >= u.maxLevel;
      const canBuy = !maxed && marks >= cost;
      return `<button type="button" class="upg-row ${canBuy ? 'ready' : ''}" data-upg-id="${u.id}" ${canBuy ? '' : 'disabled'}>
        <div><strong>${u.name}</strong> <span class="upg-lv">Lv ${lv}/${u.maxLevel}</span><div class="upg-desc">${u.desc}</div></div>
        <span class="upg-cost">${maxed ? 'MAX' : `${cost} M`}</span>
      </button>`;
    }).join('');

    upgradesEl.querySelectorAll('[data-upg-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onBuyUpgrade(btn.dataset.upgId);
        rebuildLedger(state);
      });
    });
  }

  function render(state) {
    if (!isOpen) return;
    const { tide, landmarks, rover, skiffs, player, route, activeTarget, relics, cairns } = state;

    const previewY = tidePreviewMode === 'low'
      ? WORLD.minTide
      : tidePreviewMode === 'high'
        ? WORLD.maxTide
        : tide.waterY;

    updateWaterOverlay(previewY);

    // Parchment-slate maritime chart background & coordinate graticule
    ctx.fillStyle = '#0f1c24';
    ctx.fillRect(0, 0, mapW, mapH);

    ctx.drawImage(topoBase, offX, offY);
    ctx.drawImage(waterCanvas, offX, offY);

    // Subtle latitude/longitude chart graticule
    ctx.strokeStyle = 'rgba(242, 236, 225, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 6; i++) {
      const gx = offX + (i / 6) * mapSize;
      const gy = offY + (i / 6) * mapSize;
      ctx.beginPath(); ctx.moveTo(gx, offY); ctx.lineTo(gx, offY + mapSize); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(offX, gy); ctx.lineTo(offX + mapSize, gy); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(229, 181, 79, 0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(offX, offY, mapSize, mapSize);

    // Region typography on chart
    ctx.font = '600 11px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(20, 29, 36, 0.72)';
    for (const reg of REGIONS) {
      const [rx, ry] = worldToMap(reg.x, reg.z);
      ctx.fillText(reg.name.toUpperCase(), rx, ry + 18);
    }

    // High Ridge Highway
    ctx.strokeStyle = '#f1d49c';
    ctx.lineWidth = 3.2;
    for (const poly of HIGH_ROADS) {
      ctx.beginPath();
      poly.forEach(([x, z], idx) => {
        const [mx, my] = worldToMap(x, z);
        if (idx === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      });
      ctx.stroke();
    }

    // Sunken Causeways
    const dry = previewY < WORLD.causewayHeight + 0.25;
    ctx.save();
    ctx.setLineDash([7, 5]);
    ctx.strokeStyle = dry ? '#ffffff' : 'rgba(130, 230, 235, 0.65)';
    ctx.lineWidth = 3.0;
    for (const poly of SUNKEN_CAUSEWAYS) {
      ctx.beginPath();
      poly.forEach(([x, z], idx) => {
        const [mx, my] = worldToMap(x, z);
        if (idx === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      });
      ctx.stroke();
    }
    ctx.restore();

    // Active plotted Route
    if (route && route.points && route.points.length >= 2) {
      ctx.strokeStyle = '#e04f33';
      ctx.lineWidth = 4.0;
      ctx.beginPath();
      route.points.forEach(([x, z], idx) => {
        const [mx, my] = worldToMap(x, z);
        if (idx === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      });
      ctx.stroke();
    }

    // Uncollected Tide Relics
    for (const r of relics) {
      if (r.collected) continue;
      const [rx, ry] = worldToMap(r.x, r.z);
      ctx.fillStyle = r.tideTag === 'low' ? '#f5cf6b' : r.tideTag === 'high' ? '#58e2d8' : '#e8e2d2';
      ctx.beginPath();
      ctx.arc(rx, ry, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Placed Survey Cairns
    ctx.fillStyle = '#4ac2b8';
    for (const c of cairns) {
      const [cx, cy] = worldToMap(c.x, c.z);
      ctx.fillRect(cx - 3, cy - 3, 6, 6);
    }

    // All 12 Landmarks with smart non-overlapping cartographic label offsets
    const labelOffsets = {
      'chalk-watch': [10, 14],
      'sunken-belltower': [12, -12],
      'glass-lighthouse': [-115, -10],
      'twin-aqueduct': [10, 14],
      'crown-orrery': [10, 14],
      'salt-crane-harbor': [10, 12],
      'windmill-spine': [-108, -10],
      'basalt-monoliths': [-12, 18],
      'tide-lock-gate': [10, -8],
      'sundial-terrace': [-96, -12],
      'driftwood-drydock': [10, -12],
      'amber-signal': [10, 12],
    };

    ctx.font = '600 10.5px system-ui, sans-serif';
    ctx.textAlign = 'left';
    for (const lm of landmarks) {
      const [lx, ly] = worldToMap(lm.x, lm.z);
      ctx.fillStyle = lm.discovered ? '#e5b54f' : '#f2ece1';
      ctx.strokeStyle = '#141d24';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(lx, ly - 6);
      ctx.lineTo(lx + 6, ly);
      ctx.lineTo(lx, ly + 6);
      ctx.lineTo(lx - 6, ly);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const label = lm.name;
      const tw = ctx.measureText(label).width;
      const [ox, oy] = labelOffsets[lm.id] || [10, 3];
      const labelX = clamp(lx + ox, offX + 6, offX + mapSize - tw - 6);
      const labelY = clamp(ly + oy, offY + 14, offY + mapSize - 6);
      ctx.fillStyle = 'rgba(18, 28, 35, 0.86)';
      ctx.fillRect(labelX - 3, labelY - 10, tw + 6, 14);
      ctx.fillStyle = lm.discovered ? '#f8e3a8' : '#f2ece1';
      ctx.fillText(label, labelX, labelY + 1);
    }

    // Rover & Skiff markers
    const [rvx, rvy] = worldToMap(rover.x, rover.z);
    ctx.fillStyle = '#f2a43b';
    ctx.strokeStyle = '#141d24';
    ctx.lineWidth = 1.6;
    ctx.fillRect(rvx - 5, rvy - 5, 10, 10);
    ctx.strokeRect(rvx - 5, rvy - 5, 10, 10);

    for (const sk of skiffs) {
      const [skx, sky] = worldToMap(sk.x, sk.z);
      ctx.fillStyle = '#5ee8dc';
      ctx.beginPath();
      ctx.moveTo(skx, sky - 6.5);
      ctx.lineTo(skx + 5.5, sky + 5);
      ctx.lineTo(skx - 5.5, sky + 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Active Objective Target Beacon
    if (activeTarget) {
      const [tx, ty] = worldToMap(activeTarget.x, activeTarget.z);
      ctx.strokeStyle = '#e04f33';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(tx, ty, 11, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Player Marker
    const [px, py] = worldToMap(player.x, player.z);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#e04f33';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(px, py, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Live Tide Badge in bottom-left of chart
    ctx.fillStyle = 'rgba(18, 28, 35, 0.88)';
    ctx.fillRect(offX + 10, offY + mapSize - 34, 248, 24);
    ctx.fillStyle = '#4ac2b8';
    ctx.font = '600 11.5px system-ui, sans-serif';
    ctx.fillText(
      `Sea Level: ${previewY >= 0 ? '+' : ''}${previewY.toFixed(1)}m (${dry ? 'Causeways Dry' : 'Basin Flooded'})`,
      offX + 18,
      offY + mapSize - 18
    );
  }

  return {
    get isOpen() { return isOpen; },
    setOpen,
    render,
    rebuildLedger,
  };
}
