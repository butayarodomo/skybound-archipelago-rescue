// Pure Web Audio API synthesis engine (offline, lazy gesture unlock)
export function createAudioEngine() {
  let ctx = null, masterGain = null, engineGain = null, engineOscA = null, engineOscB = null, engineFilter = null;
  let windGain = null, windFilter = null, windSource = null;
  let volume = 0.75, muted = false, initialized = false, warnCooldown = 0;

  function applyMasterGain() {
    if (!masterGain || !ctx) return;
    masterGain.gain.setTargetAtTime(muted ? 0 : Math.max(0, Math.min(1, volume)), ctx.currentTime, 0.03);
  }

  function createNoiseBuffer(audioCtx) {
    const len = audioCtx.sampleRate * 2;
    const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.08 * (Math.random() * 2 - 1)) / 1.08;
      data[i] = last * 2.2;
    }
    return buf;
  }

  function ensureGraph() {
    if (initialized) return Boolean(ctx);
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    try {
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : volume;
      masterGain.connect(ctx.destination);

      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 220;
      engineFilter.Q.value = 1.6;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOscA = ctx.createOscillator();
      engineOscA.type = 'sawtooth';
      engineOscA.frequency.value = 48;
      engineOscB = ctx.createOscillator();
      engineOscB.type = 'triangle';
      engineOscB.frequency.value = 96;
      engineOscA.connect(engineFilter);
      engineOscB.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(masterGain);
      engineOscA.start();
      engineOscB.start();

      windSource = ctx.createBufferSource();
      windSource.buffer = createNoiseBuffer(ctx);
      windSource.loop = true;
      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 420;
      windFilter.Q.value = 0.9;
      windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(masterGain);
      windSource.start();
      initialized = true;
      return true;
    } catch {
      ctx = null;
      return false;
    }
  }

  function initOnGesture() {
    if (!ensureGraph() || !ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    applyMasterGain();
  }

  function tone(freq, duration, type = 'sine', gainPeak = 0.14, delay = 0, endFreq = null) {
    if (!ctx || !masterGain || ctx.state !== 'running') return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainPeak, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  function playStartup() {
    initOnGesture();
    if (!ctx) return;
    tone(72, 0.11, 'sawtooth', 0.08, 0.0, 58);
    tone(74, 0.11, 'sawtooth', 0.08, 0.16, 60);
    tone(52, 0.42, 'triangle', 0.14, 0.32, 138);
  }

  function update(state, dt) {
    if (!initialized || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const rpm = state.engineOn ? Math.max(0.08, state.engineRpm || 0) : 0;
    const thr = state.throttle || 0;
    const spd = Math.max(0, state.airspeedMs || 0);
    const baseFreq = 36 + rpm * 74 + thr * 18;
    engineOscA.frequency.setTargetAtTime(baseFreq, now, 0.06);
    engineOscB.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.06);
    engineFilter.frequency.setTargetAtTime(160 + rpm * 460 + thr * 240, now, 0.08);
    engineGain.gain.setTargetAtTime(state.engineOn ? 0.045 + rpm * 0.11 : 0, now, 0.08);

    const windNorm = Math.min(1, spd / 110);
    windFilter.frequency.setTargetAtTime(280 + windNorm * 1100, now, 0.1);
    windGain.gain.setTargetAtTime(windNorm * windNorm * 0.13, now, 0.1);

    warnCooldown = Math.max(0, warnCooldown - (dt || 0.016));
    if (!state.onGround && !state.crashed && (state.stalled || state.terrainWarning) && warnCooldown <= 0) {
      tone(state.stalled ? 880 : 620, 0.12, 'triangle', 0.07, 0, state.stalled ? 780 : 540);
      warnCooldown = state.stalled ? 0.55 : 0.85;
    }
  }

  function playUiClick() { initOnGesture(); tone(660, 0.045, 'sine', 0.07, 0, 480); }
  function playCheckpoint() { initOnGesture(); tone(587.33, 0.11, 'triangle', 0.12, 0.0); tone(880.0, 0.18, 'sine', 0.13, 0.08); }
  function playLanding(hard) {
    initOnGesture();
    tone(hard ? 130 : 95, hard ? 0.24 : 0.16, 'triangle', hard ? 0.24 : 0.13, 0, 38);
    if (hard) tone(420, 0.09, 'sawtooth', 0.07, 0.03, 190);
  }
  function playComplete() {
    initOnGesture();
    tone(523.25, 0.2, 'triangle', 0.12, 0.0);
    tone(659.25, 0.22, 'triangle', 0.12, 0.1);
    tone(783.99, 0.28, 'sine', 0.14, 0.2);
    tone(1046.5, 0.42, 'sine', 0.14, 0.3);
  }
  function playFail() { initOnGesture(); tone(110, 0.36, 'sawtooth', 0.22, 0.0, 32); tone(310, 0.26, 'triangle', 0.12, 0.08, 145); }
  function setVolume(v) { volume = Math.max(0, Math.min(1, Number(v) || 0)); applyMasterGain(); }
  function setMuted(m) { muted = Boolean(m); applyMasterGain(); }
  function dispose() {
    try { engineOscA?.stop(); engineOscB?.stop(); windSource?.stop(); ctx?.close(); } catch {}
    ctx = null; initialized = false;
  }

  return { initOnGesture, playStartup, update, playUiClick, playCheckpoint, playLanding, playComplete, playFail, setVolume, setMuted, dispose };
}
