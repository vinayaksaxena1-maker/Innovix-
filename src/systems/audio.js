/**
 * Pure Web Audio API velocity- and impact-scaled sound engine for KANPUR RUSH.
 * Zero external dependencies or audio file fetches.
 * Completely safe no-op in headless Node environments or autoplay-blocked browsers
 * until `unlock()` is invoked inside a user gesture.
 */

const MASTER_GAIN_LEVEL = 0.72;
const NOISE_BUFFER_SECONDS = 1.5;
const HORN_COOLDOWN_SEC = 0.12;
const CRASH_COOLDOWN_SEC = 0.06;

const ENGINE_IDLE_HZ = 55;
const ENGINE_CRUISE_HZ = 185;
const ENGINE_BOOST_HZ = 240;

const SIREN_CENTER_HZ = 770; // 770 ± 150 => 620 Hz ↔ 920 Hz sweep
const SIREN_SWEEP_DEPTH_HZ = 150;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function toFinite(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function resolveAudioContextCtor() {
  if (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) {
    return window.AudioContext || window.webkitAudioContext;
  }
  if (typeof globalThis !== 'undefined' && (globalThis.AudioContext || globalThis.webkitAudioContext)) {
    return globalThis.AudioContext || globalThis.webkitAudioContext;
  }
  return null;
}

function getNow(ctx) {
  return ctx && Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
}

function safeCall(fn) {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

function safeSwallowPromise(value) {
  if (value && typeof value.catch === 'function') {
    value.catch(() => {});
  }
}

function setParamValue(param, value, time) {
  if (!param) return;
  if (typeof param.setValueAtTime === 'function') {
    safeCall(() => param.setValueAtTime(value, time));
  } else {
    param.value = value;
  }
}

function rampParamTarget(param, value, time, timeConstant) {
  if (!param) return;
  if (typeof param.cancelScheduledValues === 'function') {
    safeCall(() => param.cancelScheduledValues(time));
  }
  if (typeof param.setTargetAtTime === 'function') {
    safeCall(() => param.setTargetAtTime(value, time, timeConstant));
  } else if (typeof param.linearRampToValueAtTime === 'function') {
    safeCall(() => param.linearRampToValueAtTime(value, time + Math.max(0.01, timeConstant * 3)));
  } else {
    param.value = value;
  }
}

function rampParamLinear(param, value, endTime) {
  if (!param) return;
  if (typeof param.linearRampToValueAtTime === 'function') {
    safeCall(() => param.linearRampToValueAtTime(value, endTime));
  } else {
    param.value = value;
  }
}

function rampParamExp(param, value, endTime) {
  if (!param) return;
  const safeVal = Math.max(0.0001, value);
  if (typeof param.exponentialRampToValueAtTime === 'function') {
    safeCall(() => param.exponentialRampToValueAtTime(safeVal, endTime));
  } else if (typeof param.linearRampToValueAtTime === 'function') {
    safeCall(() => param.linearRampToValueAtTime(safeVal, endTime));
  } else {
    param.value = safeVal;
  }
}

function stopAndDisconnect(node, when) {
  if (!node) return;
  if (typeof node.stop === 'function') {
    safeCall(() => (when !== undefined ? node.stop(when) : node.stop()));
  }
  if (typeof node.disconnect === 'function') {
    safeCall(() => node.disconnect());
  }
}

function createNoiseBuffer(ctx) {
  if (!ctx || typeof ctx.createBuffer !== 'function') return null;
  const sampleRate = Number.isFinite(ctx.sampleRate) && ctx.sampleRate > 0 ? ctx.sampleRate : 44100;
  const length = Math.max(1, Math.floor(sampleRate * NOISE_BUFFER_SECONDS));
  const buffer = safeCall(() => ctx.createBuffer(1, length, sampleRate));
  if (!buffer || typeof buffer.getChannelData !== 'function') return null;
  const data = buffer.getChannelData(0);
  // Deterministic LCG fallback mixed cleanly for crisp uniform white noise
  let seed = 0x51a7f319;
  for (let i = 0; i < length; i += 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return buffer;
}

export function createAudioSystem({ enabled: initialEnabled = true } = {}) {
  let enabled = Boolean(initialEnabled);
  let paused = false;
  let disposed = false;
  let unlocked = false;

  let ctx = null;
  let inputBus = null;
  let compressor = null;
  let masterGain = null;
  let noiseBuffer = null;

  // Persistent engine voice (100–150cc Indian commuter bike)
  let engine = null;
  let lastSpeedRatio = 0;
  let lastBoosting = false;
  let engineStarted = false;

  // Persistent police siren voice (620 ↔ 920 Hz two-tone patrol wail)
  let siren = null;
  let lastSirenDistance = 1;
  let lastSirenActive = false;

  // Cooldowns (in AudioContext seconds)
  let lastHornTime = -Infinity;
  let lastCrashTime = -Infinity;

  // Active one-shot source nodes & any scheduled timers for clean disposal
  const activeSources = new Set();
  const timers = new Set();

  function trackSource(node, endTime) {
    if (!node) return;
    activeSources.add(node);
    const cleanup = () => {
      activeSources.delete(node);
      if (typeof node.disconnect === 'function') {
        safeCall(() => node.disconnect());
      }
    };
    if ('onended' in node) {
      node.onended = cleanup;
    } else if (typeof setTimeout === 'function' && ctx) {
      const delayMs = Math.max(20, Math.ceil((endTime - getNow(ctx) + 0.15) * 1000));
      const tid = setTimeout(() => {
        timers.delete(tid);
        cleanup();
      }, delayMs);
      if (typeof tid?.unref === 'function') tid.unref();
      timers.add(tid);
    }
  }

  function isAudible() {
    return !disposed && enabled && !paused && unlocked && ctx !== null;
  }

  function canScheduleAudio() {
    return !disposed && enabled && !paused && ctx !== null && inputBus !== null;
  }

  function createEngineVoice() {
    if (!ctx || !inputBus || engine) return;

    const oscSaw = ctx.createOscillator();
    const oscTri = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoAmpGain = ctx.createGain();
    const lfoPitchGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const triMix = ctx.createGain();
    const gain = ctx.createGain();

    const now = getNow(ctx);

    oscSaw.type = 'sawtooth';
    setParamValue(oscSaw.frequency, ENGINE_IDLE_HZ, now);

    oscTri.type = 'triangle';
    setParamValue(oscTri.frequency, ENGINE_IDLE_HZ * 0.996, now);
    if (oscTri.detune) setParamValue(oscTri.detune, 7, now);
    setParamValue(triMix.gain, 0.65, now);

    // Subtle 4-stroke chug modulation (phat-phat at idle, smoother at speed)
    lfo.type = 'sine';
    setParamValue(lfo.frequency, 7.5, now);
    setParamValue(lfoAmpGain.gain, 0.016, now);
    setParamValue(lfoPitchGain.gain, 1.4, now);

    filter.type = 'lowpass';
    setParamValue(filter.frequency, 210, now);
    setParamValue(filter.Q, 3.2, now);

    setParamValue(gain.gain, 0, now);

    oscSaw.connect(filter);
    oscTri.connect(triMix);
    triMix.connect(filter);
    filter.connect(gain);
    gain.connect(inputBus);

    lfo.connect(lfoAmpGain);
    lfoAmpGain.connect(gain.gain);
    lfo.connect(lfoPitchGain);
    lfoPitchGain.connect(oscSaw.frequency);

    safeCall(() => oscSaw.start(now));
    safeCall(() => oscTri.start(now));
    safeCall(() => lfo.start(now));

    engine = { oscSaw, oscTri, lfo, lfoAmpGain, lfoPitchGain, filter, triMix, gain };
  }

  function createSirenVoice() {
    if (!ctx || !inputBus || siren) return;

    const oscMain = ctx.createOscillator();
    const oscBody = ctx.createOscillator();
    const bodyMix = ctx.createGain();
    const lfo = ctx.createOscillator();
    const lfoDepth = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    const now = getNow(ctx);

    oscMain.type = 'sawtooth';
    setParamValue(oscMain.frequency, SIREN_CENTER_HZ, now);

    oscBody.type = 'triangle';
    setParamValue(oscBody.frequency, SIREN_CENTER_HZ, now);
    setParamValue(bodyMix.gain, 0.55, now);

    lfo.type = 'sine';
    setParamValue(lfo.frequency, 1.45, now);
    setParamValue(lfoDepth.gain, SIREN_SWEEP_DEPTH_HZ, now);

    filter.type = 'lowpass';
    setParamValue(filter.frequency, 1100, now);
    setParamValue(filter.Q, 1.4, now);

    setParamValue(gain.gain, 0, now);

    lfo.connect(lfoDepth);
    lfoDepth.connect(oscMain.frequency);
    lfoDepth.connect(oscBody.frequency);

    oscMain.connect(filter);
    oscBody.connect(bodyMix);
    bodyMix.connect(filter);
    filter.connect(gain);
    gain.connect(inputBus);

    safeCall(() => oscMain.start(now));
    safeCall(() => oscBody.start(now));
    safeCall(() => lfo.start(now));

    siren = { oscMain, oscBody, bodyMix, lfo, lfoDepth, filter, gain };
  }

  function applyMasterGain(immediate = false) {
    if (!ctx || !masterGain) return;
    const now = getNow(ctx);
    const target = enabled && !paused && !disposed ? MASTER_GAIN_LEVEL : 0;
    if (immediate) {
      if (typeof masterGain.gain.cancelScheduledValues === 'function') {
        safeCall(() => masterGain.gain.cancelScheduledValues(now));
      }
      setParamValue(masterGain.gain, target, now);
    } else {
      rampParamTarget(masterGain.gain, target, now, 0.02);
    }
  }

  function applyEngineParams(speedRatio, boosting) {
    if (!ctx || !engine) return;
    const now = getNow(ctx);

    if (!enabled || paused || disposed || !engineStarted) {
      rampParamTarget(engine.gain.gain, 0, now, 0.025);
      rampParamTarget(engine.lfoAmpGain.gain, 0, now, 0.02);
      return;
    }

    const r = clamp(toFinite(speedRatio, 0), 0, 1);
    const overRatio = clamp(toFinite(speedRatio, 0) - 1, 0, 0.4);
    const isBoost = Boolean(boosting);

    // 55 Hz idle chug -> 185 Hz cruising -> 240 Hz nitro boost
    const baseFreq = ENGINE_IDLE_HZ + (ENGINE_CRUISE_HZ - ENGINE_IDLE_HZ) * Math.pow(r, 0.92);
    const boostLift = isBoost ? (ENGINE_BOOST_HZ - ENGINE_CRUISE_HZ) * (0.45 + 0.55 * r) : 0;
    const targetFreq = Math.min(ENGINE_BOOST_HZ, baseFreq + overRatio * 45 + boostLift);

    // Subtle resonant lowpass opens with throttle & nitro boost
    const targetCutoff = 210 + r * 710 + (isBoost ? 560 : 0);
    const targetGain = 0.055 + r * 0.06 + (isBoost ? 0.03 : 0);

    // Chug pulse speeds up and smooths out at higher RPM
    const lfoHz = 7.5 + r * 14.5 + (isBoost ? 6 : 0);
    const lfoAmpDepth = 0.016 * (1 - r * 0.55);
    const lfoPitchDepth = 1.4 * (1 - r * 0.6);

    rampParamTarget(engine.oscSaw.frequency, targetFreq, now, 0.045);
    rampParamTarget(engine.oscTri.frequency, targetFreq * 0.996, now, 0.045);
    if (engine.oscTri.detune) {
      rampParamTarget(engine.oscTri.detune, isBoost ? 12 : 7, now, 0.05);
    }
    rampParamTarget(engine.filter.frequency, targetCutoff, now, 0.05);
    rampParamTarget(engine.gain.gain, targetGain, now, 0.05);
    rampParamTarget(engine.lfo.frequency, lfoHz, now, 0.06);
    rampParamTarget(engine.lfoAmpGain.gain, lfoAmpDepth, now, 0.05);
    rampParamTarget(engine.lfoPitchGain.gain, lfoPitchDepth, now, 0.05);
  }

  function applySirenParams(distanceNorm, active) {
    if (!ctx || !siren) return;
    const now = getNow(ctx);

    if (!enabled || paused || disposed || !active) {
      rampParamTarget(siren.gain.gain, 0, now, 0.045);
      return;
    }

    const dist = clamp(toFinite(distanceNorm, 1), 0, 1);
    const proximity = 1 - dist;
    // Perceptual distance rolloff: urgent up close (0), soft muffled far away (1)
    const targetGain = 0.008 + 0.152 * Math.pow(proximity, 1.5);
    const targetCutoff = 680 + 1420 * Math.pow(proximity, 1.2);
    const targetRate = 1.38 + proximity * 0.28;

    rampParamTarget(siren.filter.frequency, targetCutoff, now, 0.06);
    rampParamTarget(siren.lfo.frequency, targetRate, now, 0.08);
    rampParamTarget(siren.gain.gain, targetGain, now, 0.05);
  }

  function ensureContext() {
    if (disposed) return false;
    if (ctx) return true;

    const AudioCtx = resolveAudioContextCtor();
    if (!AudioCtx) return false;

    ctx = safeCall(() => new AudioCtx());
    if (!ctx) return false;

    masterGain = ctx.createGain();
    setParamValue(masterGain.gain, enabled && !paused ? MASTER_GAIN_LEVEL : 0, getNow(ctx));

    if (typeof ctx.createDynamicsCompressor === 'function') {
      compressor = ctx.createDynamicsCompressor();
      const now = getNow(ctx);
      setParamValue(compressor.threshold, -14, now);
      setParamValue(compressor.knee, 18, now);
      setParamValue(compressor.ratio, 8, now);
      setParamValue(compressor.attack, 0.004, now);
      setParamValue(compressor.release, 0.18, now);
      compressor.connect(masterGain);
      inputBus = compressor;
    } else {
      inputBus = masterGain;
    }

    masterGain.connect(ctx.destination);
    noiseBuffer = createNoiseBuffer(ctx);
    return true;
  }

  function unlock() {
    if (disposed) return false;
    if (!ensureContext()) return false;

    unlocked = true;
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      safeSwallowPromise(safeCall(() => ctx.resume()));
    }

    applyMasterGain(false);
    if (engineStarted) {
      createEngineVoice();
      applyEngineParams(lastSpeedRatio, lastBoosting);
    }
    if (lastSirenActive) {
      createSirenVoice();
      applySirenParams(lastSirenDistance, lastSirenActive);
    }
    return true;
  }

  function setEnabled(on) {
    if (disposed) return;
    enabled = Boolean(on);
    if (!ctx) return;

    applyMasterGain(false);
    applyEngineParams(lastSpeedRatio, lastBoosting);
    applySirenParams(lastSirenDistance, lastSirenActive);
  }

  function isEnabled() {
    return enabled;
  }

  function setPaused(nextPaused) {
    if (disposed) return;
    const willPause = Boolean(nextPaused);
    paused = willPause;
    if (!ctx) return;

    const now = getNow(ctx);
    if (paused) {
      // Immediately ramp down continuous voices and master bus
      rampParamTarget(masterGain?.gain, 0, now, 0.015);
      rampParamTarget(engine?.gain?.gain, 0, now, 0.012);
      rampParamTarget(engine?.lfoAmpGain?.gain, 0, now, 0.01);
      rampParamTarget(siren?.gain?.gain, 0, now, 0.012);
      if (typeof ctx.suspend === 'function' && ctx.state !== 'suspended' && ctx.state !== 'closed') {
        safeSwallowPromise(safeCall(() => ctx.suspend()));
      }
    } else {
      if (unlocked && typeof ctx.resume === 'function' && ctx.state === 'suspended') {
        safeSwallowPromise(safeCall(() => ctx.resume()));
      }
      applyMasterGain(false);
      applyEngineParams(lastSpeedRatio, lastBoosting);
      applySirenParams(lastSirenDistance, lastSirenActive);
    }
  }

  function updateEngine(speedRatio = 0, boosting = false) {
    if (disposed) return;
    lastSpeedRatio = toFinite(speedRatio, 0);
    lastBoosting = Boolean(boosting);
    engineStarted = true;

    if (!unlocked || !ctx) return;
    createEngineVoice();
    applyEngineParams(lastSpeedRatio, lastBoosting);
  }

  function playHornBlast(startTime, duration, peakGain) {
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    // Dual-tone desi motorcycle disc horn (~415 Hz + 523 Hz)
    oscA.type = 'sawtooth';
    setParamValue(oscA.frequency, 415, startTime);
    rampParamLinear(oscA.frequency, 409, startTime + duration);

    oscB.type = 'square';
    setParamValue(oscB.frequency, 523, startTime);
    rampParamLinear(oscB.frequency, 516, startTime + duration);

    // Brassy bandpass tames low mud and high piezo harshness
    filter.type = 'bandpass';
    setParamValue(filter.frequency, 920, startTime);
    setParamValue(filter.Q, 0.85, startTime);

    const endTime = startTime + duration;
    setParamValue(gain.gain, 0.0001, startTime);
    rampParamLinear(gain.gain, peakGain, startTime + 0.008);
    rampParamLinear(gain.gain, peakGain * 0.92, startTime + Math.max(0.02, duration - 0.026));
    rampParamExp(gain.gain, 0.0001, endTime);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(inputBus);

    safeCall(() => oscA.start(startTime));
    safeCall(() => oscB.start(startTime));
    safeCall(() => oscA.stop(endTime + 0.01));
    safeCall(() => oscB.stop(endTime + 0.01));

    trackSource(oscA, endTime + 0.01);
    trackSource(oscB, endTime + 0.01);
  }

  function playHorn() {
    if (!isAudible() || !canScheduleAudio()) return;
    const now = getNow(ctx);
    if (now >= lastHornTime && now - lastHornTime < HORN_COOLDOWN_SEC) return;
    lastHornTime = now;

    // Iconic Indian motorcycle "Peen-Peen!" double blast
    playHornBlast(now, 0.11, 0.22);
    playHornBlast(now + 0.175, 0.15, 0.25);
  }

  function playCrash(impactSpeed = 10) {
    if (!isAudible() || !canScheduleAudio()) return;
    const speed = toFinite(impactSpeed, 0);
    if (speed <= 0) return;

    const now = getNow(ctx);
    if (now >= lastCrashTime && now - lastCrashTime < CRASH_COOLDOWN_SEC) return;
    lastCrashTime = now;

    // Continuous scaling from soft scrape (low speed) to heavy boom (high speed)
    const intensity = clamp(speed / 28, 0.1, 1.0);

    // 1. Filtered white-noise crunch
    if (noiseBuffer && typeof ctx.createBufferSource === 'function') {
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      const cutoff = 650 + intensity * 2600;
      const q = 1.5 - intensity * 0.8;
      setParamValue(noiseFilter.frequency, cutoff, now);
      rampParamExp(noiseFilter.frequency, Math.max(240, cutoff * 0.45), now + 0.11 + intensity * 0.34);
      setParamValue(noiseFilter.Q, q, now);

      const noiseGain = ctx.createGain();
      const noiseDur = 0.11 + intensity * 0.34;
      const noisePeak = 0.06 + intensity * 0.3;
      setParamValue(noiseGain.gain, 0.0001, now);
      rampParamLinear(noiseGain.gain, noisePeak, now + 0.004);
      rampParamExp(noiseGain.gain, 0.0001, now + noiseDur);

      noise.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(inputBus);

      const offset = (now * 0.37) % 0.5;
      safeCall(() => noise.start(now, offset, noiseDur + 0.02));
      safeCall(() => noise.stop(now + noiseDur + 0.02));
      trackSource(noise, now + noiseDur + 0.02);
    }

    // 2. Pitched low-end thud (110 Hz -> 36 Hz)
    const thudOsc = ctx.createOscillator();
    const thudGain = ctx.createGain();
    const thudDur = 0.12 + intensity * 0.2;
    const thudPeak = 0.08 + intensity * 0.34;

    thudOsc.type = 'sine';
    setParamValue(thudOsc.frequency, 110, now);
    rampParamExp(thudOsc.frequency, 36, now + thudDur);

    setParamValue(thudGain.gain, 0.0001, now);
    rampParamLinear(thudGain.gain, thudPeak, now + 0.005);
    rampParamExp(thudGain.gain, 0.0001, now + thudDur);

    thudOsc.connect(thudGain);
    thudGain.connect(inputBus);

    safeCall(() => thudOsc.start(now));
    safeCall(() => thudOsc.stop(now + thudDur + 0.02));
    trackSource(thudOsc, now + thudDur + 0.02);

    // 3. Subtle metallic fender/barricade clang on harder hits
    if (intensity >= 0.45) {
      const clangOsc = ctx.createOscillator();
      const clangFilter = ctx.createBiquadFilter();
      const clangGain = ctx.createGain();
      const clangDur = 0.16 + (intensity - 0.45) * 0.22;
      const clangPeak = 0.04 + (intensity - 0.45) * 0.14;

      clangOsc.type = 'square';
      setParamValue(clangOsc.frequency, 580 + intensity * 140, now);
      rampParamExp(clangOsc.frequency, 240, now + clangDur);

      clangFilter.type = 'bandpass';
      setParamValue(clangFilter.frequency, 1600 + intensity * 700, now);
      setParamValue(clangFilter.Q, 3.0, now);

      setParamValue(clangGain.gain, 0.0001, now);
      rampParamLinear(clangGain.gain, clangPeak, now + 0.003);
      rampParamExp(clangGain.gain, 0.0001, now + clangDur);

      clangOsc.connect(clangFilter);
      clangFilter.connect(clangGain);
      clangGain.connect(inputBus);

      safeCall(() => clangOsc.start(now));
      safeCall(() => clangOsc.stop(now + clangDur + 0.02));
      trackSource(clangOsc, now + clangDur + 0.02);
    }
  }

  function setSiren(distanceNorm = 1, active = false) {
    if (disposed) return;
    lastSirenDistance = clamp(toFinite(distanceNorm, 1), 0, 1);
    lastSirenActive = Boolean(active);

    if (!unlocked || !ctx) return;
    if (lastSirenActive) {
      createSirenVoice();
    }
    applySirenParams(lastSirenDistance, lastSirenActive);
  }

  function playTone({
    freq,
    endFreq = null,
    type = 'triangle',
    start,
    duration,
    gainPeak = 0.16,
    attack = 0.008,
    filterHz = null,
  }) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const endTime = start + duration;

    osc.type = type;
    setParamValue(osc.frequency, freq, start);
    if (endFreq !== null) {
      rampParamExp(osc.frequency, endFreq, endTime);
    }

    setParamValue(gain.gain, 0.0001, start);
    rampParamLinear(gain.gain, gainPeak, start + Math.min(attack, duration * 0.4));
    rampParamExp(gain.gain, 0.0001, endTime);

    if (filterHz !== null) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      setParamValue(filter.frequency, filterHz, start);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }
    gain.connect(inputBus);

    safeCall(() => osc.start(start));
    safeCall(() => osc.stop(endTime + 0.015));
    trackSource(osc, endTime + 0.015);
  }

  function playChime(type) {
    if (!isAudible() || !canScheduleAudio()) return;
    const now = getNow(ctx);

    switch (type) {
      case 'countdown':
        playTone({ freq: 523.25, type: 'triangle', start: now, duration: 0.12, gainPeak: 0.16 });
        break;

      case 'go':
        playTone({ freq: 523.25, type: 'triangle', start: now, duration: 0.16, gainPeak: 0.15 });
        playTone({ freq: 659.25, type: 'triangle', start: now + 0.04, duration: 0.2, gainPeak: 0.15 });
        playTone({ freq: 783.99, type: 'triangle', start: now + 0.08, duration: 0.24, gainPeak: 0.14 });
        playTone({ freq: 1046.5, type: 'sine', start: now + 0.11, duration: 0.3, gainPeak: 0.16 });
        break;

      case 'shortcut':
        playTone({ freq: 587.33, type: 'triangle', start: now, duration: 0.1, gainPeak: 0.14 });
        playTone({ freq: 739.99, type: 'triangle', start: now + 0.055, duration: 0.11, gainPeak: 0.14 });
        playTone({ freq: 880.0, type: 'triangle', start: now + 0.11, duration: 0.14, gainPeak: 0.15 });
        playTone({ freq: 1174.66, type: 'sine', start: now + 0.165, duration: 0.24, gainPeak: 0.16 });
        break;

      case 'delivery':
        playTone({ freq: 523.25, type: 'triangle', start: now, duration: 0.18, gainPeak: 0.15 });
        playTone({ freq: 659.25, type: 'triangle', start: now + 0.09, duration: 0.2, gainPeak: 0.16 });
        playTone({ freq: 783.99, type: 'triangle', start: now + 0.18, duration: 0.26, gainPeak: 0.17 });
        playTone({ freq: 1046.5, type: 'sine', start: now + 0.27, duration: 0.42, gainPeak: 0.18 });
        playTone({ freq: 783.99, type: 'sine', start: now + 0.27, duration: 0.38, gainPeak: 0.09 });
        break;

      case 'coin':
        playTone({ freq: 987.77, type: 'sine', start: now, duration: 0.09, gainPeak: 0.13, attack: 0.004 });
        playTone({ freq: 1318.51, type: 'sine', start: now + 0.055, duration: 0.17, gainPeak: 0.14, attack: 0.004 });
        break;

      case 'near_miss':
        playTone({ freq: 440, endFreq: 880, type: 'triangle', start: now, duration: 0.12, gainPeak: 0.11, attack: 0.005 });
        playTone({ freq: 1174.66, type: 'sine', start: now + 0.04, duration: 0.11, gainPeak: 0.09, attack: 0.004 });
        break;

      case 'button':
        playTone({ freq: 660, endFreq: 480, type: 'sine', start: now, duration: 0.045, gainPeak: 0.09, attack: 0.003 });
        break;

      case 'level_up':
        playTone({ freq: 392.0, type: 'triangle', start: now, duration: 0.12, gainPeak: 0.14 });
        playTone({ freq: 493.88, type: 'triangle', start: now + 0.08, duration: 0.14, gainPeak: 0.15 });
        playTone({ freq: 587.33, type: 'triangle', start: now + 0.16, duration: 0.16, gainPeak: 0.15 });
        playTone({ freq: 783.99, type: 'triangle', start: now + 0.24, duration: 0.24, gainPeak: 0.16 });
        playTone({ freq: 987.77, type: 'sine', start: now + 0.34, duration: 0.38, gainPeak: 0.17 });
        break;

      case 'shift_over':
        playTone({ freq: 392.0, type: 'triangle', start: now, duration: 0.24, gainPeak: 0.15, filterHz: 1400 });
        playTone({ freq: 329.63, type: 'triangle', start: now + 0.16, duration: 0.26, gainPeak: 0.14, filterHz: 1100 });
        playTone({ freq: 261.63, type: 'triangle', start: now + 0.32, duration: 0.44, gainPeak: 0.15, filterHz: 900 });
        break;

      default:
        break;
    }
  }

  function playChallan() {
    if (!isAudible() || !canScheduleAudio()) return;
    const now = getNow(ctx);

    // 1. Authoritative rubber-stamp thump (low wood/pad thud + crisp slap)
    playTone({
      freq: 165,
      endFreq: 48,
      type: 'triangle',
      start: now,
      duration: 0.095,
      gainPeak: 0.36,
      attack: 0.003,
    });

    if (noiseBuffer && typeof ctx.createBufferSource === 'function') {
      const slap = ctx.createBufferSource();
      slap.buffer = noiseBuffer;
      const slapFilter = ctx.createBiquadFilter();
      slapFilter.type = 'bandpass';
      setParamValue(slapFilter.frequency, 1400, now);
      setParamValue(slapFilter.Q, 1.2, now);
      const slapGain = ctx.createGain();
      setParamValue(slapGain.gain, 0.0001, now);
      rampParamLinear(slapGain.gain, 0.24, now + 0.003);
      rampParamExp(slapGain.gain, 0.0001, now + 0.07);

      slap.connect(slapFilter);
      slapFilter.connect(slapGain);
      slapGain.connect(inputBus);
      safeCall(() => slap.start(now, 0.1, 0.08));
      safeCall(() => slap.stop(now + 0.08));
      trackSource(slap, now + 0.08);
    }

    // 2. Comedic descending two-note wah/penalty sting
    const stingNotes = [
      { start: now + 0.14, freq: 349.23, endFreq: 329.63, duration: 0.21, cutoffStart: 1100, cutoffEnd: 520, peak: 0.18 },
      { start: now + 0.36, freq: 277.18, endFreq: 246.94, duration: 0.34, cutoffStart: 900, cutoffEnd: 320, peak: 0.19 },
    ];

    for (const note of stingNotes) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      const endTime = note.start + note.duration;

      osc.type = 'sawtooth';
      setParamValue(osc.frequency, note.freq, note.start);
      rampParamExp(osc.frequency, note.endFreq, endTime);

      filter.type = 'lowpass';
      setParamValue(filter.frequency, note.cutoffStart, note.start);
      rampParamExp(filter.frequency, note.cutoffEnd, endTime);
      setParamValue(filter.Q, 2.4, note.start);

      setParamValue(gain.gain, 0.0001, note.start);
      rampParamLinear(gain.gain, note.peak, note.start + 0.014);
      rampParamExp(gain.gain, 0.0001, endTime);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(inputBus);

      safeCall(() => osc.start(note.start));
      safeCall(() => osc.stop(endTime + 0.02));
      trackSource(osc, endTime + 0.02);
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    unlocked = false;

    for (const tid of timers) {
      if (typeof clearTimeout === 'function') {
        clearTimeout(tid);
      }
    }
    timers.clear();

    for (const src of activeSources) {
      stopAndDisconnect(src);
    }
    activeSources.clear();

    if (engine) {
      stopAndDisconnect(engine.oscSaw);
      stopAndDisconnect(engine.oscTri);
      stopAndDisconnect(engine.lfo);
      safeCall(() => engine.lfoAmpGain?.disconnect());
      safeCall(() => engine.lfoPitchGain?.disconnect());
      safeCall(() => engine.triMix?.disconnect());
      safeCall(() => engine.filter?.disconnect());
      safeCall(() => engine.gain?.disconnect());
      engine = null;
    }

    if (siren) {
      stopAndDisconnect(siren.oscMain);
      stopAndDisconnect(siren.oscBody);
      stopAndDisconnect(siren.lfo);
      safeCall(() => siren.bodyMix?.disconnect());
      safeCall(() => siren.lfoDepth?.disconnect());
      safeCall(() => siren.filter?.disconnect());
      safeCall(() => siren.gain?.disconnect());
      siren = null;
    }

    safeCall(() => compressor?.disconnect());
    safeCall(() => masterGain?.disconnect());

    const contextToClose = ctx;
    ctx = null;
    inputBus = null;
    compressor = null;
    masterGain = null;
    noiseBuffer = null;

    if (contextToClose && typeof contextToClose.close === 'function' && contextToClose.state !== 'closed') {
      safeSwallowPromise(safeCall(() => contextToClose.close()));
    }
  }

  return {
    unlock,
    setEnabled,
    isEnabled,
    setPaused,
    updateEngine,
    playHorn,
    playCrash,
    setSiren,
    playChime,
    playChallan,
    dispose,
  };
}
