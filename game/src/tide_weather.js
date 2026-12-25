// Living 6-minute tidal cycle, wind field, and coastal golden-hour lighting simulation.

import { WORLD } from './config.js';
import { lerp } from './math.js';

export function createTideState() {
  return {
    // Phase in [0, 1): 0.00 High Tide -> 0.25 Ebb -> 0.50 Dead Low -> 0.75 Flood Surge
    phase: 0.34,
    waterY: -0.65,
    rate: -0.02,
    phaseName: 'EBB TIDE',
    causewayStatus: 'Causeway Dry',
    timeToShift: 60,
    windAngle: 0.78, // Radians in world XZ
    windSpeed: 15, // Knots
    windDirX: Math.sin(0.78),
    windDirZ: Math.cos(0.78),
    sunElevation: 0.36,
    sunAzimuth: 0.62,
    sunDir: [0.54, 0.35, -0.76],
    elapsed: 0,
    fastShiftRemaining: 0,
  };
}

export function triggerTideShift(tide) {
  // Smoothly advance a quarter cycle (90s of tidal motion in 1.6s real time)
  tide.fastShiftRemaining = 0.25;
}

export function setTidePhaseExact(tide, phase) {
  tide.phase = ((phase % 1) + 1) % 1;
  tide.fastShiftRemaining = 0;
  recomputeTideMetrics(tide);
}

export function updateTideAndWeather(tide, dt) {
  tide.elapsed += dt;
  let dPhase = dt / WORLD.tidePeriodSec;

  if (tide.fastShiftRemaining > 0) {
    const boost = Math.min(tide.fastShiftRemaining, dt * 0.16);
    tide.fastShiftRemaining -= boost;
    dPhase += boost;
  }

  tide.phase = (tide.phase + dPhase) % 1;
  recomputeTideMetrics(tide);

  // Gentle wind drift with tidal pressure
  tide.windAngle = 0.75 + Math.sin(tide.elapsed * 0.045) * 0.38;
  tide.windSpeed = 12 + Math.sin(tide.elapsed * 0.07 + tide.phase * Math.PI * 2) * 5;
  tide.windDirX = Math.sin(tide.windAngle);
  tide.windDirZ = Math.cos(tide.windAngle);

  // Dramatic sunlit coastal arc (stays bright golden-hour to afternoon so vistas always pop)
  const sunWave = Math.sin(tide.phase * Math.PI * 2 + 0.4);
  tide.sunElevation = lerp(0.28, 0.56, sunWave * 0.5 + 0.5);
  tide.sunAzimuth = 0.55 + Math.cos(tide.phase * Math.PI * 2) * 0.35;
  const ce = Math.cos(tide.sunElevation);
  tide.sunDir = [
    Math.sin(tide.sunAzimuth) * ce,
    Math.sin(tide.sunElevation),
    -Math.cos(tide.sunAzimuth) * ce,
  ];
}

function recomputeTideMetrics(tide) {
  const theta = tide.phase * Math.PI * 2;
  const wave = Math.cos(theta); // +1 at High (0.0), -1 at Low (0.5)
  const norm = wave * 0.5 + 0.5;
  tide.waterY = lerp(WORLD.minTide, WORLD.maxTide, norm);
  tide.rate = -Math.sin(theta) * (WORLD.maxTide - WORLD.minTide) * 0.5 * (Math.PI * 2 / WORLD.tidePeriodSec);

  if (tide.phase < 0.14 || tide.phase >= 0.88) {
    tide.phaseName = 'HIGH TIDE';
  } else if (tide.phase < 0.39) {
    tide.phaseName = 'EBB TIDE';
  } else if (tide.phase < 0.62) {
    tide.phaseName = 'DEAD LOW';
  } else {
    tide.phaseName = 'FLOOD SURGE';
  }

  if (tide.waterY < WORLD.causewayHeight - 0.1) {
    tide.causewayStatus = 'Causeway Dry · Rover OK';
  } else if (tide.waterY < WORLD.causewayHeight + 0.65) {
    tide.causewayStatus = 'Causeway Shallow · Hurry';
  } else {
    tide.causewayStatus = 'Basin Flooded · Skiff Open';
  }

  // Seconds until next quarter-phase transition
  const nextQuarter = Math.ceil((tide.phase + 0.001) * 4) / 4;
  tide.timeToShift = Math.max(1, Math.round((nextQuarter - tide.phase) * WORLD.tidePeriodSec));
}

export function formatCompassWind(angle) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const deg = ((angle * 180) / Math.PI + 360) % 360;
  return dirs[Math.round(deg / 45) % 8];
}
