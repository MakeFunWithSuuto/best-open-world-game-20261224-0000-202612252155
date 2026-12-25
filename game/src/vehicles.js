// Dual vehicle physics: Saltstrider 4-wheel Dune Rover & Tidecutter Wind-Sail Skiff.

import { WORLD, PHYSICS } from './config.js';
import { clamp, lerp, dist2D } from './math.js';
import { sampleTerrainHeight, sampleTerrainNormal } from './terrain.js';

export function createRover() {
  const sx = WORLD.roverSpawn.x;
  const sz = WORLD.roverSpawn.z;
  return {
    name: 'Saltstrider Rover',
    x: sx,
    y: sampleTerrainHeight(sx, sz),
    z: sz,
    vx: 0,
    vz: 0,
    yaw: WORLD.roverSpawn.yaw,
    pitch: 0,
    roll: 0,
    speed: 0,
    steerAngle: 0,
    wheelSpin: 0,
    boost: 100,
    drifting: false,
    flooded: false,
  };
}

export function createSkiffs() {
  return WORLD.skiffSpawns.map((sp) => {
    const ground = sampleTerrainHeight(sp.x, sp.z);
    return {
      id: sp.id,
      name: sp.name,
      x: sp.x,
      y: Math.max(ground, 0.4),
      z: sp.z,
      vx: 0,
      vz: 0,
      yaw: sp.yaw,
      pitch: 0,
      heel: 0,
      speed: 0,
      sailTrim: 0.35,
      windEfficiency: 0.75,
      boost: 100,
      beached: false,
    };
  });
}

export function findNearestBoardableVehicle(player, rover, skiffs) {
  let best = null;
  let bestD = 12;
  const dRover = dist2D(player.x, player.z, rover.x, rover.z);
  if (dRover < bestD) {
    bestD = dRover;
    best = { kind: 'rover', entity: rover, dist: dRover };
  }
  for (const sk of skiffs) {
    const dSk = dist2D(player.x, player.z, sk.x, sk.z);
    if (dSk < bestD) {
      bestD = dSk;
      best = { kind: 'skiff', entity: sk, dist: dSk };
    }
  }
  return best;
}

