// On-foot Surveyor physics: weighted stride, sprint, coyote jump, slope climbing, and swimming.

import { WORLD, PHYSICS } from './config.js';
import { clamp, lerpAngle } from './math.js';
import { sampleTerrainHeight, sampleTerrainNormal } from './terrain.js';

export function createPlayer() {
  const sx = WORLD.playerSpawn.x;
  const sz = WORLD.playerSpawn.z;
  return {
    x: sx,
    y: sampleTerrainHeight(sx, sz),
    z: sz,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: WORLD.playerSpawn.yaw,
    speed: 0,
    onGround: true,
    coyoteTimer: 0,
    stamina: 100,
    walkCycle: 0,
    stepAccum: 0,
    mode: 'foot', // 'foot' | 'rover' | 'skiff'
    activeSkiff: null,
    inWater: false,
  };
}

export function updateCharacter(state, dt) {
  const { player, input, camera, tide, upgrades, audio, spawnParticle } = state;
  if (player.mode !== 'foot') return;

  const strideLv = upgrades['surveyor-stride'] || 0;
  const speedMult = 1 + strideLv * 0.2;
  const jumpMult = 1 + strideLv * 0.1;

  // Camera-relative movement direction
  let fwd = 0;
  let right = 0;
  if (input.isDown('KeyW') || input.isDown('ArrowUp')) fwd += 1;
  if (input.isDown('KeyS') || input.isDown('ArrowDown')) fwd -= 1;
  if (input.isDown('KeyD') || input.isDown('ArrowRight')) right += 1;
  if (input.isDown('KeyA') || input.isDown('ArrowLeft')) right -= 1;

  const mag = Math.hypot(fwd, right);
  let moveX = 0;
  let moveZ = 0;
  if (mag > 0.01) {
    fwd /= mag;
    right /= mag;
    const camFwdX = Math.sin(camera.yaw);
    const camFwdZ = Math.cos(camera.yaw);
    const camRightX = -camFwdZ;
    const camRightZ = camFwdX;
    moveX = camFwdX * fwd + camRightX * right;
    moveZ = camFwdZ * fwd + camRightZ * right;
  }

  const sprinting = (input.isDown('ShiftLeft') || input.isDown('ShiftRight')) && mag > 0.1 && player.stamina > 4;
  if (sprinting) {
    player.stamina = Math.max(0, player.stamina - PHYSICS.staminaDrain * dt);
  } else {
    player.stamina = Math.min(100, player.stamina + PHYSICS.staminaRecover * dt);
  }

  const groundY = sampleTerrainHeight(player.x, player.z);
  const waterDepth = tide.waterY - groundY;
  player.inWater = waterDepth > 0.45;
  const swimming = waterDepth > 1.45;

  let targetSpeed = (sprinting ? PHYSICS.footSprintSpeed : PHYSICS.footWalkSpeed) * speedMult;
  if (swimming) targetSpeed *= 0.62;
  else if (player.inWater) targetSpeed *= 0.8;

  const targetVx = moveX * targetSpeed;
  const targetVz = moveZ * targetSpeed;
  const accel = mag > 0.1 ? PHYSICS.footAccel : PHYSICS.footDrag;
  const blend = clamp(accel * dt, 0, 1);
  player.vx += (targetVx - player.vx) * blend;
  player.vz += (targetVz - player.vz) * blend;

  // Slope check so sheer cliffs feel weighty
  const nextX = clamp(player.x + player.vx * dt, -WORLD.half + 20, WORLD.half - 20);
  const nextZ = clamp(player.z + player.vz * dt, -WORLD.half + 20, WORLD.half - 20);
  const nextGroundY = sampleTerrainHeight(nextX, nextZ);
  const normal = sampleTerrainNormal(nextX, nextZ);
  if (normal[1] < PHYSICS.footMaxSlope && nextGroundY > player.y + 0.4) {
    player.vx *= 0.35;
    player.vz *= 0.35;
  } else {
    player.x = nextX;
    player.z = nextZ;
  }

  // Coyote time & snappy jump (with faster descent than ascent per Sakurai feel!)
  if (player.onGround) {
    player.coyoteTimer = PHYSICS.coyoteTime;
  } else {
    player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
  }

  if (input.consumePress('Space') && (player.coyoteTimer > 0 || swimming)) {
    player.vy = PHYSICS.footJumpVel * jumpMult;
    player.onGround = false;
    player.coyoteTimer = 0;
    audio.playJump();
  }

  const grav = player.vy < 0 ? WORLD.gravity * 1.28 : WORLD.gravity;
  player.vy -= grav * dt;
  player.y += player.vy * dt;

  const floorY = swimming ? tide.waterY - 1.25 : sampleTerrainHeight(player.x, player.z);
  if (player.y <= floorY) {
    if (!player.onGround && player.vy < -7) {
      spawnParticle(player.x, floorY + 0.2, player.z, 0, 1.8, 0, 0.7, 0.45);
    }
    player.y = floorY;
    player.vy = 0;
    player.onGround = true;
  } else {
    player.onGround = false;
  }

  player.speed = Math.hypot(player.vx, player.vz);
  if (player.speed > 0.6) {
    const desiredYaw = Math.atan2(player.vx, player.vz);
    player.yaw = lerpAngle(player.yaw, desiredYaw, clamp(dt * 12, 0, 1));
    player.walkCycle += dt * (player.speed * 0.22);
    player.stepAccum += player.speed * dt;
    if (player.onGround && player.stepAccum > 3.1) {
      player.stepAccum = 0;
      audio.playFootstep(player.x, player.z, tide.waterY);
      if (sprinting || player.inWater) {
        spawnParticle(player.x, player.y + 0.25, player.z, -player.vx * 0.12, 1.4, -player.vz * 0.12, 0.55, 0.42);
      }
    }
  }
}
