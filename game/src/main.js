// TIDEMARK main entry: initializes world systems, manages progression, and runs the real-time loop.

import { WORLD } from './config.js';
import { dist2D } from './math.js';
import { initTerrain, sampleTerrainHeight } from './terrain.js';
import { createLandmarks } from './landmarks.js';
import { createContracts, createRelics, createUpgradeState, UPGRADE_DEFS, computeTideRoute } from './world_data.js';
import { createTideState, updateTideAndWeather, triggerTideShift } from './tide_weather.js';
import { createRenderer } from './renderer.js';
import { createPlayer, updateCharacter } from './character.js';
import { createRover, createSkiffs, findNearestBoardableVehicle, updateRover, updateSkiffs } from './vehicles.js';
import { createCamera, updateCamera } from './camera.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';
import { createWorldMap } from './world_map.js';
import { createAudio } from './audio.js';
import { getShotName, applyShotPreset } from './shots.js';

initTerrain();

const canvas = document.getElementById('world');
const landmarks = createLandmarks();
const renderer = createRenderer(canvas, landmarks);
const input = createInput(canvas);
const audio = createAudio();
const hud = createHud();

const state = {
  started: false,
  marks: 25,
  landmarks,
  contracts: createContracts(),
  activeContractIndex: 0,
  relics: createRelics(),
  upgrades: createUpgradeState(),
  cairns: [],
  tide: createTideState(),
  player: createPlayer(),
  rover: createRover(),
  skiffs: createSkiffs(),
  camera: createCamera(),
  input,
  audio,
  hud,
  worldMap: null,
  particles: [],
  customWaypoint: null,
  activeTarget: null,
  route: null,
  routeRecalcTimer: 0,
  interactPrompt: null,
  spawnParticle(x, y, z, vx, vy, vz, size, life) {
    if (state.particles.length > 140) state.particles.shift();
    state.particles.push({ x, y, z, vx, vy, vz, size, life, maxLife: life, yaw: Math.random() * 6.28 });
  },
};

function updateActiveTargetAndRoute(force = false) {
  const contract = state.contracts[state.activeContractIndex];
  if (state.customWaypoint) {
    state.activeTarget = state.customWaypoint;
  } else if (contract && !contract.completed) {
    const step = contract.steps[contract.stepIndex];
    state.activeTarget = { x: step.x, z: step.z, label: step.label };
  } else {
    const nextUndisc = state.landmarks.find((l) => !l.discovered);
    state.activeTarget = nextUndisc
      ? { x: nextUndisc.x, z: nextUndisc.z, label: nextUndisc.name }
      : { x: 540, z: -560, label: 'Crown Orrery Dome' };
  }

  if (force || state.routeRecalcTimer <= 0) {
    state.routeRecalcTimer = 0.65;
    state.route = computeTideRoute(
      state.player.x,
      state.player.z,
      state.activeTarget.x,
      state.activeTarget.z,
      state.tide.waterY,
      state.player.mode
    );
  }
}

state.worldMap = createWorldMap({
  onSetCustomWaypoint(wx, wz, label = 'Custom Waypoint') {
    state.customWaypoint = { x: wx, z: wz, label };
    updateActiveTargetAndRoute(true);
    state.hud.showBanner('Route Plotted', label, 'Follow the glowing survey markers across the reach', 2.4);
    state.worldMap.render(state);
  },
  onSelectContract(idx) {
    state.activeContractIndex = idx;
    state.customWaypoint = null;
    updateActiveTargetAndRoute(true);
    state.worldMap.render(state);
  },
  onBuyUpgrade(id) {
    const def = UPGRADE_DEFS.find((u) => u.id === id);
    if (!def) return;
    const lv = state.upgrades[id] || 0;
    const cost = def.cost * (lv + 1);
    if (lv >= def.maxLevel || state.marks < cost) return;
    state.marks -= cost;
    state.upgrades[id] = lv + 1;
    audio.playDiscovery();
    hud.showBanner('Field Upgrade Fitted', `${def.name} Lv ${lv + 1}`, def.desc, 3.0);
  },
});

