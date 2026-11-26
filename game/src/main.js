import * as THREE from '../vendor/three.module.min.js';
import { MODES, GRAPHICS_PRESETS, AIRCRAFT_SPECS, MISSION_DEFS } from './config.js';
import { createFlightState, resetFlightState, stepFlightPhysics } from './physics.js';
import { createInputController } from './input.js';
import { createWorld } from './world.js';
import { createAircraft } from './aircraft.js';
import { createCameraController } from './camera.js';
import { createMissionManager } from './missions.js';
import { createAudioEngine } from './audio.js';
import { createHudController, saveSettings } from './hud.js';

const KNOTS_PER_MS = 1.94384;
const SHOT_PRESETS = {
  hero: { mode: MODES.RESCUE, cam: 'chase', time: 28, pose: { x: -65, y: 185, z: 95, headingDeg: 8, pitchDeg: 3.5, rollDeg: -10, speed: 68, throttle: 0.76, gearDown: false } },
  cockpit: { mode: MODES.RINGS, cam: 'cockpit', time: 44, pose: { x: -120, y: 182, z: 590, headingDeg: 7, pitchDeg: -1.5, rollDeg: 6, speed: 66, throttle: 0.72, gearDown: false } },
  rescue: { mode: MODES.RESCUE, cam: 'chase', time: 118, passCount: 3, pose: { x: 920, y: 232, z: -1835, headingDeg: 108, pitchDeg: -2.0, rollDeg: 8, speed: 70, throttle: 0.78, gearDown: false } },
  landing: { mode: MODES.LANDING, cam: 'chase', time: 92, passCount: 2, vsiMs: -2.7, pose: { x: 0, y: 68, z: 780, headingDeg: 0, pitchDeg: -3.2, rollDeg: 0, speed: 48, throttle: 0.36, gearDown: true } },
};

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl')));
  } catch { return false; }
}

function setPose(state, { x, y, z, headingDeg = 0, pitchDeg = 0, rollDeg = 0, speed = 64, throttle = 0.68, gearDown = false }) {
  const euler = new THREE.Euler(THREE.MathUtils.degToRad(pitchDeg), THREE.MathUtils.degToRad(-headingDeg), THREE.MathUtils.degToRad(-rollDeg), 'YXZ');
  state.position.set(x, y, z);
  state.quaternion.setFromEuler(euler);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(state.quaternion).normalize();
  state.velocity.copy(fwd).multiplyScalar(speed);
  state.angularVelocity.set(0, 0, 0);
  state.airspeedMs = speed;
  state.airspeedKnots = speed * KNOTS_PER_MS;
  state.altitudeM = y;
  state.headingDeg = ((headingDeg % 360) + 360) % 360;
  state.pitchDeg = pitchDeg;
  state.rollDeg = rollDeg;
  state.vsiMs = state.velocity.y;
  state.throttle = throttle;
  state.gearDown = gearDown;
  state.gearDeploy = gearDown ? 1 : 0;
  state.engineOn = true;
  state.engineRpm = 0.25 + throttle * 0.75;
  state.onGround = state.onRunway = state.inWater = state.crashed = false;
}

