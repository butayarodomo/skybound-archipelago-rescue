import * as THREE from '../vendor/three.module.min.js';
import { AIRCRAFT_SPECS } from './config.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const makeCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

function makeLiveryTexture() {
  const c = makeCanvas(512, 512), ctx = c.getContext('2d');
  ctx.fillStyle = '#f3f6fa'; ctx.fillRect(0, 0, 512, 250);
  ctx.fillStyle = '#ff5722'; ctx.fillRect(0, 272, 512, 240);
  ctx.fillStyle = '#122b49'; ctx.fillRect(0, 246, 512, 22);
  ctx.fillStyle = '#f8c13a'; ctx.fillRect(0, 268, 512, 6);
  ctx.strokeStyle = 'rgba(18,43,73,0.14)'; ctx.lineWidth = 2;
  for (let x = 64; x < 512; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke(); }
  ctx.fillStyle = '#ff5722'; ctx.fillRect(190, 178, 36, 12); ctx.fillRect(202, 166, 12, 36);
  ctx.fillStyle = '#122b49'; ctx.font = 'bold 34px system-ui,sans-serif'; ctx.fillText('SB-24', 240, 200);
  ctx.fillStyle = '#ff5722'; ctx.font = 'bold 14px system-ui,sans-serif'; ctx.fillText('ARCHIPELAGO RESCUE', 240, 220);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

function makeWingTexture() {
  const c = makeCanvas(512, 256), ctx = c.getContext('2d');
  ctx.fillStyle = '#f3f6fa'; ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = '#ff5722'; ctx.fillRect(0, 0, 74, 256); ctx.fillRect(438, 0, 74, 256);
  ctx.fillStyle = '#122b49'; ctx.fillRect(74, 0, 12, 256); ctx.fillRect(426, 0, 12, 256);
  ctx.fillStyle = '#1f2b3a'; ctx.fillRect(0, 0, 512, 16);
  ctx.fillStyle = '#122b49'; ctx.font = 'bold 30px system-ui,sans-serif'; ctx.fillText('SB-24', 300, 140);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function makePropBlurTexture() {
  const c = makeCanvas(256, 256), ctx = c.getContext('2d');
  for (let i = 0; i < 3; i++) {
    ctx.save(); ctx.translate(128, 128); ctx.rotate((i * Math.PI * 2) / 3);
    const g = ctx.createRadialGradient(0, 0, 14, 0, 0, 122);
    g.addColorStop(0, 'rgba(35,42,52,0.35)'); g.addColorStop(0.75, 'rgba(45,55,68,0.22)');
    g.addColorStop(0.92, 'rgba(248,193,58,0.35)'); g.addColorStop(1, 'rgba(248,193,58,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 122, -0.45, 0.45); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function makeShadowTexture() {
  const c = makeCanvas(128, 128), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  g.addColorStop(0, 'rgba(5,12,22,0.62)'); g.addColorStop(0.55, 'rgba(5,12,22,0.26)'); g.addColorStop(1, 'rgba(5,12,22,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function drawDial(ctx, cx, cy, r, title, val, norm, warn = false) {
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#09111a'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = warn ? '#ff4d4d' : '#2e5978'; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72);
    ctx.lineTo(cx + Math.cos(a) * r * 0.88, cy + Math.sin(a) * r * 0.88);
    ctx.strokeStyle = i >= 8 && warn ? '#ff6b4a' : '#8ecae6'; ctx.lineWidth = i % 2 === 0 ? 2 : 1; ctx.stroke();
  }
  const na = Math.PI * 0.75 + clamp(norm, 0, 1) * Math.PI * 1.5;
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(na) * r * 0.78, cy + Math.sin(na) * r * 0.78);
  ctx.strokeStyle = '#ff9f1c'; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fillStyle = '#d9e6f2'; ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7eb6d9'; ctx.font = 'bold 11px monospace'; ctx.fillText(title, cx, cy - r * 0.34);
  ctx.fillStyle = '#e8f4fc'; ctx.font = 'bold 14px monospace'; ctx.fillText(val, cx, cy + r * 0.56);
  ctx.restore();
}

function drawCompass(ctx, cx, cy, r, headingDeg) {
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#09111a'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#2e5978'; ctx.stroke();
  ctx.save(); ctx.translate(cx, cy); ctx.rotate((-headingDeg * Math.PI) / 180);
  const dirs = ['N', 'E', 'S', 'W'];
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6 - Math.PI / 2;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.74, Math.sin(a) * r * 0.74);
    ctx.lineTo(Math.cos(a) * r * 0.90, Math.sin(a) * r * 0.90);
    ctx.strokeStyle = i % 3 === 0 ? '#5ce1e6' : '#58829e'; ctx.lineWidth = i % 3 === 0 ? 2 : 1; ctx.stroke();
    if (i % 3 === 0) {
      ctx.save(); ctx.translate(Math.cos(a) * r * 0.54, Math.sin(a) * r * 0.54); ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = i === 0 ? '#ff6b4a' : '#d6f0ff'; ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(dirs[i / 3], 0, 0); ctx.restore();
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffbe2e'; ctx.beginPath(); ctx.moveTo(cx, cy - r + 4); ctx.lineTo(cx - 5, cy - r + 13); ctx.lineTo(cx + 5, cy - r + 13); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5ce1e6'; ctx.font = 'bold 13px monospace'; ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(headingDeg) % 360).padStart(3, '0') + '°', cx, cy + 5); ctx.restore();
}

export function createAircraft(scene) {
  const { Group, Mesh, BoxGeometry, CylinderGeometry, SphereGeometry, ConeGeometry, PlaneGeometry, CircleGeometry, IcosahedronGeometry,
    MeshStandardMaterial, MeshBasicMaterial, MeshPhysicalMaterial, CanvasTexture, InstancedMesh, Object3D, Matrix4, Vector3, Quaternion, Color } = THREE;
  const group = new Group(); group.name = 'SB24Pelagic'; scene.add(group);
  const disposables = [];
  const geo = (g) => (disposables.push(g), g), mat = (m) => (disposables.push(m), m), tex = (t) => (disposables.push(t), t);
  const std = (o) => mat(new MeshStandardMaterial(o)), bas = (o) => mat(new MeshBasicMaterial(o));

  const fuselageMat = std({ map: tex(makeLiveryTexture()), roughness: 0.32, metalness: 0.16 });
  const wingMat = std({ map: tex(makeWingTexture()), roughness: 0.34, metalness: 0.14 });
  const coralMat = std({ color: 0xff5722, roughness: 0.32, metalness: 0.14 });
  const whiteMat = std({ color: 0xf3f6fa, roughness: 0.34, metalness: 0.12 });
  const navyMat = std({ color: 0x152c47, roughness: 0.38, metalness: 0.25 });
  const metalMat = std({ color: 0x8ea0b2, roughness: 0.26, metalness: 0.72 });
  const darkMat = std({ color: 0x182028, roughness: 0.72, metalness: 0.15 });
  const glassMat = mat(new MeshPhysicalMaterial({ color: 0x99d9f2, transparent: true, opacity: 0.32, roughness: 0.08, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false }));

  const addM = (p, g, m, x = 0, y = 0, z = 0, rx = 0, rz = 0, cast = false) => {
    const mesh = new Mesh(geo(g), m); mesh.position.set(x, y, z);
    if (rx) mesh.rotation.x = rx; if (rz) mesh.rotation.z = rz;
    mesh.castShadow = cast; p.add(mesh); return mesh;
  };
  const addBox = (p, w, h, d, m, x, y, z, rx = 0, rz = 0, cast = false) => addM(p, new BoxGeometry(w, h, d), m, x, y, z, rx, rz, cast);

  // Fuselage
  addM(group, new CylinderGeometry(0.35, 0.49, 1.35, 20), coralMat, 0, -0.14, -2.55, Math.PI / 2, 0, true).scale.set(1.04, 1, 0.76);
  addBox(group, 1.16, 0.62, 2.75, fuselageMat, 0, -0.39, -0.52, 0, 0, true).receiveShadow = true;
  for (const s of [-1, 1]) addBox(group, 0.07, 0.16, 1.35, navyMat, s * 0.55, 0.02, -1.05);
  addM(group, new CylinderGeometry(0.46, 0.60, 1.4, 16), fuselageMat, 0, 0.04, 1.45, Math.PI / 2, 0, true);
  addM(group, new CylinderGeometry(0.15, 0.46, 2.2, 16), fuselageMat, 0, 0.12, 3.2, Math.PI / 2, 0, true);

  // Exterior roof & canopy (hidden in cockpit mode)
  const exteriorCanopyGroup = new Group(); group.add(exteriorCanopyGroup);
  addBox(exteriorCanopyGroup, 1.16, 0.14, 1.75, whiteMat, 0, 0.77, -0.20, 0, 0, true);
  addBox(exteriorCanopyGroup, 1.06, 0.72, 0.04, glassMat, 0, 0.44, -1.46, 0.86);
  for (const s of [-1, 1]) {
    const sg = addM(exteriorCanopyGroup, new PlaneGeometry(1.55, 0.52), glassMat, s * 0.58, 0.44, -0.45);
    sg.rotation.y = (s * Math.PI) / 2;
  }
  addM(exteriorCanopyGroup, new SphereGeometry(0.16, 12, 12), navyMat, 0, 0.42, -0.42);

  // Wings, anchored struts, ailerons, flaps, nav lights & strobes
  addBox(group, 2.1, 0.14, 1.75, whiteMat, 0, 0.78, -0.25, 0, 0, true);
  const aileronPivots = [], flapPivots = [];
  for (const s of [-1, 1]) {
    const wp = new Group(); wp.position.set(s * 0.95, 0.78, -0.25); wp.rotation.z = s * 0.04; group.add(wp);
    addBox(wp, 4.65, 0.12, 1.38, wingMat, s * 2.32, 0, 0.04, 0, 0, true).receiveShadow = true;
    addM(wp, new CylinderGeometry(0.1, 0.24, 0.95, 10), coralMat, s * 4.72, 0.02, 0.05, Math.PI / 2);
    addM(wp, new SphereGeometry(0.08, 8, 8), bas({ color: s < 0 ? 0xff2a2a : 0x22ff66 }), s * 4.80, 0.03, -0.35);
    addM(group, new CylinderGeometry(0.04, 0.045, 2.30, 8), whiteMat, s * 1.55, 0.20, -0.22, 0, s * -1.04, true);

    const fp = new Group(); fp.position.set(s * 1.15, -0.02, 0.72); wp.add(fp);
    addBox(fp, 1.75, 0.05, 0.34, coralMat, 0, 0, 0.17); flapPivots.push(fp);
    const ap = new Group(); ap.position.set(s * 3.35, -0.02, 0.72); wp.add(ap);
    addBox(ap, 1.9, 0.05, 0.32, coralMat, 0, 0, 0.16); aileronPivots.push({ pivot: ap, side: s });
  }
  const strobeMat = bas({ color: 0xffffff });
  for (const s of [-1, 1]) addM(group, new SphereGeometry(0.06, 8, 8), strobeMat, s * 5.72, 0.98, 0.15);

  // Empennage
  addBox(group, 3.65, 0.09, 0.82, whiteMat, 0, 0.25, 3.85, 0, 0, true);
  const elevatorPivot = new Group(); elevatorPivot.position.set(0, 0.25, 4.26); group.add(elevatorPivot);
  addBox(elevatorPivot, 3.5, 0.06, 0.34, coralMat, 0, 0, 0.17);
  addBox(group, 0.11, 1.55, 1.05, coralMat, 0, 0.96, 3.68, -0.22, 0, true);
  const rudderPivot = new Group(); rudderPivot.position.set(0, 0.96, 4.22); group.add(rudderPivot);
  addBox(rudderPivot, 0.08, 1.48, 0.42, whiteMat, 0, 0, 0.21);
  const tailBeaconMat = bas({ color: 0xff2200 });
  addM(group, new SphereGeometry(0.07, 8, 8), tailBeaconMat, 0, 1.76, 3.92);

  // Propeller & Blur Disc
  const propGroup = new Group(); propGroup.position.set(0, -0.14, -3.26); group.add(propGroup);
  addM(propGroup, new ConeGeometry(0.26, 0.52, 18), metalMat, 0, 0, -0.18, -Math.PI / 2);
  const bladeMat = std({ color: 0x1b2129, roughness: 0.4, metalness: 0.4 }), tipMat = std({ color: 0xf8c13a, roughness: 0.3 });
  const bladesGroup = new Group(); propGroup.add(bladesGroup);
  for (let i = 0; i < 3; i++) {
    const h = new Group(); h.rotation.z = (i * Math.PI * 2) / 3;
    addBox(h, 0.13, 1.00, 0.03, bladeMat, 0, 0.52, -0.06).rotation.y = 0.32;
    addBox(h, 0.13, 0.13, 0.032, tipMat, 0, 0.98, -0.06).rotation.y = 0.32;
    bladesGroup.add(h);
  }
  const propBlurMat = bas({ map: tex(makePropBlurTexture()), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  addM(propGroup, new CircleGeometry(1.06, 24), propBlurMat, 0, 0, -0.08);

  // Landing Gear (bottoms at y = -1.65)
  const noseGearPivot = new Group(); noseGearPivot.position.set(0, -0.54, -2.18); group.add(noseGearPivot);
  addM(noseGearPivot, new CylinderGeometry(0.04, 0.04, 0.88, 8), metalMat, 0, -0.44, 0);
  addM(noseGearPivot, new CylinderGeometry(0.24, 0.24, 0.14, 14), darkMat, 0, -0.87, 0, 0, Math.PI / 2);

  const mainGearPivots = [];
  for (const s of [-1, 1]) {
    const mg = new Group(); mg.position.set(s * 0.58, -0.56, 0.22); group.add(mg);
    addBox(mg, 0.08, 0.88, 0.14, metalMat, s * 0.20, -0.42, 0, 0, s * 0.38);
    addM(mg, new CylinderGeometry(0.30, 0.30, 0.20, 16), darkMat, s * 0.38, -0.79, 0, 0, Math.PI / 2, true);
    addM(mg, new SphereGeometry(0.24, 12, 10), coralMat, s * 0.38, -0.78, 0.04).scale.set(0.75, 0.85, 1.55);
    mainGearPivots.push({ pivot: mg, side: s });
  }

  // Illuminated Cockpit Interior
  const interiorGroup = new Group(); interiorGroup.name = 'SB24Cockpit'; group.add(interiorGroup);
  const panelCanvas = makeCanvas(1024, 320), panelCtx = panelCanvas.getContext('2d');
  const panelTex = tex(new CanvasTexture(panelCanvas)); panelTex.colorSpace = THREE.SRGBColorSpace;
  addBox(interiorGroup, 0.98, 0.032, 0.12, darkMat, 0, 0.37, -1.00);
  addBox(interiorGroup, 1.02, 0.36, 0.10, darkMat, 0, 0.18, -1.04);
  addBox(interiorGroup, 1.06, 0.12, 0.56, darkMat, 0, -0.02, -0.82);
  addM(interiorGroup, new PlaneGeometry(0.88, 0.27), bas({ map: panelTex }), 0, 0.215, -0.955, -0.14);
  for (const s of [-1, 1]) addBox(interiorGroup, 0.045, 0.68, 0.05, navyMat, s * 0.51, 0.50, -0.94, 0.58);

  const yokeColumn = new Group(); yokeColumn.position.set(0, 0.08, -0.78); interiorGroup.add(yokeColumn);
  addM(yokeColumn, new CylinderGeometry(0.02, 0.02, 0.20, 10), metalMat, 0, 0, 0, Math.PI / 2);
  const yokeWheel = new Group(); yokeWheel.position.set(0, 0.02, 0.10); yokeColumn.add(yokeWheel);
  addBox(yokeWheel, 0.22, 0.026, 0.026, darkMat, 0, 0, 0);
  for (const s of [-1, 1]) addM(yokeWheel, new CylinderGeometry(0.015, 0.015, 0.11, 8), darkMat, s * 0.105, 0.04, 0);

  addBox(interiorGroup, 0.08, 0.07, 0.16, darkMat, 0.28, -0.02, -0.83);
  const throttlePivot = new Group(); throttlePivot.position.set(0.28, 0.01, -0.83); interiorGroup.add(throttlePivot);
  addM(throttlePivot, new CylinderGeometry(0.009, 0.009, 0.11, 8), metalMat, 0, 0.055, 0);
  addM(throttlePivot, new SphereGeometry(0.022, 10, 10), coralMat, 0, 0.11, 0);

  // Ground Shadow & Instanced Particle Pools
  const shadowMat = bas({ map: tex(makeShadowTexture()), transparent: true, opacity: 0.55, depthWrite: false });
  const groundShadow = addM(scene, new PlaneGeometry(11.5, 9.5), shadowMat, 0, 0, 0, -Math.PI / 2);
  groundShadow.renderOrder = 1;

  const TRAIL_MAX = 40, PUFF_MAX = 40;
  const trailMesh = new InstancedMesh(geo(new SphereGeometry(0.16, 6, 6)), bas({ color: 0xe6f7ff, transparent: true, opacity: 0.42, depthWrite: false }), TRAIL_MAX);
  trailMesh.frustumCulled = false; scene.add(trailMesh);
  const trails = Array.from({ length: TRAIL_MAX }, () => ({ life: 0, maxLife: 0.65, pos: new Vector3(), scale: 0.7 }));

  const puffMesh = new InstancedMesh(geo(new IcosahedronGeometry(0.45, 1)), bas({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }), PUFF_MAX);
  puffMesh.frustumCulled = false; scene.add(puffMesh);
  const puffs = Array.from({ length: PUFF_MAX }, () => ({ life: 0, maxLife: 1.0, pos: new Vector3(), vel: new Vector3(), scale: 1, color: new Color(0xffffff) }));

  const dummyObj = new Object3D(), zeroMat = new Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < TRAIL_MAX; i++) trailMesh.setMatrixAt(i, zeroMat);
  for (let i = 0; i < PUFF_MAX; i++) puffMesh.setMatrixAt(i, zeroMat);
  trailMesh.instanceMatrix.needsUpdate = true; puffMesh.instanceMatrix.needsUpdate = true;

  let cameraMode = 'chase', panelFrame = 0, trailTimer = 0, puffTimer = 0, trailIdx = 0, puffIdx = 0;
  const tmpLeft = new Vector3(), tmpRight = new Vector3(), tmpPuff = new Vector3();

  function drawCockpitPanel(state) {
    const ctx = panelCtx;
    ctx.fillStyle = '#0d1520'; ctx.fillRect(0, 0, 1024, 320);
    ctx.strokeStyle = '#20364c'; ctx.lineWidth = 3; ctx.strokeRect(4, 4, 1016, 312);
    const kts = state.airspeedKnots ?? (state.airspeedMs ?? 0) * 1.94384, alt = state.altitudeM ?? state.position?.y ?? 0;
    const hdg = state.headingDeg ?? 0, vsi = state.vsiMs ?? 0, pitch = state.pitchDeg ?? 0, roll = state.rollDeg ?? 0;
    const rpm = (state.engineRpm ?? 0) * 100, fuel = state.fuelPct ?? 100;

    drawDial(ctx, 108, 112, 82, 'AIRSPEED', `${Math.round(kts)} KT`, kts / 220, Boolean(state.stalled));
    drawDial(ctx, 242, 112, 52, 'VSI M/S', `${vsi >= 0 ? '+' : ''}${vsi.toFixed(1)}`, (vsi + 20) / 40, vsi < -8);

    const px = 334, py = 20, pw = 356, ph = 260, cx = px + pw / 2, cy = py + ph / 2;
    ctx.save(); ctx.beginPath(); ctx.rect(px, py, pw, ph); ctx.clip();
    ctx.save(); ctx.translate(cx, cy); ctx.rotate((-roll * Math.PI) / 180);
    const pitchPx = clamp(pitch, -45, 45) * 3.4;
    ctx.fillStyle = '#1576c9'; ctx.fillRect(-350, -350 + pitchPx, 700, 350);
    ctx.fillStyle = '#9c5625'; ctx.fillRect(-350, pitchPx, 700, 350);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-260, pitchPx); ctx.lineTo(260, pitchPx); ctx.stroke();
    ctx.font = 'bold 11px monospace'; ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
    for (const deg of [-20, -10, 10, 20]) {
      const yOff = pitchPx - deg * 3.4;
      ctx.beginPath(); ctx.moveTo(-48, yOff); ctx.lineTo(-16, yOff); ctx.moveTo(16, yOff); ctx.lineTo(48, yOff); ctx.stroke();
      ctx.fillText(String(deg), -62, yOff + 4); ctx.fillText(String(deg), 62, yOff + 4);
    }
    ctx.restore();
    ctx.strokeStyle = '#ffbe2e'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(cx - 42, cy); ctx.lineTo(cx - 14, cy); ctx.lineTo(cx, cy + 12); ctx.lineTo(cx + 14, cy); ctx.lineTo(cx + 42, cy); ctx.stroke();
    ctx.fillStyle = 'rgba(6,14,24,0.78)';
    ctx.fillRect(px + 6, cy - 22, 68, 44); ctx.fillRect(px + pw - 78, cy - 22, 72, 44); ctx.fillRect(cx - 44, py + ph - 30, 88, 24);
    ctx.strokeStyle = '#4ad7ff'; ctx.lineWidth = 1.5; ctx.strokeRect(px + 6, cy - 22, 68, 44); ctx.strokeRect(px + pw - 78, cy - 22, 72, 44);
    ctx.fillStyle = '#7bf5ff'; ctx.font = 'bold 16px monospace'; ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(kts)}KT`, px + 40, cy + 5); ctx.fillText(`${Math.round(alt)}M`, px + pw - 42, cy + 5);
    ctx.fillStyle = '#ffbe2e'; ctx.fillText(`HDG ${String(Math.round(hdg) % 360).padStart(3, '0')}`, cx, py + ph - 12);
    ctx.restore();
    ctx.strokeStyle = '#3c7da6'; ctx.lineWidth = 3; ctx.strokeRect(px, py, pw, ph);

    drawDial(ctx, 782, 112, 64, 'ALT M', `${Math.round(alt)}`, (alt % 1000) / 1000, Boolean(state.terrainWarning));
    drawCompass(ctx, 922, 112, 74, hdg);

    ctx.fillStyle = '#8ecae6'; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'left';
    ctx.fillText(`RPM ${Math.round(rpm)}%`, 32, 238); ctx.fillStyle = '#182b3d'; ctx.fillRect(32, 246, 252, 14);
    ctx.fillStyle = '#3ce39c'; ctx.fillRect(32, 246, 252 * clamp(rpm / 100, 0, 1), 14);
    ctx.fillStyle = '#8ecae6'; ctx.fillText(`FUEL ${Math.round(fuel)}%`, 32, 282); ctx.fillStyle = '#182b3d'; ctx.fillRect(32, 290, 252, 14);
    ctx.fillStyle = fuel < 20 ? '#ff4d4d' : '#ffbe2e'; ctx.fillRect(32, 290, 252 * clamp(fuel / 100, 0, 1), 14);

    const gd = state.gearDeploy ?? (state.gearDown ? 1 : 0), gearDown = gd > 0.92, gearUp = gd < 0.08;
    ctx.fillStyle = gearDown ? '#14c96b' : gearUp ? '#294052' : '#f59f00'; ctx.fillRect(722, 224, 130, 34);
    ctx.fillStyle = '#06121a'; ctx.font = 'bold 15px monospace'; ctx.textAlign = 'center';
    ctx.fillText(gearDown ? 'GEAR DOWN' : gearUp ? 'GEAR UP' : 'GEAR TRNS', 787, 246);
    const warn = Boolean(state.stalled || state.terrainWarning || state.crashed);
    ctx.fillStyle = warn ? '#ff3b30' : '#1b2b3a'; ctx.fillRect(868, 224, 128, 34);
    ctx.fillStyle = warn ? '#ffffff' : '#58748a'; ctx.fillText(state.stalled ? 'STALL!' : state.terrainWarning ? 'TERRAIN' : 'SYS OK', 932, 246);
    ctx.fillStyle = '#6ea8c9'; ctx.font = 'bold 12px monospace';
    ctx.fillText(`THR ${Math.round((state.throttle ?? 0) * 100)}%   AOA ${(state.aoaDeg ?? 0).toFixed(1)}°`, 858, 288);
    panelTex.needsUpdate = true;
  }

  function spawnPuff(pos, vx, vy, vz, hex, scale) {
    const p = puffs[puffIdx]; puffIdx = (puffIdx + 1) % PUFF_MAX;
    p.life = p.maxLife; p.pos.copy(pos); p.vel.set(vx, vy, vz); p.scale = scale; p.color.setHex(hex);
  }
  function setCameraMode(mode) { cameraMode = mode === 'cockpit' ? 'cockpit' : 'chase'; exteriorCanopyGroup.visible = cameraMode !== 'cockpit'; }

  function update(state, getTerrainHeight, dt, elapsed) {
    if (state.position) group.position.copy(state.position);
    if (state.quaternion) group.quaternion.copy(state.quaternion);
    const ail = clamp(state.aileron ?? 0, -1, 1), elv = clamp(state.elevator ?? 0, -1, 1), rud = clamp(state.rudder ?? 0, -1, 1);
    for (const a of aileronPivots) a.pivot.rotation.x = a.side * ail * 0.42;
    const flapAngle = (state.gearDeploy ?? 0) * 0.25 + (state.airbrake ? 0.35 : 0);
    for (const fp of flapPivots) fp.rotation.x = flapAngle;
    elevatorPivot.rotation.x = -elv * 0.42; rudderPivot.rotation.y = rud * 0.45;
    yokeWheel.rotation.z = -ail * 0.65; yokeColumn.position.z = -0.78 + elv * 0.05;
    throttlePivot.rotation.x = -0.55 + clamp(state.throttle ?? 0, 0, 1) * 1.1;

    const rpm = clamp(state.engineRpm ?? 0, 0, 1), stepDt = Math.max(dt || 0, 0);
    bladesGroup.rotation.z += stepDt * (4 + rpm * 46);
    propBlurMat.opacity = clamp((rpm - 0.15) * 0.75, 0, 0.64);

    const gd = clamp(state.gearDeploy ?? (state.gearDown ? 1 : 0), 0, 1), retract = 1 - gd;
    noseGearPivot.rotation.x = retract * 1.48; noseGearPivot.visible = gd > 0.03;
    for (const mg of mainGearPivots) { mg.pivot.rotation.z = -mg.side * retract * 1.35; mg.pivot.visible = gd > 0.03; }

    const t = elapsed ?? 0;
    strobeMat.color.setHex((t % 1.4) < 0.09 || ((t % 1.4) > 0.18 && (t % 1.4) < 0.25) ? 0xffffff : 0x263440);
    tailBeaconMat.color.setHex((t % 1.1) < 0.35 ? 0xff2200 : 0x440800);
    if (cameraMode === 'cockpit' || ++panelFrame % 6 === 0) drawCockpitPanel(state);

    const terrainY = getTerrainHeight ? getTerrainHeight(group.position.x, group.position.z) : 0;
    const agl = Math.max(0, group.position.y - Math.max(terrainY, 0));
    groundShadow.position.set(group.position.x, Math.max(terrainY, 0.08) + 0.08, group.position.z);
    const sScale = 1 + clamp(agl / 120, 0, 2.2);
    groundShadow.scale.set(sScale, sScale, 1); groundShadow.rotation.z = ((state.headingDeg ?? 0) * Math.PI) / 180;
    shadowMat.opacity = clamp(0.58 * Math.exp(-agl / 180), 0.05, 0.58);

    if (stepDt > 0) {
      group.updateMatrixWorld();
      const speed = state.airspeedMs ?? 0;
      if ((speed > 56 || Math.abs((state.gForce ?? 1) - 1) > 0.35) && (trailTimer += stepDt) > 0.035) {
        trailTimer = 0;
        tmpLeft.set(-5.7, 0.82, 0.15).applyMatrix4(group.matrixWorld); tmpRight.set(5.7, 0.82, 0.15).applyMatrix4(group.matrixWorld);
        for (const pt of [tmpLeft, tmpRight]) { const tr = trails[trailIdx]; trailIdx = (trailIdx + 1) % TRAIL_MAX; tr.life = tr.maxLife; tr.pos.copy(pt); }
      }
      if ((puffTimer += stepDt) > 0.06) {
        puffTimer = 0;
        if (state.inWater && speed > 4) { tmpPuff.set(0, -0.7, 0.4).applyMatrix4(group.matrixWorld); spawnPuff(tmpPuff, (Math.random() - 0.5) * 4, 2.5, (Math.random() - 0.5) * 4, 0xd8f8ff, 1.3); }
        else if (state.onGround && speed > 14 && (state.vsiMs ?? 0) < -1.2) { tmpPuff.set(0, -1.5, 0.2).applyMatrix4(group.matrixWorld); spawnPuff(tmpPuff, (Math.random() - 0.5) * 2.5, 1.4, (Math.random() - 0.5) * 2.5, 0xd8ccb8, 1.0); }
        else if ((state.damagePct ?? 0) > 45 || state.crashed) { tmpPuff.set(0, -0.25, -2.0).applyMatrix4(group.matrixWorld); spawnPuff(tmpPuff, (Math.random() - 0.5) * 1.5, 2.2, (Math.random() - 0.5) * 1.5, 0x333840, 1.4); }
      }
      for (let i = 0; i < TRAIL_MAX; i++) {
        const tr = trails[i];
        if (tr.life > 0) { tr.life -= stepDt; dummyObj.position.copy(tr.pos); dummyObj.scale.setScalar(tr.scale * clamp(tr.life / tr.maxLife, 0, 1)); dummyObj.updateMatrix(); trailMesh.setMatrixAt(i, dummyObj.matrix); }
        else trailMesh.setMatrixAt(i, zeroMat);
      }
      trailMesh.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < PUFF_MAX; i++) {
        const pf = puffs[i];
        if (pf.life > 0) {
          pf.life -= stepDt; pf.pos.addScaledVector(pf.vel, stepDt); const k = clamp(pf.life / pf.maxLife, 0, 1);
          dummyObj.position.copy(pf.pos); dummyObj.scale.setScalar(pf.scale * (1.5 - 0.8 * k) * (k > 0.05 ? 1 : 0));
          dummyObj.updateMatrix(); puffMesh.setMatrixAt(i, dummyObj.matrix); puffMesh.setColorAt(i, pf.color);
        } else puffMesh.setMatrixAt(i, zeroMat);
      }
      puffMesh.instanceMatrix.needsUpdate = true; if (puffMesh.instanceColor) puffMesh.instanceColor.needsUpdate = true;
    }
  }

  const cockpitLocalPos = new Vector3(0, 0.48, -0.36);
  const cockpitTilt = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.135);
  function getCockpitCameraPose(outPos, outQuat) { outPos.copy(cockpitLocalPos).applyQuaternion(group.quaternion).add(group.position); outQuat.copy(group.quaternion).multiply(cockpitTilt); }
  function getChaseTarget(outPos, outQuat) { outPos.copy(group.position); outQuat.copy(group.quaternion); }
  function dispose() { scene.remove(group); scene.remove(groundShadow); scene.remove(trailMesh); scene.remove(puffMesh); for (const d of disposables) d.dispose?.(); }

  drawCockpitPanel({ airspeedKnots: 0, altitudeM: AIRCRAFT_SPECS.gearHeight, headingDeg: 0, vsiMs: 0, pitchDeg: 0, rollDeg: 0, engineRpm: 0.2, fuelPct: 100, gearDeploy: 1, throttle: 0, aoaDeg: 0 });
  return { group, interiorGroup, update, setCameraMode, getCockpitCameraPose, getChaseTarget, dispose };
}