export function updateRover(state, dt) {
  const { rover, player, input, tide, upgrades, spawnParticle, camera } = state;
  const driven = player.mode === 'rover';
  const boostLv = upgrades['rover-boost'] || 0;
  const maxSpd = PHYSICS.roverMaxSpeed * (1 + boostLv * 0.16);
  const boostSpd = PHYSICS.roverBoostSpeed * (1 + boostLv * 0.22);

  let throttle = 0;
  let steerInput = 0;
  let boosting = false;
  let handbrake = false;

  if (driven) {
    if (input.isDown('KeyW') || input.isDown('ArrowUp')) throttle += 1;
    if (input.isDown('KeyS') || input.isDown('ArrowDown')) throttle -= 1;
    if (input.isDown('KeyA') || input.isDown('ArrowLeft')) steerInput += 1;
    if (input.isDown('KeyD') || input.isDown('ArrowRight')) steerInput -= 1;
    handbrake = input.isDown('Space');
    boosting = (input.isDown('ShiftLeft') || input.isDown('ShiftRight')) && throttle > 0 && rover.boost > 4;
  }

  if (boosting) {
    rover.boost = Math.max(0, rover.boost - PHYSICS.boostDrain * dt);
    camera.shake = Math.max(camera.shake, 0.14);
  } else {
    rover.boost = Math.min(100, rover.boost + PHYSICS.boostRecover * (1 + boostLv * 0.2) * dt);
  }

  const fwdX = Math.sin(rover.yaw);
  const fwdZ = Math.cos(rover.yaw);
  const rightX = -fwdZ;
  const rightZ = fwdX;

  let fwdVel = rover.vx * fwdX + rover.vz * fwdZ;
  let latVel = rover.vx * rightX + rover.vz * rightZ;

  // Water depth check: shallow splash slows slightly, deep tide stalls engine safely
  const groundY = sampleTerrainHeight(rover.x, rover.z);
  const waterDepth = tide.waterY - groundY;
  rover.flooded = waterDepth > PHYSICS.roverFloodDepth;

  const targetMax = boosting ? boostSpd : maxSpd;
  if (!rover.flooded) {
    const accel = throttle > 0
      ? PHYSICS.roverAccel * (boosting ? 1.65 : 1.0)
      : throttle < 0
        ? PHYSICS.roverAccel * 1.15
        : 0;
    fwdVel += throttle * accel * dt;
    if (waterDepth > 0.2) {
      fwdVel *= Math.max(0.75, 1 - waterDepth * 0.45 * dt);
    }
  } else {
    fwdVel *= Math.max(0, 1 - 3.6 * dt);
  }

  // Rolling drag
  const drag = driven && Math.abs(throttle) > 0.1 ? 0.42 : 2.1;
  fwdVel *= Math.max(0, 1 - drag * dt);
  fwdVel = clamp(fwdVel, -PHYSICS.roverReverse, targetMax);

  // Steering scales smoothly with speed
  rover.steerAngle = lerp(rover.steerAngle, steerInput * 0.46, clamp(dt * 11, 0, 1));
  const steerFactor = clamp(Math.abs(fwdVel) / 6.5, 0, 1) * (fwdVel >= -0.2 ? 1 : -1);
  const turnRate = PHYSICS.roverSteerRate * (handbrake ? 1.38 : 1.0);
  rover.yaw += steerInput * turnRate * steerFactor * dt;

  // Lateral grip vs handbrake drift
  const grip = handbrake ? PHYSICS.roverDriftGrip : PHYSICS.roverLateralGrip;
  latVel *= Math.max(0, 1 - grip * dt);
  rover.drifting = handbrake && Math.abs(latVel) > 4.5;

  const nFwdX = Math.sin(rover.yaw);
  const nFwdZ = Math.cos(rover.yaw);
  const nRightX = -nFwdZ;
  const nRightZ = nFwdX;

  rover.vx = nFwdX * fwdVel + nRightX * latVel;
  rover.vz = nFwdZ * fwdVel + nRightZ * latVel;

  rover.x = clamp(rover.x + rover.vx * dt, -WORLD.half + 24, WORLD.half - 24);
  rover.z = clamp(rover.z + rover.vz * dt, -WORLD.half + 24, WORLD.half - 24);

  const newGroundY = sampleTerrainHeight(rover.x, rover.z);
  rover.y = lerp(rover.y, newGroundY, clamp(dt * 16, 0, 1));

  // Align rover pitch & roll smoothly to ground slope + suspension weight transfer
  const n = sampleTerrainNormal(rover.x, rover.z);
  const slopeFwd = n[0] * nFwdX + n[2] * nFwdZ;
  const slopeRight = n[0] * nRightX + n[2] * nRightZ;
  const accelPitch = (boosting ? -0.06 : throttle * -0.025);
  const turnRoll = steerInput * clamp(fwdVel / 32, -1, 1) * 0.08;
  rover.pitch = lerp(rover.pitch, Math.asin(clamp(slopeFwd, -0.55, 0.55)) + accelPitch, clamp(dt * 10, 0, 1));
  rover.roll = lerp(rover.roll, -Math.asin(clamp(slopeRight, -0.55, 0.55)) + turnRoll, clamp(dt * 10, 0, 1));

  rover.speed = Math.hypot(rover.vx, rover.vz);
  rover.wheelSpin += fwdVel * dt * 1.45;

  // Dust / tidal spray trail from rear tires
  if (rover.speed > 5.5 && Math.random() < (boosting ? 0.95 : 0.55)) {
    const side = Math.random() < 0.5 ? -1.15 : 1.15;
    const px = rover.x - nFwdX * 2.1 + nRightX * side;
    const pz = rover.z - nFwdZ * 2.1 + nRightZ * side;
    const py = rover.y + 0.35;
    spawnParticle(
      px, py, pz,
      -rover.vx * 0.18 + (Math.random() - 0.5) * 2.4,
      1.6 + Math.random() * 1.8,
      -rover.vz * 0.18 + (Math.random() - 0.5) * 2.4,
      boosting ? 1.15 : 0.85,
      0.55
    );
  }

  if (driven) {
    player.x = rover.x;
    player.y = rover.y + 1.2;
    player.z = rover.z;
    player.yaw = rover.yaw;
    player.speed = rover.speed;
  }
}

