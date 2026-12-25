// 100% procedural Web Audio API soundscape: coastal wind, surf, footsteps, rover engine, sail rush, and chimes.

import { sampleSurfaceKind } from './terrain.js';
import { clamp } from './math.js';

export function createAudio() {
  let ctx = null;
  let muted = false;
  let windGain = null;
  let windFilter = null;
  let engineOsc = null;
  let engineGain = null;
  let sailGain = null;

  function unlock() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();

    // Filtered noise loop for coastal wind & skiff hull spray
    const bufLen = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;

    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 1.4;
    windGain = ctx.createGain();
    windGain.gain.value = 0.04;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(ctx.destination);
    windSrc.start();

    // Sail water rush layer
    const sailSrc = ctx.createBufferSource();
    sailSrc.buffer = noiseBuf;
    sailSrc.loop = true;
    const sailFilter = ctx.createBiquadFilter();
    sailFilter.type = 'highpass';
    sailFilter.frequency.value = 780;
    sailGain = ctx.createGain();
    sailGain.gain.value = 0;
    sailSrc.connect(sailFilter);
    sailFilter.connect(sailGain);
    sailGain.connect(ctx.destination);
    sailSrc.start();

    // Rover warm engine hum
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 62;
    const engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 220;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engFilter);
    engFilter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();
  }

  function playTone(freq, dur, gainPeak, type = 'triangle', delay = 0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gainPeak, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function updateAmbience(player, tide) {
    if (!ctx) return;
    const now = ctx.currentTime;
    if (muted) {
      windGain.gain.setTargetAtTime(0, now, 0.08);
      engineGain.gain.setTargetAtTime(0, now, 0.08);
      sailGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    const altitudeBoost = clamp(player.y / 50, 0, 1);
    const speedNorm = clamp(player.speed / 45, 0, 1);
    windGain.gain.setTargetAtTime(0.03 + altitudeBoost * 0.035 + speedNorm * 0.04, now, 0.12);
    windFilter.frequency.setTargetAtTime(280 + altitudeBoost * 320 + speedNorm * 420, now, 0.12);

    if (player.mode === 'rover') {
      engineOsc.frequency.setTargetAtTime(52 + player.speed * 2.1, now, 0.08);
      engineGain.gain.setTargetAtTime(0.045 + speedNorm * 0.055, now, 0.08);
      sailGain.gain.setTargetAtTime(0, now, 0.1);
    } else if (player.mode === 'skiff') {
      engineGain.gain.setTargetAtTime(0, now, 0.1);
      sailGain.gain.setTargetAtTime(0.02 + speedNorm * 0.075, now, 0.1);
    } else {
      engineGain.gain.setTargetAtTime(0, now, 0.1);
      sailGain.gain.setTargetAtTime(0, now, 0.1);
    }
  }

  function playFootstep(x, z, waterY) {
    if (!ctx || muted) return;
    const kind = sampleSurfaceKind(x, z, waterY);
    const base = kind === 'stone' ? 190 : kind === 'water' ? 320 : kind === 'road' ? 150 : 120;
    playTone(base + Math.random() * 45, 0.075, 0.045, kind === 'water' ? 'sine' : 'triangle');
  }

  function playJump() {
    playTone(220, 0.14, 0.06, 'sine');
    playTone(330, 0.12, 0.04, 'triangle', 0.03);
  }

  function playBoard(kind) {
    playTone(kind === 'rover' ? 140 : 280, 0.18, 0.08, 'triangle');
    playTone(kind === 'rover' ? 210 : 420, 0.22, 0.07, 'sine', 0.06);
  }

  function playDiscovery() {
    // Warm coastal pentatonic chord fanfare
    const notes = [392, 493.88, 587.33, 783.99];
    notes.forEach((f, i) => playTone(f, 0.55, 0.08, 'triangle', i * 0.09));
  }

  function playRelic() {
    playTone(587.33, 0.24, 0.08, 'sine', 0);
    playTone(880, 0.36, 0.08, 'triangle', 0.08);
  }

  function playCairn() {
    playTone(329.63, 0.25, 0.07, 'triangle', 0);
    playTone(493.88, 0.3, 0.06, 'sine', 0.07);
  }

  function toggleMute() {
    muted = !muted;
    return muted;
  }

  return {
    unlock,
    updateAmbience,
    playFootstep,
    playJump,
    playBoard,
    playDiscovery,
    playRelic,
    playCairn,
    toggleMute,
    get muted() { return muted; },
  };
}