const titleOverlay = document.getElementById('title-overlay');
const startBtn = document.getElementById('start-btn');

function beginPlay() {
  if (state.started) return;
  state.started = true;
  titleOverlay.classList.add('hidden');
  audio.unlock();
  audio.playDiscovery();
  hud.showBanner('Expedition Underway', 'Meridian Reach', 'Board the Saltstrider [F] or follow the Causeway route', 3.6);
}

startBtn.addEventListener('click', beginPlay);

function handleHotkeysAndInteractions() {
  if (!state.started) {
    if (input.consumePress('Enter') || input.consumePress('Space')) beginPlay();
    return;
  }

  if (input.consumePress('KeyM')) {
    state.worldMap.setOpen(!state.worldMap.isOpen, state);
    input.clearAll();
    return;
  }

  if (state.worldMap.isOpen) {
    if (input.consumePress('Escape')) state.worldMap.setOpen(false);
    return;
  }

  if (input.consumePress('KeyV')) {
    const muted = audio.toggleMute();
    hud.showBanner('Audio', muted ? 'Sound Muted' : 'Sound Active', 'Procedural coastal soundscape', 1.8);
  }

  if (input.consumePress('KeyT')) {
    triggerTideShift(state.tide);
    audio.playCairn();
    hud.showBanner('Tide Dial Turned', 'Advancing Tidal Phase', 'Watch the shoreline and causeways transform', 2.6);
  }

  if (input.consumePress('Tab')) {
    state.customWaypoint = null;
    state.activeContractIndex = (state.activeContractIndex + 1) % state.contracts.length;
    updateActiveTargetAndRoute(true);
    const c = state.contracts[state.activeContractIndex];
    hud.showBanner('Contract Tracked', c.title, c.steps[c.stepIndex]?.label || 'Completed', 2.4);
  }

  if (input.consumePress('KeyC') && state.player.mode === 'foot') {
    const c = {
      x: state.player.x + Math.sin(state.player.yaw) * 2.2,
      z: state.player.z + Math.cos(state.player.yaw) * 2.2,
      yaw: state.player.yaw,
    };
    c.y = sampleTerrainHeight(c.x, c.z);
    state.cairns.push(c);
    if (state.cairns.length > 20) state.cairns.shift();
    audio.playCairn();
    hud.showBanner('Survey Cairn Placed', 'Field Marker Logged', 'Marked on your topographical chart', 2.0);
  }

  // Contextual vehicle boarding / dismounting (F)
  state.interactPrompt = null;
  if (state.player.mode === 'foot') {
    const nearVeh = findNearestBoardableVehicle(state.player, state.rover, state.skiffs);
    if (nearVeh) {
      state.interactPrompt = {
        key: 'F',
        text: `Board ${nearVeh.entity.name}`,
      };
      if (input.consumePress('KeyF')) {
        state.player.mode = nearVeh.kind;
        state.player.activeSkiff = nearVeh.kind === 'skiff' ? nearVeh.entity : null;
        audio.playBoard(nearVeh.kind);
        updateActiveTargetAndRoute(true);
      }
    }
  } else {
    state.interactPrompt = {
      key: 'F',
      text: state.player.mode === 'rover' ? 'Exit Saltstrider Rover' : 'Disembark Tidecutter Skiff',
    };
    if (input.consumePress('KeyF')) {
      const exitDist = state.player.mode === 'rover' ? 3.2 : 3.6;
      const sideX = -Math.cos(state.player.yaw) * exitDist;
      const sideZ = Math.sin(state.player.yaw) * exitDist;
      state.player.mode = 'foot';
      state.player.activeSkiff = null;
      state.player.x += sideX;
      state.player.z += sideZ;
      state.player.y = Math.max(sampleTerrainHeight(state.player.x, state.player.z), state.tide.waterY - 0.5);
      state.player.vx = 0;
      state.player.vz = 0;
      audio.playBoard('foot');
      updateActiveTargetAndRoute(true);
    }
  }
}

