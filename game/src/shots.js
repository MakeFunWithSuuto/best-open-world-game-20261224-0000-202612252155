// Deterministic showcase presets (?shot=cover|rover|skiff|map) for capturing real live-engine screenshots.

import { sampleTerrainHeight } from './terrain.js';
import { setTidePhaseExact } from './tide_weather.js';
import { setCameraPreset } from './camera.js';
import { computeTideRoute } from './world_data.js';

export function getShotName() {
  const params = new URLSearchParams(window.location.search);
  return params.get('shot');
}

export function applyShotPreset(state, shotName) {
  const { player, rover, skiffs, tide, camera, landmarks, relics, cairns, worldMap, hud } = state;
  const titleEl = document.getElementById('title-overlay');
  if (titleEl) titleEl.classList.add('hidden');
  state.started = true;

  if (shotName === 'cover') {
    // Shot 1 (COVER): Panoramic Chalk Overlook vista — Surveyor + Saltstrider Rover + sleek Causeway Route
    // overlooking the emerging Sunken Belltower, Glass Lighthouse, Windmill Spine, Aqueduct & Crown Orrery Peak!
    setTidePhaseExact(tide, 0.37); // Ebb tide: gleaming wet mudflats & exposed stone causeway
    tide.elapsed = 14.5;
    // Crisp sunlit morning coastal angle
    tide.sunDir = [0.62, 0.44, -0.65];

    player.mode = 'foot';
    player.x = -362;
    player.z = 414;
    player.y = sampleTerrainHeight(player.x, player.z);
    player.yaw = 2.36;
    player.speed = 0;

    rover.x = -348;
    rover.z = 408;
    rover.y = sampleTerrainHeight(rover.x, rover.z);
    rover.yaw = 2.26;
    rover.pitch = -0.05;
    rover.roll = 0.03;

    // Place a visible Survey Cairn overlooking the ridge descent
    cairns.length = 0;
    cairns.push({ x: -340, y: sampleTerrainHeight(-340, 392), z: 392, yaw: 1.9 });

    landmarks[0].discovered = true;
    landmarks[10].discovered = true;
    landmarks[11].discovered = true;
    state.marks = 85;
    relics[0].collected = true;
    relics[1].collected = true;

    state.activeContractIndex = 0;
    state.activeTarget = {
      x: -20,
      z: 40,
      label: 'Sunken Belltower',
    };
    state.route = computeTideRoute(player.x, player.z, -20, 40, tide.waterY, 'foot');
    state.interactPrompt = { key: 'F', text: 'Board Saltstrider Rover' };

    const camY = player.y + 6.4;
    setCameraPreset(camera, [-374, camY, 426], [-85, 16, 120], 56);
    hud.updateHud(state, 0.016);
  } else if (shotName === 'rover') {
    // Shot 2: High-speed Saltstrider Rover racing across the dry Sunken Causeway toward Sunken Belltower at Dead Low Tide!
    setTidePhaseExact(tide, 0.48); // Dead Low Tide (-2.2m): basin flats exposed, shipwreck & bollards visible
    tide.elapsed = 32.0;
    // Dramatic warm amber golden-hour sunset across the causeway & belltower!
    tide.sunDir = [0.46, 0.20, -0.86];

    rover.x = -146;
    rover.z = 176;
    rover.y = sampleTerrainHeight(rover.x, rover.z);
    rover.yaw = 2.39; // Aiming directly NE along the Sunken Causeway toward Sunken Belltower (-20, 40)
    rover.speed = 36.5;
    rover.boost = 74;
    rover.steerAngle = -0.10;
    rover.pitch = -0.04;
    rover.roll = 0.06;

    player.mode = 'rover';
    player.x = rover.x;
    player.y = rover.y + 1.2;
    player.z = rover.z;
    player.yaw = rover.yaw;
    player.speed = rover.speed;

    landmarks[0].discovered = true;
    landmarks[1].discovered = true;
    landmarks[10].discovered = true;
    state.marks = 120;
    relics[0].collected = true;
    relics[1].collected = true;
    relics[2].collected = true;

    state.activeContractIndex = 0;
    state.contracts[0].stepIndex = 1;
    state.contracts[0].steps[0].done = true;
    state.activeTarget = { x: 118, z: 185, label: 'Basin Shipwreck Sextant' };
    state.route = computeTideRoute(rover.x, rover.z, 118, 185, tide.waterY, 'rover');
    state.interactPrompt = null;

    // Warm billowing dust/spray puffs kicked up behind the Saltstrider's rear tires
    state.particles.length = 0;
    const fx = Math.sin(rover.yaw), fz = Math.cos(rover.yaw);
    const rx = -fz, rz = fx;
    for (let i = 0; i < 18; i++) {
      const back = 2.6 + i * 0.72;
      const side = (i % 2 === 0 ? 1.15 : -1.15) + Math.sin(i * 1.9) * 0.35;
      state.particles.push({
        x: rover.x - fx * back + rx * side,
        y: rover.y + 0.55 + Math.pow(i * 0.14, 1.3),
        z: rover.z - fz * back + rz * side,
        vx: 0, vy: 0, vz: 0,
        size: 0.75 + (i % 4) * 0.28,
        life: 0.8 - i * 0.032,
        maxLife: 0.85,
        yaw: i * 0.8,
      });
    }

    // Dynamic 3/4 rear chase angle framing the Rover, causeway bollards, Sunken Belltower, Aqueduct & Crown Peak!
    const camPos = [rover.x - fx * 12.5 + rx * 3.8, rover.y + 5.2, rover.z - fz * 12.5 + rz * 3.8];
    const camTgt = [rover.x + fx * 55, rover.y + 7.5, rover.z + fz * 55];
    setCameraPreset(camera, camPos, camTgt, 60);
    hud.updateHud(state, 0.016);
  } else if (shotName === 'skiff') {
    // Shot 3: HIGH TIDE transformation! Basin flooded in turquoise water — sailing the Tidecutter Skiff toward Tide-Lock Sea Gate & Glass Lighthouse!
    setTidePhaseExact(tide, 0.03); // High Tide (+3.9m): basin & causeways completely flooded!
    tide.elapsed = 58.0;
    // Bright luminous coastal afternoon light illuminating the turquoise lagoon
    tide.sunDir = [-0.52, 0.56, -0.64];

    const sk = skiffs[0];
    sk.x = -76;
    sk.z = -126;
    sk.y = tide.waterY - 0.12;
    sk.yaw = -2.46; // Sailing NW straight toward Tide-Lock Sea Gate (-280, -390) & Glass Lighthouse
    sk.speed = 31.0;
    sk.sailTrim = 0.48;
    sk.heel = 0.16;
    sk.pitch = -0.06;
    sk.windEfficiency = 0.94;
    sk.beached = false;

    player.mode = 'skiff';
    player.activeSkiff = sk;
    player.x = sk.x;
    player.y = sk.y + 1.1;
    player.z = sk.z;
    player.yaw = sk.yaw;
    player.speed = sk.speed;

    landmarks.slice(0, 6).forEach((l) => { l.discovered = true; });
    state.marks = 195;
    relics.slice(0, 6).forEach((r) => { r.collected = true; });

    state.activeContractIndex = 1;
    state.contracts[1].stepIndex = 1;
    state.contracts[1].steps[0].done = true;
    state.activeTarget = { x: -280, z: -390, label: 'Tide-Lock Sea Gate' };
    state.route = computeTideRoute(sk.x, sk.z, -280, -390, tide.waterY, 'skiff');
    state.interactPrompt = null;

    // Soft organic frothy V-wake puffs trailing behind the trimaran stern
    state.particles.length = 0;
    const fx = Math.sin(sk.yaw), fz = Math.cos(sk.yaw);
    const rx = -fz, rz = fx;
    for (let i = 0; i < 22; i++) {
      const back = 2.8 + i * 0.95;
      const side = (i % 2 === 0 ? 1 : -1) * (1.35 + i * 0.24) + Math.sin(i * 2.1) * 0.3;
      state.particles.push({
        x: sk.x - fx * back + rx * side,
        y: tide.waterY + 0.15,
        z: sk.z - fz * back + rz * side,
        vx: 0, vy: 0, vz: 0,
        size: 0.72 + (i % 3) * 0.24,
        life: 0.8 - i * 0.028,
        maxLife: 0.85,
        yaw: sk.yaw + i * 0.6,
        stretchX: 1.25,
        stretchY: 0.35,
        stretchZ: 1.35,
      });
    }

    // Frame Tidecutter Skiff from stern-starboard quarter looking straight at Tide-Lock Sea Gate, Glass Lighthouse & Windmill Spine!
    const camPos = [sk.x - fx * 15.5 + rx * 5.8, tide.waterY + 6.0, sk.z - fz * 15.5 + rz * 5.8];
    setCameraPreset(camera, camPos, [-265, 13, -365], 58);
    hud.updateHud(state, 0.016);
  } else if (shotName === 'map') {
    // Shot 4: Full Cartographic World Map opened over the live 3D scene!
    setTidePhaseExact(tide, 0.36);
    tide.elapsed = 20.0;
    player.mode = 'foot';
    player.x = -362;
    player.z = 414;
    player.y = sampleTerrainHeight(player.x, player.z);
    landmarks.slice(0, 5).forEach((l) => { l.discovered = true; });
    state.marks = 165;
    relics.slice(0, 5).forEach((r) => { r.collected = true; });

    state.activeContractIndex = 0;
    state.activeTarget = { x: -20, z: 40, label: 'Sunken Belltower' };
    state.route = computeTideRoute(player.x, player.z, -20, 40, tide.waterY, 'foot');
    setCameraPreset(camera, [-376, player.y + 7.2, 427], [-120, 14, 155], 58);

    hud.updateHud(state, 0.016);
    worldMap.setOpen(true, state);
  }
}