function bootstrap() {
  const canvas = document.getElementById('game-canvas');
  const audio = createAudioEngine();
  let screenState = 'menu', currentMode = MODES.RESCUE, elapsed = 0;
  let pendingResultTimer = -1, pendingOutcome = null, lastFrameTime = performance.now();
  let renderer, scene, camera, world, aircraft, cameraCtrl, missionMgr, state, input;

  function toggleMute() {
    const s = hud.getSettings();
    s.muted = !s.muted;
    hud.syncSettings(s);
    saveSettings(s);
    audio.setMuted(s.muted);
    audio.playUiClick();
    if (screenState === 'playing') hud.setToast(s.muted ? 'AUDIO MUTED' : 'AUDIO ENABLED', 1200);
  }

  const hud = createHudController({
    onStartMode: (m) => { audio.playUiClick(); startMission(m); },
    onResume: () => { audio.playUiClick(); if (screenState === 'paused') { screenState = 'playing'; hud.setScreen('playing'); lastFrameTime = performance.now(); } },
    onRestart: () => { audio.playUiClick(); startMission(currentMode); },
    onMainMenu: () => { audio.playUiClick(); screenState = 'menu'; pendingResultTimer = -1; pendingOutcome = null; hud.setScreen('menu'); },
    onSettingsChange: (s) => applySettings(s),
    onCameraToggle: () => {
      if (!cameraCtrl || screenState !== 'playing') return;
      audio.playUiClick();
      const next = cameraCtrl.toggleMode();
      aircraft?.setCameraMode(next);
      hud.setToast(`CAMERA: ${next.toUpperCase()}`, 1400);
    },
    onMuteToggle: toggleMute,
  });

  if (!hasWebGL()) { hud.showWebglError('WebGL is disabled or unsupported in this browser. Enable WebGL to fly.'); return; }

  const settings = hud.getSettings();
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (err) {
    hud.showWebglError(`Unable to create WebGL context: ${err?.message || 'Unknown error'}`);
    return;
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.4, 22000);
  world = createWorld(scene, settings.quality);
  aircraft = createAircraft(scene);
  cameraCtrl = createCameraController(camera, aircraft);
  missionMgr = createMissionManager(scene, world);
  state = createFlightState(MODES.RESCUE);

  input = createInputController(canvas, {
    onGearToggle() {
      if (screenState !== 'playing' || state.crashed) return;
      state.gearDown = !state.gearDown;
      audio.playUiClick();
      hud.setToast(state.gearDown ? 'GEAR DOWN' : 'GEAR UP', 1400);
    },
    onCameraToggle() {
      if (screenState !== 'playing') return;
      const next = cameraCtrl.toggleMode();
      aircraft.setCameraMode(next);
      audio.playUiClick();
      hud.setToast(`CAMERA: ${next.toUpperCase()}`, 1400);
    },
    onReset() { if (screenState === 'playing' || screenState === 'paused') { audio.playUiClick(); startMission(currentMode); } },
    onPauseToggle() {
      if (screenState === 'playing') { screenState = 'paused'; hud.setScreen('paused'); input.reset(); audio.playUiClick(); }
      else if (screenState === 'paused') { screenState = 'playing'; hud.setScreen('playing'); lastFrameTime = performance.now(); audio.playUiClick(); }
    },
    onMuteToggle: toggleMute,
  });

  function applySettings(s) {
    const preset = GRAPHICS_PRESETS[s.quality] || GRAPHICS_PRESETS.high;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.pixelRatioCap));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    world.setQuality(s.quality);
    audio.setVolume(s.volume);
    audio.setMuted(s.muted);
    input.setMouseConfig({ enabled: Boolean(s.mouseEnabled), sensitivity: Number(s.mouseSensitivity) || 1.0 });
  }

  function handleResize() {
    const preset = GRAPHICS_PRESETS[hud.getSettings().quality] || GRAPHICS_PRESETS.high;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.pixelRatioCap));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  }

  window.addEventListener('resize', handleResize);
  const unlockAudio = () => audio.initOnGesture();
  window.addEventListener('pointerdown', unlockAudio, { once: true });
  window.addEventListener('keydown', unlockAudio, { once: true });
  applySettings(settings);
  handleResize();

  function startMission(mode) {
    currentMode = mode || MODES.FREE;
    pendingResultTimer = -1; pendingOutcome = null; elapsed = 0;
    resetFlightState(state, currentMode);
    missionMgr.startMode(currentMode);
    input.reset();

    const s = hud.getSettings();
    const camMode = s.defaultCamera === 'cockpit' ? 'cockpit' : 'chase';
    cameraCtrl.setMode(camMode, true);
    aircraft.setCameraMode(camMode);
    screenState = 'playing';
    hud.setScreen('playing');
    audio.playStartup();

    world.update(0.016, elapsed, state.position);
    aircraft.update(state, world.getTerrainHeight, 0.016, elapsed);
    cameraCtrl.update(state, world.getTerrainHeight, 0.016);
    missionMgr.update(state, 0.016, elapsed);
    hud.updateHud(state, missionMgr.getHudMissionData(state), cameraCtrl.mode, s);
    lastFrameTime = performance.now();
  }

  function stepSimulation(dt) {
    elapsed += dt;
    const prevOnGround = state.onGround, prevCrashed = state.crashed;
    stepFlightPhysics(state, input.getControls(dt), world.getTerrainHeight, world.getSurfaceType, dt);

    if (!prevOnGround && state.onGround && !state.crashed) {
      audio.playLanding(Math.abs(state.touchdownStats?.vsiMs ?? state.vsiMs) > 4.0);
      if (state.touchdownStats?.qualityLabel) hud.setToast(`TOUCHDOWN: ${state.touchdownStats.qualityLabel.toUpperCase()}`, 2200);
    }
    if (!prevCrashed && state.crashed) { audio.playFail(); pendingOutcome = 'fail'; pendingResultTimer = 0.95; }

    world.update(dt, elapsed, state.position);
    aircraft.update(state, world.getTerrainHeight, dt, elapsed);
    cameraCtrl.update(state, world.getTerrainHeight, dt);
    const missionData = missionMgr.update(state, dt, elapsed);
    const events = Array.isArray(missionData) ? missionData : missionData?.events;

    for (const ev of events || []) {
      if (ev === 'checkpoint') {
        audio.playCheckpoint();
        hud.setToast(`CHECKPOINT ${missionData.checkpointIndex}/${missionData.checkpointTotal}`, 1800);
      } else if (ev === 'complete') {
        audio.playComplete(); pendingOutcome = 'complete'; pendingResultTimer = 0.75;
      } else if (ev === 'fail' && pendingResultTimer < 0) {
        audio.playFail(); pendingOutcome = 'fail'; pendingResultTimer = 0.85;
      }
    }
    if (currentMode === MODES.LANDING && state.rolloutComplete && pendingResultTimer < 0) {
      audio.playComplete(); pendingOutcome = 'complete'; pendingResultTimer = 0.6;
    }

    audio.update(state, dt);
    hud.updateHud(state, missionData, cameraCtrl.mode, hud.getSettings());

    if (pendingResultTimer >= 0 && (pendingResultTimer -= dt) <= 0) {
      pendingResultTimer = -1;
      screenState = 'results';
      input.reset();
      const results = missionMgr.getResults(state);
      if (pendingOutcome === 'fail' && !results.crashed) results.crashed = true;
      hud.showResults(results, state);
    }
  }

  function stageDeterministicShot(shotName) {
    window.__shotReady = false;
    elapsed = 12.5;
    const cfg = SHOT_PRESETS[shotName];
    if (!cfg) { startMission(MODES.RESCUE); window.__shotReady = true; return; }

    currentMode = cfg.mode;
    resetFlightState(state, cfg.mode);
    missionMgr.startMode(cfg.mode);

    const targets = cfg.mode === MODES.RESCUE ? MISSION_DEFS.rescue.checkpoints : MISSION_DEFS.landing.gates;
    const count = cfg.passCount || 0;
    const perPassDt = count > 0 ? cfg.time / count : 0;
    for (let i = 0; i < count; i++) {
      state.position.set(targets[i].x, targets[i].y, targets[i].z);
      missionMgr.update(state, perPassDt, 5 + i * 10);
    }

    setPose(state, cfg.pose);
    if (typeof cfg.vsiMs === 'number') state.vsiMs = cfg.vsiMs;
    if (count === 0) missionMgr.update(state, cfg.time, elapsed);

    state.flightTime = cfg.time;
    state.aglM = Math.max(0, state.position.y - world.getTerrainHeight(state.position.x, state.position.z));
    state.maxAltitudeM = Math.max(state.altitudeM, AIRCRAFT_SPECS.gearHeight);
    cameraCtrl.setMode(cfg.cam, true);
    aircraft.setCameraMode(cfg.cam);
    screenState = 'playing';
    hud.setScreen('playing');

    let frameCount = 0;
    function renderShotFrame() {
      elapsed += 0.016;
      world.update(0.016, elapsed, state.position);
      aircraft.update(state, world.getTerrainHeight, 0.016, elapsed);
      cameraCtrl.setMode(cameraCtrl.mode, true);
      cameraCtrl.update(state, world.getTerrainHeight, 0.016);
      missionMgr.update(state, 0.016, elapsed);
      hud.updateHud(state, missionMgr.getHudMissionData(state), cameraCtrl.mode, hud.getSettings());
      renderer.render(scene, camera);
      if (++frameCount < 2) requestAnimationFrame(renderShotFrame);
      else window.__shotReady = true;
    }
    requestAnimationFrame(renderShotFrame);
  }

  const shot = new URLSearchParams(window.location.search).get('shot');
  if (shot) { stageDeterministicShot(shot); return; }

  resetFlightState(state, MODES.RESCUE);
  missionMgr.startMode(MODES.RESCUE);
  hud.setScreen('menu');

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;
    if (screenState === 'playing') {
      stepSimulation(dt);
    } else if (screenState === 'menu') {
      elapsed += dt;
      const a = elapsed * 0.06;
      setPose(state, { x: -140 + Math.sin(a) * 260, y: 220, z: 580 + Math.cos(a) * 180, headingDeg: 14 - THREE.MathUtils.radToDeg(a) * 0.4, pitchDeg: 0, rollDeg: -8, speed: 62, throttle: 0.65, gearDown: false });
      world.update(dt, elapsed, state.position);
      aircraft.update(state, world.getTerrainHeight, dt, elapsed);
      cameraCtrl.setMode('chase', true);
      cameraCtrl.update(state, world.getTerrainHeight, dt);
    }
    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);
}

bootstrap();