function updateProgression() {
  const { player, landmarks: lms, relics, contracts, tide } = state;

  // 1. Landmark discovery
  for (const lm of lms) {
    if (lm.discovered) continue;
    if (dist2D(player.x, player.z, lm.x, lm.z) < lm.discoverRadius) {
      lm.discovered = true;
      lm.beaconLit = true;
      state.marks += lm.marks;
      audio.playDiscovery();
      hud.showBanner('Landmark Charted', lm.name, `+${lm.marks} Survey Marks · ${lm.region}`, 4.2);
    }
  }

  // 2. Collectible Tide Relics
  for (const r of relics) {
    if (r.collected) continue;
    if (dist2D(player.x, player.z, r.x, r.z) < 9.5) {
      r.collected = true;
      state.marks += 20;
      audio.playRelic();
      hud.showBanner('Tide Relic Recovered', r.name, '+20 Survey Marks', 3.0);
    }
  }

  // 3. Active Contract step completion
  const contract = contracts[state.activeContractIndex];
  if (contract && !contract.completed) {
    const step = contract.steps[contract.stepIndex];
    if (step && dist2D(player.x, player.z, step.x, step.z) < step.radius) {
      step.done = true;
      contract.stepIndex += 1;
      audio.playDiscovery();
      if (contract.stepIndex >= contract.steps.length) {
        contract.completed = true;
        state.marks += contract.reward;
        hud.showBanner('Contract Complete', contract.title, `+${contract.reward} Survey Marks · Next contract ready`, 4.6);
        const nextOpen = contracts.findIndex((c) => !c.completed);
        if (nextOpen !== -1) state.activeContractIndex = nextOpen;
      } else {
        const nextStep = contract.steps[contract.stepIndex];
        hud.showBanner('Waypoint Reached', step.label, `Next: ${nextStep.label}`, 3.2);
      }
      updateActiveTargetAndRoute(true);
    }
  }

  // Clear custom waypoint on arrival
  if (state.customWaypoint && dist2D(player.x, player.z, state.customWaypoint.x, state.customWaypoint.z) < 24) {
    state.customWaypoint = null;
    updateActiveTargetAndRoute(true);
  }
}

function updateParticles(dt) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vy *= Math.max(0, 1 - 1.5 * dt);
  }
}

// Check for deterministic screenshot mode (?shot=...)
const shotName = getShotName();
updateActiveTargetAndRoute(true);

if (shotName) {
  applyShotPreset(state, shotName);
  renderer.renderFrame(state);
  if (state.worldMap.isOpen) state.worldMap.render(state);
  window.__TIDEMARK_READY__ = true;
} else {
  // Position live title camera overlooking the sunlit basin right behind the Surveyor & Rover
  state.camera.yaw = 2.38;
  state.camera.pitch = 0.22;
  state.camera.distance = 15;
  state.camera.smoothY = state.player.y + 2.5;
  updateCamera(state, 1);
  hud.updateHud(state, 0.016);

  let lastTime = performance.now();
  function frame(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    handleHotkeysAndInteractions();
    if (!state.worldMap.isOpen) {
      updateTideAndWeather(state.tide, dt);
      if (state.started) {
        updateCharacter(state, dt);
        updateRover(state, dt);
        updateSkiffs(state, dt);
        updateProgression();
      } else {
        // Gentle living world vista behind title card
        state.camera.yaw = 2.38 + Math.sin(state.tide.elapsed * 0.16) * 0.08;
      }
      updateParticles(dt);
      state.routeRecalcTimer -= dt;
      updateActiveTargetAndRoute(false);
      updateCamera(state, dt);
      audio.updateAmbience(state.player, state.tide);
    } else {
      updateTideAndWeather(state.tide, dt * 0.25);
      state.worldMap.render(state);
    }

    renderer.renderFrame(state);
    hud.updateHud(state, dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
