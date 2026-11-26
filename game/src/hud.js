import { DEFAULT_SETTINGS, MODES } from './config.js';

const STORAGE_KEY = 'skybound_archipelago_settings_v1';
const MODE_LABELS = { [MODES.FREE]: 'FREE FLIGHT', [MODES.RESCUE]: 'RESCUE SAR', [MODES.LANDING]: 'LANDING', [MODES.RINGS]: 'RING COURSE' };
const CARDINALS = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };

const normDeg = (d) => ((Math.round(d) % 360) + 360) % 360;
const wrapDeltaDeg = (target, current) => ((target - current + 540) % 360) - 180;
const formatTime = (sec) => {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
const formatDist = (m) => (!Number.isFinite(m) ? '--' : m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);

export function loadSavedSettings() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const p = JSON.parse(raw);
    return {
      ...DEFAULT_SETTINGS,
      ...p,
      volume: Math.max(0, Math.min(1, Number(p.volume ?? DEFAULT_SETTINGS.volume))),
      mouseSensitivity: Math.max(0.4, Math.min(2.0, Number(p.mouseSensitivity ?? DEFAULT_SETTINGS.mouseSensitivity))),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch {}
}

export function createHudController(callbacks = {}) {
  const $ = (id) => document.getElementById(id);
  const hudEl = $('hud'), menuEl = $('screen-menu'), pauseEl = $('screen-pause'), resultsEl = $('screen-results'), webglErrEl = $('screen-webgl-error');
  const settingsModal = $('modal-settings'), controlsModal = $('modal-controls'), creditsModal = $('modal-credits');

  const els = {
    modeBadge: $('hud-mode-badge'), timer: $('hud-timer'), score: $('hud-score'), objective: $('hud-objective'),
    progress: $('hud-progress'), wpBrg: $('hud-wp-brg'), wpDist: $('hud-wp-dist'), compassTape: $('compass-tape'),
    hdg: $('hud-hdg'), camMode: $('hud-cam-mode'), muteLabel: $('hud-mute-label'),
    gear: $('hud-gear'), eng: $('hud-eng'), rpm: $('hud-rpm'), fuel: $('hud-fuel'),
    adiHorizon: $('adi-horizon'), spdKts: $('hud-spd-kts'), spdMs: $('hud-spd-ms'), altM: $('hud-alt-m'), altFt: $('hud-alt-ft'),
    thrBar: $('hud-thr-bar'), thrVal: $('hud-thr-val'), vsiBar: $('hud-vsi-bar'), vsiVal: $('hud-vsi-val'),
    agl: $('hud-agl'), brakeBadge: $('hud-brake-badge'),
    alertStall: $('alert-stall'), alertTerrain: $('alert-terrain'), alertGear: $('alert-gear'), toast: $('hud-toast'),
    resKicker: $('res-kicker'), resTitle: $('res-title'), resSubtitle: $('res-subtitle'),
    resTime: $('res-time'), resAlt: $('res-alt'), resSpd: $('res-spd'), resCp: $('res-cp'),
    resLandingRow: $('res-landing-row'), resLanding: $('res-landing'), resScore: $('res-score'),
    setQuality: $('set-quality'), setVolume: $('set-volume'), setVolumeVal: $('set-volume-val'), setMuteBtn: $('set-mute-btn'),
    setMouse: $('set-mouse'), setSens: $('set-sens'), setSensVal: $('set-sens-val'), setCamera: $('set-camera'),
    webglMsg: $('webgl-error-msg'),
  };

  let currentSettings = loadSavedSettings();
  let toastTimer = null;
  let lastCompassKey = '';

  function syncSettingsUI(s) {
    currentSettings = { ...s };
    els.setQuality.value = s.quality;
    els.setVolume.value = String(Math.round(s.volume * 100));
    els.setVolumeVal.textContent = `${Math.round(s.volume * 100)}%`;
    els.setMuteBtn.textContent = s.muted ? 'Muted' : 'Sound On';
    els.setMouse.checked = Boolean(s.mouseEnabled);
    els.setSens.value = String(s.mouseSensitivity.toFixed(1));
    els.setSensVal.textContent = `${s.mouseSensitivity.toFixed(1)}x`;
    els.setCamera.value = s.defaultCamera;
    els.muteLabel.textContent = s.muted ? 'MUTED' : 'SND ON';
  }

  function updateSettingsPatch(patch) {
    currentSettings = { ...currentSettings, ...patch };
    saveSettings(currentSettings);
    syncSettingsUI(currentSettings);
    callbacks.onSettingsChange?.(currentSettings);
  }

  function openSubpanel(name) {
    settingsModal.classList.toggle('hidden', name !== 'settings');
    controlsModal.classList.toggle('hidden', name !== 'controls');
    creditsModal.classList.toggle('hidden', name !== 'credits');
  }

  function setScreen(screen) {
    hudEl.classList.toggle('hidden', screen !== 'playing');
    menuEl.classList.toggle('hidden', screen !== 'menu');
    pauseEl.classList.toggle('hidden', screen !== 'paused');
    resultsEl.classList.toggle('hidden', screen !== 'results');
    webglErrEl.classList.toggle('hidden', screen !== 'webgl-error');
    if (screen !== 'menu' && screen !== 'paused') openSubpanel(null);
  }

  function setToast(text, durationMs = 2200) {
    if (!text) { els.toast.classList.add('hidden'); return; }
    els.toast.textContent = text;
    els.toast.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add('hidden'), durationMs);
  }

  function renderCompassTape(hdgDeg, wpBearingDeg) {
    const key = `${Math.round(hdgDeg * 2) / 2}_${wpBearingDeg === null ? 'n' : Math.round(wpBearingDeg)}`;
    if (key === lastCompassKey) return;
    lastCompassKey = key;

    const svgNS = 'http://www.w3.org/2000/svg';
    const frag = document.createDocumentFragment();
    const baseDeg = Math.floor(hdgDeg / 5) * 5;
    for (let offset = -55; offset <= 55; offset += 5) {
      const tickDeg = baseDeg + offset;
      const x = 140 + wrapDeltaDeg(tickDeg, hdgDeg) * 2.6;
      if (x < 4 || x > 276) continue;
      const d360 = normDeg(tickDeg);
      const isMajor = d360 % 15 === 0;
      const line = document.createElementNS(svgNS, 'line');
      line.setAttribute('x1', x.toFixed(1)); line.setAttribute('x2', x.toFixed(1));
      line.setAttribute('y1', isMajor ? '24' : '29'); line.setAttribute('y2', '37');
      line.setAttribute('stroke', isMajor ? '#e2e8f0' : '#64748b');
      line.setAttribute('stroke-width', isMajor ? '1.5' : '1');
      frag.appendChild(line);

      if (d360 % 30 === 0 || CARDINALS[d360]) {
        const text = document.createElementNS(svgNS, 'text');
        text.setAttribute('x', x.toFixed(1)); text.setAttribute('y', '18'); text.setAttribute('text-anchor', 'middle');
        text.setAttribute('font-size', CARDINALS[d360] ? '11' : '10');
        text.setAttribute('font-weight', CARDINALS[d360] ? '700' : '500');
        text.setAttribute('font-family', 'ui-monospace, monospace');
        text.setAttribute('fill', CARDINALS[d360] ? '#38bdf8' : '#cbd5e1');
        text.textContent = CARDINALS[d360] || String(d360 / 10).padStart(2, '0');
        frag.appendChild(text);
      }
    }
    if (wpBearingDeg !== null && Number.isFinite(wpBearingDeg)) {
      const wx = Math.max(10, Math.min(270, 140 + wrapDeltaDeg(wpBearingDeg, hdgDeg) * 2.6));
      const bug = document.createElementNS(svgNS, 'polygon');
      bug.setAttribute('points', `${wx.toFixed(1)},3 ${wx - 5},10 ${wx + 5},10`);
      bug.setAttribute('fill', '#fbbf24');
      frag.appendChild(bug);
    }
    els.compassTape.replaceChildren(frag);
  }

  function updateHud(state, missionData, cameraMode, settings) {
    if (!state) return;
    const hdg = normDeg(state.headingDeg);
    const altM = Math.max(0, state.altitudeM || 0);
    const spdMs = Math.max(0, state.airspeedMs || 0);
    const vsi = state.vsiMs || 0;
    const thrPct = Math.round((state.throttle || 0) * 100);
    const fuelPct = Math.round(state.fuelPct ?? 100);
    const agl = Math.max(0, state.aglM || 0);

    els.hdg.textContent = `${String(hdg).padStart(3, '0')}°`;
    els.spdKts.textContent = String(Math.round(state.airspeedKnots || 0));
    els.spdMs.textContent = String(Math.round(spdMs));
    els.altM.textContent = String(Math.round(altM));
    els.altFt.textContent = String(Math.round(altM * 3.28084));
    els.agl.textContent = `${Math.round(agl)} m`;
    els.thrBar.style.width = `${Math.max(0, Math.min(100, thrPct))}%`;
    els.thrVal.textContent = `${thrPct}%`;

    const vsiNorm = Math.max(-1, Math.min(1, vsi / 18));
    if (vsiNorm >= 0) {
      els.vsiBar.style.left = '50%';
      els.vsiBar.style.width = `${(vsiNorm * 50).toFixed(1)}%`;
      els.vsiBar.style.background = '#34d399';
    } else {
      const w = Math.abs(vsiNorm) * 50;
      els.vsiBar.style.left = `${(50 - w).toFixed(1)}%`;
      els.vsiBar.style.width = `${w.toFixed(1)}%`;
      els.vsiBar.style.background = vsi < -7 ? '#f87171' : '#fbbf24';
    }
    els.vsiVal.textContent = `${vsi >= 0 ? '+' : ''}${vsi.toFixed(1)}`;

    const pitchPx = Math.max(-42, Math.min(42, (state.pitchDeg || 0) * 1.8));
    els.adiHorizon.setAttribute('transform', `translate(0 ${pitchPx.toFixed(1)}) rotate(${(-(state.rollDeg || 0)).toFixed(1)} 60 60)`);

    els.gear.textContent = state.gearDown ? 'DOWN' : 'UP';
    els.gear.className = `val ${state.gearDown ? 'status-ok' : 'status-warn'}`;
    els.eng.textContent = state.engineOn ? 'RUN' : 'OFF';
    els.eng.className = `val ${state.engineOn ? 'status-ok' : 'status-danger'}`;
    els.rpm.textContent = `${Math.round((state.engineRpm || 0) * 100)}%`;
    els.fuel.textContent = `${fuelPct}%`;
    els.fuel.className = `val ${fuelPct < 20 ? 'status-danger' : 'status-ok'}`;

    els.camMode.textContent = cameraMode === 'cockpit' ? 'COCKPIT' : 'CHASE';
    els.muteLabel.textContent = settings?.muted ? 'MUTED' : 'SND ON';
    els.brakeBadge.classList.toggle('hidden', !state.airbrake);

    els.alertStall.classList.toggle('hidden', !state.stalled || state.onGround);
    els.alertTerrain.classList.toggle('hidden', !state.terrainWarning || state.onGround);
    els.alertGear.classList.toggle('hidden', !(!state.gearDown && !state.onGround && agl < 45 && spdMs < 58));

    const m = missionData || {};
    const mode = m.mode || MODES.FREE;
    els.modeBadge.textContent = MODE_LABELS[mode] || String(mode).toUpperCase();
    els.timer.textContent = formatTime(m.elapsedTime ?? state.flightTime ?? 0);
    els.score.textContent = `${Math.round(m.score || 0).toLocaleString()} PTS`;
    els.objective.textContent = m.objectiveLabel || 'Free Archipelago Flight';
    els.progress.textContent = m.checkpointTotal > 0 ? `${m.checkpointIndex || 0}/${m.checkpointTotal}` : '--';

    const wpBrg = Number.isFinite(m.targetBearingDeg) ? normDeg(m.targetBearingDeg) : null;
    els.wpBrg.textContent = wpBrg !== null ? `${String(wpBrg).padStart(3, '0')}°` : '---';
    els.wpDist.textContent = formatDist(m.targetDistanceM);
    renderCompassTape(hdg, wpBrg);
  }

  function showResults(results, state) {
    const r = results || {};
    const crashed = Boolean(r.crashed || state?.crashed);
    const landed = Boolean(r.landed || state?.landedSafely);
    els.resKicker.textContent = crashed ? 'INCIDENT REPORT' : 'MISSION DEBRIEF';
    els.resTitle.textContent = r.title || (crashed ? 'Aircraft Lost' : landed ? 'Touchdown Confirmed' : 'Mission Complete');
    els.resSubtitle.textContent = r.reason || r.summary || (crashed ? state?.crashReason || 'Impact with terrain or water.' : 'Flight objectives evaluated.');

    const avgSpdMs = r.avgSpeedMs ?? (state?.speedSamples > 0 ? state.speedSum / state.speedSamples : state?.airspeedMs || 0);
    const cpTotal = r.checkpointTotal ?? r.checkpointsTotal ?? 0;
    els.resTime.textContent = formatTime(r.flightTime ?? state?.flightTime ?? 0);
    els.resAlt.textContent = `${Math.round(r.maxAltitudeM ?? state?.maxAltitudeM ?? 0)} m`;
    els.resSpd.textContent = `${Math.round(avgSpdMs * 1.94384)} kt`;
    els.resCp.textContent = cpTotal > 0 ? `${r.checkpointsCompleted ?? 0}/${cpTotal}` : 'Free';

    const landingQuality = r.landingQuality || state?.touchdownStats?.qualityLabel;
    els.resLandingRow.classList.toggle('hidden', !landingQuality);
    if (landingQuality) els.resLanding.textContent = landingQuality;
    els.resScore.textContent = `${Math.round(r.score || 0).toLocaleString()} PTS`;
    setScreen('results');
  }

  function showWebglError(message) {
    if (message) els.webglMsg.textContent = message;
    setScreen('webgl-error');
  }

  const onClick = (id, fn) => $(id)?.addEventListener('click', fn);
  onClick('btn-quick-launch', () => callbacks.onStartMode?.(MODES.RESCUE));
  document.querySelectorAll('.btn-mode').forEach((btn) => btn.addEventListener('click', () => callbacks.onStartMode?.(btn.getAttribute('data-mode') || MODES.FREE)));
  onClick('btn-open-settings', () => openSubpanel('settings'));
  onClick('btn-pause-settings', () => openSubpanel('settings'));
  onClick('btn-close-settings', () => openSubpanel(null));
  onClick('btn-open-controls', () => openSubpanel('controls'));
  onClick('btn-close-controls', () => openSubpanel(null));
  onClick('btn-open-credits', () => openSubpanel('credits'));
  onClick('btn-close-credits', () => openSubpanel(null));
  onClick('btn-resume', () => callbacks.onResume?.());
  onClick('btn-restart', () => callbacks.onRestart?.());
  onClick('btn-pause-menu', () => callbacks.onMainMenu?.());
  onClick('btn-play-again', () => callbacks.onRestart?.());
  onClick('btn-results-menu', () => callbacks.onMainMenu?.());
  onClick('hud-cam-btn', () => callbacks.onCameraToggle?.());
  onClick('hud-mute-btn', () => callbacks.onMuteToggle?.());

  els.setQuality.addEventListener('change', () => updateSettingsPatch({ quality: els.setQuality.value }));
  els.setVolume.addEventListener('input', () => updateSettingsPatch({ volume: Number(els.setVolume.value) / 100 }));
  els.setMuteBtn.addEventListener('click', () => callbacks.onMuteToggle?.());
  els.setMouse.addEventListener('change', () => updateSettingsPatch({ mouseEnabled: els.setMouse.checked }));
  els.setSens.addEventListener('input', () => updateSettingsPatch({ mouseSensitivity: Number(els.setSens.value) }));
  els.setCamera.addEventListener('change', () => updateSettingsPatch({ defaultCamera: els.setCamera.value }));

  syncSettingsUI(currentSettings);
  return {
    getSettings: () => ({ ...currentSettings }),
    syncSettings: syncSettingsUI,
    setScreen, openSubpanel, updateHud, showResults, showWebglError, setToast,
    dispose: () => { if (toastTimer) clearTimeout(toastTimer); },
  };
}
