// Third-person horizon-framing camera with decoupled vertical follow, orbit control, and speed FOV.

import { clamp, lerp, lerpAngle } from './math.js';
import { sampleTerrainHeight } from './terrain.js';

export function createCamera() {
  return {
    yaw: 0.68,
    pitch: 0.22,
    distance: 15,
    fov: (56 * Math.PI) / 180,
    pos: [-388, 30, 422],
    target: [-372, 26, 438],
    smoothY: 25,
    shake: 0,
    lockedPreset: false,
  };
}

export function setCameraPreset(camera, pos, target, fovDeg = 55) {
  camera.pos = [...pos];
  camera.target = [...target];
  camera.fov = (fovDeg * Math.PI) / 180;
  camera.yaw = Math.atan2(target[0] - pos[0], target[2] - pos[2]);
  camera.pitch = Math.atan2(pos[1] - target[1], Math.hypot(target[0] - pos[0], target[2] - pos[2]));
  camera.lockedPreset = true;
}

export function updateCamera(state, dt) {
  const { camera, player, input, tide } = state;
  if (camera.lockedPreset) return;

  // Mouse orbit (drag or pointer lock) + Q/E keyboard camera pan
  const look = input.consumeLookDelta();
  camera.yaw -= look.dx * 0.0042;
  camera.pitch = clamp(camera.pitch + look.dy * 0.0034, 0.04, 0.86);

  if (input.isDown('KeyQ')) camera.yaw += 1.65 * dt;
  if (input.isDown('KeyE') && !state.interactTarget) {
    // Allow E strictly for interaction when prompt visible; keep Q/mouse for look
  }

  const zoom = input.consumeWheelDelta();
  if (zoom !== 0) {
    camera.distance = clamp(camera.distance + zoom * 0.015, 7.5, 34);
  }

  // Gentle auto-align behind moving vehicle when player isn't actively orbiting
  if (player.mode !== 'foot' && player.speed > 5 && Math.abs(look.dx) < 0.5 && !input.mouseDragging) {
    camera.yaw = lerpAngle(camera.yaw, player.yaw, clamp(dt * 1.6, 0, 1));
  }

  const desiredDist = player.mode === 'foot'
    ? clamp(camera.distance, 8, 22)
    : player.mode === 'rover'
      ? clamp(camera.distance + 4.5 + player.speed * 0.08, 13, 30)
      : clamp(camera.distance + 6.0 + player.speed * 0.08, 15, 32);

  // Decoupled vertical follow (Sakurai principle: preserves height & horizon framing!)
  const focusY = player.y + (player.mode === 'foot' ? 2.5 : 2.8);
  camera.smoothY = lerp(camera.smoothY, focusY, clamp(dt * 5.2, 0, 1));

  // Look slightly ahead of the player/vehicle toward the horizon
  const lookAhead = player.mode === 'foot' ? 6.5 : 13.0;
  const tx = player.x + Math.sin(camera.yaw) * lookAhead;
  const tz = player.z + Math.cos(camera.yaw) * lookAhead;
  const ty = camera.smoothY + (player.mode === 'foot' ? 1.4 : 1.9);

  const horiz = Math.cos(camera.pitch) * desiredDist;
  let ex = player.x - Math.sin(camera.yaw) * horiz;
  let ez = player.z - Math.cos(camera.yaw) * horiz;
  let ey = camera.smoothY + Math.sin(camera.pitch) * desiredDist + 1.8;

  // Prevent camera clipping into cliffs or below water
  const terrainFloor = Math.max(sampleTerrainHeight(ex, ez), tide.waterY) + 1.8;
  if (ey < terrainFloor) ey = terrainFloor;

  // Subtle boost / landing camera shake
  if (camera.shake > 0.001) {
    ex += (Math.random() - 0.5) * camera.shake * 1.4;
    ey += (Math.random() - 0.5) * camera.shake * 1.1;
    camera.shake = Math.max(0, camera.shake - dt * 1.4);
  }

  const followBlend = clamp(dt * 10, 0, 1);
  camera.pos[0] = lerp(camera.pos[0], ex, followBlend);
  camera.pos[1] = lerp(camera.pos[1], ey, followBlend);
  camera.pos[2] = lerp(camera.pos[2], ez, followBlend);
  camera.target[0] = lerp(camera.target[0], tx, followBlend);
  camera.target[1] = lerp(camera.target[1], ty, followBlend);
  camera.target[2] = lerp(camera.target[2], tz, followBlend);

  const targetFovDeg = 54 + clamp(player.speed * 0.24, 0, 14);
  camera.fov = lerp(camera.fov, (targetFovDeg * Math.PI) / 180, clamp(dt * 5, 0, 1));
}