export function updateSkiffs(state, dt) {
  const { skiffs, player, input, tide, upgrades, spawnParticle } = state;
  const sailLv = upgrades['skiff-sail'] || 0;
  const sailMult = 1 + sailLv * 0.24;

  for (const sk of skiffs) {
    const driven = player.mode === 'skiff' && player.activeSkiff === sk;
    const bedY = sampleTerrainHeight(sk.x, sk.z);
    const waterDepth = tide.waterY - bedY;
    sk.beached = waterDepth < PHYSICS.skiffMinWaterDepth;

    let throttle = 0;
    let steerInput = 0;
    let trimBoost = false;
    if (driven) {
      if (input.isDown('KeyW') || input.isDown('ArrowUp')) throttle += 1;
      if (input.isDown('KeyS') || input.isDown('ArrowDown')) throttle -= 0.6;
      if (input.isDown('KeyA') || input.isDown('ArrowLeft')) steerInput += 1;
      if (input.isDown('KeyD') || input.isDown('ArrowRight')) steerInput -= 1;
      trimBoost = (input.isDown('ShiftLeft') || input.isDown('ShiftRight')) && sk.boost > 5;
    }

    if (trimBoost && !sk.beached) {
      sk.boost = Math.max(0, sk.boost - 28 * dt);
    } else {
      sk.boost = Math.min(100, sk.boost + 20 * dt);
    }

    const fwdX = Math.sin(sk.yaw);
    const fwdZ = Math.cos(sk.yaw);

    // Wind-catching physics: broad reach & beam reach deliver strongest wind thrust!
    const windDot = fwdX * tide.windDirX + fwdZ * tide.windDirZ;
    const crossWind = Math.sqrt(Math.max(0, 1 - windDot * windDot));
    sk.windEfficiency = clamp(0.45 + Math.max(0, windDot) * 0.35 + crossWind * 0.55, 0.35, 1.15);

    const steerScale = sk.beached ? 0.35 : 1.0;
    sk.yaw += steerInput * PHYSICS.skiffSteerRate * steerScale * dt;

    const nFwdX = Math.sin(sk.yaw);
    const nFwdZ = Math.cos(sk.yaw);
    let fwdVel = sk.vx * nFwdX + sk.vz * nFwdZ;

    if (!sk.beached) {
      const topSpeed = (PHYSICS.skiffBaseSpeed + PHYSICS.skiffWindBonus * sk.windEfficiency) * sailMult * (trimBoost ? 1.32 : 1.0);
      const thrust = throttle * PHYSICS.skiffAccel * (0.7 + sk.windEfficiency * 0.55) * (trimBoost ? 1.55 : 1.0);
      fwdVel += thrust * dt;
      fwdVel *= Math.max(0, 1 - 0.62 * dt);
      fwdVel = clamp(fwdVel, -10, topSpeed);
    } else {
      // Gently glide onto sandbar without getting stuck if player backs off
      fwdVel += throttle * 7 * dt;
      fwdVel *= Math.max(0, 1 - 4.2 * dt);
      fwdVel = clamp(fwdVel, -6, 6);
    }

    sk.vx = lerp(sk.vx, nFwdX * fwdVel, clamp(dt * 4.5, 0, 1));
    sk.vz = lerp(sk.vz, nFwdZ * fwdVel, clamp(dt * 4.5, 0, 1));

    const nextX = clamp(sk.x + sk.vx * dt, -WORLD.half + 30, WORLD.half - 30);
    const nextZ = clamp(sk.z + sk.vz * dt, -WORLD.half + 30, WORLD.half - 30);
    const nextBed = sampleTerrainHeight(nextX, nextZ);
    // Allow skiff to gently beach on low shores, block climbing steep cliffs
    if (nextBed > tide.waterY + 1.4 && nextBed > bedY) {
      sk.vx *= -0.25;
      sk.vz *= -0.25;
    } else {
      sk.x = nextX;
      sk.z = nextZ;
    }

    const waveBob = Math.sin(sk.x * 0.065 + tide.elapsed * 1.65) * 0.14 + Math.cos(sk.z * 0.075 - tide.elapsed * 1.25) * 0.12;
    const floatY = Math.max(sampleTerrainHeight(sk.x, sk.z) + 0.15, tide.waterY + waveBob - PHYSICS.skiffDraft);
    sk.y = lerp(sk.y, floatY, clamp(dt * 12, 0, 1));
    sk.speed = Math.hypot(sk.vx, sk.vz);

    // Dynamic sail trim & hull heeling into turns and crosswind
    const targetTrim = clamp(0.32 + crossWind * 0.42 + steerInput * 0.28, -0.75, 0.85);
    sk.sailTrim = lerp(sk.sailTrim, targetTrim, clamp(dt * 5, 0, 1));
    const targetHeel = sk.beached ? 0 : (steerInput * 0.22 + crossWind * 0.08) * clamp(sk.speed / 18, 0.2, 1.2);
    sk.heel = lerp(sk.heel, targetHeel, clamp(dt * 6, 0, 1));
    sk.pitch = lerp(sk.pitch, sk.beached ? 0 : -clamp(sk.speed / 45, 0, 0.14) + waveBob * 0.2, clamp(dt * 6, 0, 1));

    // Foaming V-wake trail on water
    if (!sk.beached && sk.speed > 4.5 && Math.random() < 0.85) {
      const side = Math.random() < 0.5 ? -1.4 : 1.4;
      const rightX = -nFwdZ, rightZ = nFwdX;
      spawnParticle(
        sk.x - nFwdX * 2.2 + rightX * side,
        tide.waterY + 0.18,
        sk.z - nFwdZ * 2.2 + rightZ * side,
        rightX * side * 1.6 - sk.vx * 0.12,
        0.65 + Math.random() * 0.7,
        rightZ * side * 1.6 - sk.vz * 0.12,
        0.95,
        0.65
      );
    }

    if (driven) {
      player.x = sk.x;
      player.y = sk.y + 1.1;
      player.z = sk.z;
      player.yaw = sk.yaw;
      player.speed = sk.speed;
    }
  }
}
