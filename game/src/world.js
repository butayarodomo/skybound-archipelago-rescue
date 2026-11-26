import * as THREE from '../vendor/three.module.min.js';
import { ISLANDS, RUNWAY, GRAPHICS_PRESETS } from './config.js';
import { createRng, fbm2D } from './random.js';

const { abs, max, min, hypot, sin, cos, atan2, pow, round, floor, sqrt, PI } = Math;
const {
  Vector2, Vector3, Color, Mesh, Group, PlaneGeometry, BoxGeometry, CylinderGeometry,
  SphereGeometry, ConeGeometry, CircleGeometry, IcosahedronGeometry, InstancedMesh,
  BufferGeometry, BufferAttribute, MeshStandardMaterial, MeshBasicMaterial, ShaderMaterial,
  CanvasTexture, DataTexture, Matrix4, Object3D, RepeatWrapping, SRGBColorSpace,
  LinearFilter, ClampToEdgeWrapping, RGBAFormat, DoubleSide, BackSide,
} = THREE;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };

const MOUNT_API = ISLANDS.find((i) => i.isVolcano) || { x: 250, z: -2350, radius: 1050, maxHeight: 540 };
const PATCH_CFG = {
  'pulau-pelangi': [2400, 144], 'mount-api': [2200, 136], 'emerald-atoll': [1700, 104],
  'coral-cove': [1800, 108], 'twin-peaks': [1950, 112], 'palm-cay': [1350, 84],
};
const SUN_DIR = new Vector3(-0.65, 0.48, 0.58).normalize();
const FOG_COLOR = 0xc9dfe8;
const FOG_DENSITY = 0.00014;

/** Deterministic terrain elevation (m) at world (x, z). */
export function computeTerrainHeight(x, z) {
  let h = -8.5 + (fbm2D(x * 0.0007, z * 0.0007, 101, 2) - 0.5) * 5.0;
  for (let i = 0; i < ISLANDS.length; i++) {
    const isl = ISLANDS[i], dx = x - isl.x, dz = z - isl.z, r = hypot(dx, dz);
    if (r > isl.radius * 1.15) continue;
    const seed = 200 + i * 73;
    const rn = r / (isl.radius * (1 + (fbm2D(x * 0.0021, z * 0.0021, seed, 3) - 0.5) * 0.24));
    if (rn >= 1.08) continue;
    const fall = smoothstep(1.06, 0.08, rn), det = fbm2D(x * 0.0038, z * 0.0038, seed + 17, 4);
    const rdg = 1 - abs(fbm2D(x * 0.0026, z * 0.0026, seed + 31, 3) * 2 - 1);
    let ih = -10.5;
    if (isl.id === 'mount-api') {
      ih = -10 + pow(clamp(1 - rn, 0, 1), 1.85) * 660 * (0.86 + 0.14 * sin(atan2(dz, dx) * 8 + det * 4.2)) + rdg * 44 * fall;
      if (r < 126) ih -= smoothstep(122, 16, r) * (245 + (1 - det) * 24);
    } else if (isl.id === 'pulau-pelangi') {
      ih = -9 + pow(fall, 1.35) * isl.maxHeight * (0.28 + 0.72 * smoothstep(140, -560, x)) * (0.65 + 0.5 * rdg) + fall * 18 * det;
      ih = lerp(ih, -3.5, smoothstep(480, 960, z) * smoothstep(280, 60, abs(x)) * 0.88);
    } else if (isl.id === 'coral-cove') {
      ih = -9 + pow(fall, 1.3) * isl.maxHeight * (0.42 + 0.68 * smoothstep(-280, 320, dx - dz)) * (0.62 + 0.52 * rdg);
      ih = lerp(ih, -2.5 + det * 4.5, smoothstep(410, 95, hypot(x - 1665, z + 1290)) * 0.92);
    } else if (isl.id === 'emerald-atoll') {
      ih = lerp(-9 + pow(fall, 1.25) * isl.maxHeight * (0.6 + 0.55 * rdg), -2.2 + det * 3.8, smoothstep(370, 90, hypot(x + 1860, z + 1360)) * 0.9);
    } else if (isl.id === 'twin-peaks') {
      const p1 = pow(clamp(1 - hypot(x - isl.x - 140, z - isl.z + 180) / (isl.radius * 0.65), 0, 1), 1.6) * isl.maxHeight;
      const p2 = pow(clamp(1 - hypot(x - isl.x + 160, z - isl.z - 190) / (isl.radius * 0.65), 0, 1), 1.6) * isl.maxHeight * 0.84;
      ih = -9 + max(p1, p2) * (0.76 + 0.34 * rdg) + fall * 24 * det;
    } else {
      ih = -9 + pow(fall, 1.25) * isl.maxHeight * 1.18 * (0.65 + 0.48 * det);
    }
    if (ih > h) h = ih;
  }
  const pDist = hypot(max(0, (abs(x) - 85) / 95), max(0, (abs(z) - 520) / 100));
  return pDist < 1 ? lerp(h, RUNWAY.elevation, 1 - smoothstep(0, 1, pDist)) : h;
}

/** Surface classification at world (x, z). */
export function computeSurfaceType(x, z) {
  if (abs(x) <= 18 && abs(z) <= 450) return 'runway';
  if (abs(x) <= 85 && abs(z) <= 520) return 'apron';
  const h = computeTerrainHeight(x, z);
  if (h <= 0.15) return 'water';
  if (h < 4.5) return 'sand';
  const dvx = x - MOUNT_API.x, dvz = z - MOUNT_API.z;
  if (h > 260 && dvx * dvx + dvz * dvz < MOUNT_API.radius * MOUNT_API.radius) return 'volcano';
  return (h > 190 || hypot(computeTerrainHeight(x + 4, z) - h, computeTerrainHeight(x, z + 4) - h) * 0.25 > 0.65) ? 'rock' : 'grass';
}

const mkCanv = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

function createMicroTextures() {
  const s = 128, nC = mkCanv(s, s), rC = mkCanv(s, s), nCtx = nC.getContext('2d'), rCtx = rC.getContext('2d');
  const nImg = nCtx.createImageData(s, s), rImg = rCtx.createImageData(s, s);
  const hAt = (x, y) => fbm2D(cos((((x % s) + s) % s / s) * 6.2832) * 3.5 + 10, sin((((x % s) + s) % s / s) * 6.2832) * 3.5 + cos((((y % s) + s) % s / s) * 6.2832) * 3.5 + 10, 505, 3);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const i = (y * s + x) * 4, dx = (hAt(x + 1, y) - hAt(x - 1, y)) * 1.8, dy = (hAt(x, y + 1) - hAt(x, y - 1)) * 1.8, l = hypot(-dx, -dy, 1);
    nImg.data[i] = round(((-dx / l) * 0.5 + 0.5) * 255); nImg.data[i + 1] = round(((-dy / l) * 0.5 + 0.5) * 255);
    nImg.data[i + 2] = round(((1 / l) * 0.5 + 0.5) * 255); nImg.data[i + 3] = 255;
    rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = round(clamp(0.76 + (hAt(x, y) - 0.5) * 0.3, 0.5, 0.98) * 255); rImg.data[i + 3] = 255;
  }
  nCtx.putImageData(nImg, 0, 0); rCtx.putImageData(rImg, 0, 0);
  const normalMap = new CanvasTexture(nC), roughnessMap = new CanvasTexture(rC);
  for (const t of [normalMap, roughnessMap]) { t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(54, 54); }
  return { normalMap, roughnessMap };
}

function createAsphaltTex() {
  const s = 512, c = mkCanv(s, s), ctx = c.getContext('2d'), rng = createRng(909);
  ctx.fillStyle = '#2d3138'; ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 12000; i++) { const v = 36 + floor(rng() * 34); ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`; ctx.fillRect(rng() * s, rng() * s, 1 + rng() * 2, 1 + rng() * 2); }
  const g = ctx.createLinearGradient(0, 0, s, 0);
  for (const [p, a] of [[0.36, 0], [0.43, 0.24], [0.5, 0], [0.57, 0.24], [0.64, 0]]) g.addColorStop(p, `rgba(15,17,20,${a})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.repeat.set(3, 45); t.anisotropy = 8; return t;
}

function createNumberTex(label) {
  const c = mkCanv(256, 256), ctx = c.getContext('2d');
  ctx.fillStyle = '#f2f5f7'; ctx.font = 'bold 150px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, 128, 134);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}

function createLavaTex() {
  const s = 128, c = mkCanv(s, s), ctx = c.getContext('2d'), img = ctx.createImageData(s, s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const i = (y * s + x) * 4, ck = pow(clamp(1 - abs(fbm2D(x * 0.08, y * 0.08, 444, 4) * 2 - 1) * 2.2, 0, 1), 1.6);
    img.data[i] = round(lerp(36, 255, ck)); img.data[i + 1] = round(lerp(18, 128, ck * ck)); img.data[i + 2] = round(lerp(16, 24, ck * ck * ck)); img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace; return t;
}

function createDepthTex() {
  const size = 512, span = 7600, half = span * 0.5, data = new Uint8Array(size * size * 4);
  for (let iy = 0; iy < size; iy++) for (let ix = 0; ix < size; ix++) {
    const h = computeTerrainHeight((ix / (size - 1)) * span - half, (iy / (size - 1)) * span - half), idx = (iy * size + ix) * 4;
    data[idx] = round((h <= 0 ? clamp(-h / 11, 0, 1) : 0) * 255); data[idx + 1] = round(clamp(1 - abs(h) / 1.8, 0, 1) * 255);
    data[idx + 2] = h > 0.05 ? 255 : 0; data[idx + 3] = 255;
  }
  const tex = new DataTexture(data, size, size, RGBAFormat);
  tex.minFilter = tex.magFilter = LinearFilter; tex.wrapS = tex.wrapT = ClampToEdgeWrapping; tex.needsUpdate = true;
  return { tex, span, half };
}

function mergeGeos(geos) {
  let tv = 0, ti = 0;
  for (const g of geos) { tv += g.attributes.position.count; ti += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(tv * 3), norm = new Float32Array(tv * 3), idx = new Uint32Array(ti);
  for (let vo = 0, io = 0, gi = 0; gi < geos.length; gi++) {
    const g = geos[gi], cnt = g.attributes.position.count;
    pos.set(g.attributes.position.array, vo * 3); norm.set(g.attributes.normal.array, vo * 3);
    if (g.index) { const arr = g.index.array; for (let k = 0; k < arr.length; k++) idx[io + k] = arr[k] + vo; io += arr.length; }
    else { for (let k = 0; k < cnt; k++) idx[io + k] = k + vo; io += cnt; }
    vo += cnt; g.dispose();
  }
  const m = new BufferGeometry();
  m.setAttribute('position', new BufferAttribute(pos, 3)); m.setAttribute('normal', new BufferAttribute(norm, 3)); m.setIndex(new BufferAttribute(idx, 1));
  return m;
}

function colorVertex(x, y, z, ny, islandId, out) {
  const n = fbm2D(x * 0.011, z * 0.011, 701, 3);
  if (y <= -1.2) { const t = clamp((-y - 1.2) / 9, 0, 1); out.setRGB(lerp(0.10, 0.02, t), lerp(0.36, 0.12, t), lerp(0.38, 0.22, t)); }
  else if (y < 4.5) { const t = smoothstep(-1.2, 4.5, y); out.setRGB(lerp(0.55, 0.66, t) - n * 0.06, lerp(0.47, 0.56, t) - n * 0.06, lerp(0.28, 0.34, t)); }
  else if (islandId === 'mount-api' && y > 240) { const t = smoothstep(240, 385, y); out.setRGB(lerp(0.11, 0.055, t) + n * 0.03, lerp(0.10, 0.048, t) + n * 0.02, lerp(0.095, 0.052, t)); }
  else if (y > 180 || ny < 0.75) { const t = smoothstep(180, 320, y); out.setRGB(lerp(0.16, 0.22, t) + n * 0.05, lerp(0.16, 0.20, t) + n * 0.04, lerp(0.14, 0.18, t) + n * 0.03); }
  else {
    const eT = smoothstep(4.5, 170, y), sT = smoothstep(0.95, 0.76, ny);
    out.setRGB(lerp(0.075, 0.035, eT) * (1 - sT * 0.3) + n * 0.035, lerp(0.24, 0.14, eT) * (1 - sT * 0.25) + n * 0.06, lerp(0.065, 0.035, eT) + n * 0.02);
  }
}

export function createWorld(scene, quality = 'high') {
  const worldGroup = new Group(); scene.add(worldGroup);
  const disp = { g: [], m: [], t: [] };
  const tg = (g) => (disp.g.push(g), g), tm = (m) => (disp.m.push(m), m), tt = (t) => (disp.t.push(t), t);
  const stdM = (color, roughness, opts = {}) => tm(new MeshStandardMaterial({ color, roughness, ...opts }));
  const basM = (color, opts = {}) => tm(new MeshBasicMaterial({ color, ...opts }));
  const addPart = (p, geo, mat, x, y, z, sh = true) => { const m = new Mesh(tg(geo), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = sh; p.add(m); return m; };

  scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);
  const sunLight = new THREE.DirectionalLight(0xffeec8, 2.65);
  sunLight.position.copy(SUN_DIR).multiplyScalar(1200); sunLight.castShadow = true;
  sunLight.shadow.camera.near = 50; sunLight.shadow.camera.far = 2600;
  const shadowSpan = 650;
  Object.assign(sunLight.shadow.camera, { left: -shadowSpan, right: shadowSpan, top: shadowSpan, bottom: -shadowSpan });
  sunLight.shadow.bias = -0.0005; sunLight.shadow.normalBias = 0.04;
  worldGroup.add(sunLight, sunLight.target, new THREE.HemisphereLight(0x88ccff, 0x264d32, 0.85), new THREE.AmbientLight(0xd8e8f8, 0.3));

  const skyMesh = new Mesh(tg(new SphereGeometry(13500, 32, 20)), tm(new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false,
    uniforms: { uSunDir: { value: SUN_DIR.clone() }, uZenith: { value: new Color(0x1b66bd) }, uMid: { value: new Color(0x63b2e8) }, uHorizon: { value: new Color(FOG_COLOR) }, uSunGlow: { value: new Color(0xffdfa8) } },
    vertexShader: 'varying vec3 vD;void main(){vD=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: 'uniform vec3 uSunDir,uZenith,uMid,uHorizon,uSunGlow;varying vec3 vD;void main(){vec3 d=normalize(vD);float h=clamp(d.y,0.,1.),sc=max(dot(d,normalize(uSunDir)),0.);gl_FragColor=vec4(mix(mix(uHorizon,uMid,smoothstep(0.,.22,h)),uZenith,smoothstep(.18,.78,h))+uSunGlow*pow(sc,6.)*.28+vec3(1.,.94,.78)*pow(sc,96.)*.85+vec3(1.,.98,.9)*smoothstep(.99935,.99975,sc)*1.8,1.);}',
  })));
  skyMesh.frustumCulled = false; worldGroup.add(skyMesh);

  const { normalMap, roughnessMap } = createMicroTextures(); tt(normalMap); tt(roughnessMap);
  const terrainMat = tm(new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.02, normalMap, roughnessMap, normalScale: new Vector2(0.24, 0.24) }));
  const patchBounds = [], tmpCol = new Color(), lavaCol = new Color(0xd9380f);

  for (const isl of ISLANDS) {
    const [size, segs] = PATCH_CFG[isl.id] || [isl.radius * 2.1, 100];
    const geo = tg(new PlaneGeometry(size, size, segs, segs)).rotateX(-PI / 2), pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) { const wx = pos.getX(i) + isl.x, wz = pos.getZ(i) + isl.z; pos.setXYZ(i, wx, computeTerrainHeight(wx, wz), wz); }
    geo.computeVertexNormals();
    const norm = geo.attributes.normal, cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i), wy = pos.getY(i), wz = pos.getZ(i);
      colorVertex(wx, wy, wz, norm.getY(i), isl.id, tmpCol);
      if (isl.isVolcano) { const cr = hypot(wx - MOUNT_API.x, wz - MOUNT_API.z); if (cr < 105 && wy < 435) tmpCol.lerp(lavaCol, smoothstep(105, 35, cr) * 0.65); }
      cols[i * 3] = tmpCol.r; cols[i * 3 + 1] = tmpCol.g; cols[i * 3 + 2] = tmpCol.b;
    }
    geo.setAttribute('color', new BufferAttribute(cols, 3));
    const mesh = new Mesh(geo, terrainMat); mesh.castShadow = mesh.receiveShadow = true; worldGroup.add(mesh);
    patchBounds.push([isl.x - size * 0.5, isl.x + size * 0.5, isl.z - size * 0.5, isl.z + size * 0.5]);
  }

  const seaGeo = tg(new PlaneGeometry(10000, 10000, 64, 64)).rotateX(-PI / 2), sPos = seaGeo.attributes.position, sCols = new Float32Array(sPos.count * 3);
  for (let i = 0; i < sPos.count; i++) {
    const wx = sPos.getX(i), wz = sPos.getZ(i), wy = computeTerrainHeight(wx, wz);
    sPos.setY(i, wy); colorVertex(wx, wy, wz, 1, null, tmpCol);
    sCols[i * 3] = tmpCol.r; sCols[i * 3 + 1] = tmpCol.g; sCols[i * 3 + 2] = tmpCol.b;
  }
  seaGeo.setAttribute('color', new BufferAttribute(sCols, 3));
  const oldIdx = seaGeo.index.array, filtIdx = [];
  for (let i = 0; i < oldIdx.length; i += 3) {
    const a = oldIdx[i], b = oldIdx[i + 1], c = oldIdx[i + 2];
    const cx = (sPos.getX(a) + sPos.getX(b) + sPos.getX(c)) / 3, cz = (sPos.getZ(a) + sPos.getZ(b) + sPos.getZ(c)) / 3;
    if (!patchBounds.some(([x0, x1, z0, z1]) => cx > x0 + 12 && cx < x1 - 12 && cz > z0 + 12 && cz < z1 - 12)) filtIdx.push(a, b, c);
  }
  seaGeo.setIndex(filtIdx); seaGeo.computeVertexNormals();
  addPart(worldGroup, seaGeo, terrainMat, 0, 0, 0, false).receiveShadow = true;

  const lavaTex = tt(createLavaTex());
  const lavaMat = stdM(0xffffff, 0.45, { map: lavaTex, emissiveMap: lavaTex, emissive: 0xff4a08, emissiveIntensity: 2.3 });
  addPart(worldGroup, new CircleGeometry(76, 28).rotateX(-PI / 2), lavaMat, MOUNT_API.x, 385, MOUNT_API.z, false);
  const lavaLight = new THREE.PointLight(0xff5511, 2.4, 420, 1.5); lavaLight.position.set(MOUNT_API.x, 412, MOUNT_API.z); worldGroup.add(lavaLight);

  const { tex: depthTex, span: depthSpan, half: depthHalf } = createDepthTex(); tt(depthTex);
  const oceanMat = tm(new ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime: { value: 0 }, uSunDir: { value: SUN_DIR.clone() }, uDepthMap: { value: depthTex }, uMapSpan: { value: depthSpan }, uMapHalf: { value: depthHalf },
      uDeep: { value: new Color(0x093e6d) }, uMid: { value: new Color(0x0f749c) }, uLagoon: { value: new Color(0x22c4ba) },
      uSky: { value: new Color(0x88c8f0) }, uFogColor: { value: new Color(FOG_COLOR) }, uFogDensity: { value: FOG_DENSITY },
    },
    vertexShader: 'uniform float uTime;varying vec3 vW;void main(){vec4 wp=modelMatrix*vec4(position,1.);wp.y+=sin(dot(wp.xz,vec2(.017,.009))+uTime*1.1)*.22+cos(dot(wp.xz,vec2(-.011,.019))-uTime*.9)*.16;vW=wp.xyz;gl_Position=projectionMatrix*viewMatrix*wp;}',
    fragmentShader: `uniform float uTime,uMapSpan,uMapHalf,uFogDensity;uniform vec3 uSunDir,uDeep,uMid,uLagoon,uSky,uFogColor;uniform sampler2D uDepthMap;varying vec3 vW;
      float wF(vec2 p,float t){return sin(dot(p,vec2(.052,.023))+t*1.15)*.4+cos(dot(p,vec2(-.031,.067))-t*.95)*.35+sin(dot(p,vec2(.095,-.071))+t*1.45)*.18+cos(dot(p,vec2(.145,.118))-t*1.85)*.09;}
      void main(){
        vec2 uv=(vW.xz+uMapHalf)/uMapSpan;float inM=step(0.,uv.x)*step(uv.x,1.)*step(0.,uv.y)*step(uv.y,1.);
        vec4 ds=texture2D(uDepthMap,clamp(uv,0.,1.));float dN=mix(1.,ds.r,inM),foam=ds.g*inM;if(ds.b*inM>.72&&foam<.08)discard;
        float dist=length(cameraPosition-vW),att=smoothstep(1400.,120.,dist)*.28+.04;
        float hC=wF(vW.xz,uTime),hX=wF(vW.xz+vec2(1.2,0.),uTime),hZ=wF(vW.xz+vec2(0.,1.2),uTime);
        vec3 N=normalize(vec3((hC-hX)*att,1.,(hC-hZ)*att)),V=normalize(cameraPosition-vW),L=normalize(uSunDir),H=normalize(L+V);
        vec3 col=mix(mix(uLagoon,uMid,smoothstep(.05,.48,dN)),uDeep,smoothstep(.45,.96,dN));
        col=mix(col,uSky,clamp(pow(1.-max(dot(N,V),0.),4.)*.65,.04,.7))+vec3(1.,.93,.76)*(pow(max(dot(N,H),0.),140.)*1.35+pow(max(dot(N,H),0.),24.)*.16);
        col=mix(col,vec3(.92,.98,1.),clamp(smoothstep(.42,.94,foam)*(.5+.5*sin(dot(vW.xz,vec2(.08,.06))-uTime*2.+hC*2.5))*.72,0.,.8));
        gl_FragColor=vec4(mix(col,uFogColor,clamp(1.-exp(-uFogDensity*uFogDensity*dist*dist),0.,1.)),mix(.84,.98,smoothstep(0.,.35,dN)));
      }`,
  }));
  const oceanMesh = new Mesh(tg(new PlaneGeometry(16000, 16000, 72, 72)).rotateX(-PI / 2), oceanMat);
  oceanMesh.frustumCulled = false; worldGroup.add(oceanMesh);

  // Airport & Markings
  const airportGroup = new Group(); worldGroup.add(airportGroup);
  const po = (f, u) => ({ polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: u });
  addPart(airportGroup, new PlaneGeometry(RUNWAY.width, RUNWAY.length).rotateX(-PI / 2), stdM(0xffffff, 0.85, { map: tt(createAsphaltTex()), metalness: 0.05, ...po(-1, -2) }), 0, RUNWAY.elevation + 0.05, 0, false).receiveShadow = true;

  const apronParts = [
    new PlaneGeometry(58, 360).rotateX(-PI / 2).translate(54, RUNWAY.elevation + 0.04, 0),
    new PlaneGeometry(14, 780).rotateX(-PI / 2).translate(38, RUNWAY.elevation + 0.04, 0),
    ...[-380, 0, 380].map((tz) => new PlaneGeometry(24, 18).rotateX(-PI / 2).translate(28, RUNWAY.elevation + 0.04, tz)),
  ];
  addPart(airportGroup, mergeGeos(apronParts), stdM(0x353941, 0.88, po(-1, -1)), 0, 0, 0, false).receiveShadow = true;

  const whiteP = [], yellowP = [], addR = (a, x, y, z, w, l) => a.push(new PlaneGeometry(w, l).rotateX(-PI / 2).translate(x, y, z)), RE = RUNWAY.elevation + 0.08;
  addR(whiteP, -16.8, RE, 0, 0.9, 892); addR(whiteP, 16.8, RE, 0, 0.9, 892);
  for (let z = -370; z <= 370; z += 42) addR(whiteP, 0, RE, z, 0.9, 24);
  for (const ez of [436, -436]) {
    for (let k = -4; k <= 4; k++) if (k !== 0) addR(whiteP, k * 3.1, RE, ez, 1.5, 22);
    addR(whiteP, -7.5, RE, ez > 0 ? 310 : -310, 2.4, 28); addR(whiteP, 7.5, RE, ez > 0 ? 310 : -310, 2.4, 28);
  }
  addR(yellowP, 38, RE, 0, 0.5, 760);
  for (const tz of [-380, 0, 380]) addR(yellowP, 26, RE, tz, 24, 0.5);
  airportGroup.add(new Mesh(tg(mergeGeos(whiteP)), basM(0xf4f7f9, po(-2, -4))), new Mesh(tg(mergeGeos(yellowP)), basM(0xf0be2e, po(-2, -4))));
  for (const [label, zPos, rotY] of [['36', 402, 0], ['18', -402, PI]]) {
    addPart(airportGroup, new PlaneGeometry(11, 14).rotateX(-PI / 2).rotateY(rotY), basM(0xffffff, { map: tt(createNumberTex(label)), transparent: true, ...po(-3, -5) }), 0, RUNWAY.elevation + 0.09, zPos, false);
  }

  const concreteMat = stdM(0xe8e4dc, 0.78), towerGrp = new Group(); towerGrp.position.set(98, RUNWAY.elevation, -60);
  addPart(towerGrp, new CylinderGeometry(3.2, 4.4, 24, 10), concreteMat, 0, 12, 0);
  addPart(towerGrp, new CylinderGeometry(6.2, 4.0, 2.2, 10), concreteMat, 0, 24.5, 0);
  addPart(towerGrp, new CylinderGeometry(6.4, 5.4, 4.2, 10), stdM(0x44f0a8, 0.15, { emissive: 0x18c47a, emissiveIntensity: 0.7, metalness: 0.4, transparent: true, opacity: 0.86 }), 0, 27.6, 0, false);
  addPart(towerGrp, new CylinderGeometry(7.0, 6.8, 1.1, 10), stdM(0x355068, 0.55, { metalness: 0.3 }), 0, 30.2, 0);
  const radarMast = addPart(towerGrp, new BoxGeometry(4.2, 0.55, 0.9), concreteMat, 0, 32, 0, false);
  const beaconMat = basM(0xff3b28); addPart(towerGrp, new SphereGeometry(0.55, 10, 8), beaconMat, 0, 33.4, 0, false);
  airportGroup.add(towerGrp);

  const hangarMat = stdM(0xdce2e6, 0.7), hangarRoofMat = stdM(0xd9603b, 0.55, { metalness: 0.25 }), hangarBayMat = basM(0x3b2c1a);
  for (const hz of [42, 118]) {
    const hg = new Group(); hg.position.set(100, RUNWAY.elevation, hz);
    addPart(hg, new BoxGeometry(24, 9.5, 34), hangarMat, 0, 4.75, 0);
    addPart(hg, new CylinderGeometry(12.6, 12.6, 34.4, 14, 1, false, 0, PI), hangarRoofMat, 0, 9.5, 0).rotation.set(0, PI / 2, PI / 2);
    addPart(hg, new PlaneGeometry(22, 7.6), hangarBayMat, -12.06, 3.8, 0, false).rotation.y = -PI / 2;
    airportGroup.add(hg);
  }

  addPart(airportGroup, new CylinderGeometry(0.14, 0.2, 8.5, 8), concreteMat, -27, RUNWAY.elevation + 4.25, 335);
  const sockPivot = new Group(); sockPivot.position.set(-27, RUNWAY.elevation + 8.3, 335);
  const sockMats = [stdM(0xff5a1f, 0.6, { side: DoubleSide }), stdM(0xf7f7f7, 0.6, { side: DoubleSide })];
  const sockSegments = Array.from({ length: 4 }, (_, s) => {
    const seg = addPart(sockPivot, new CylinderGeometry(0.355 - s * 0.065, 0.42 - s * 0.065, 0.85, 10, 1, true), sockMats[s % 2], 0.45 + s * 0.82, 0, 0, false);
    seg.rotation.z = -PI / 2; return seg;
  });
  airportGroup.add(sockPivot);

  const lightPos = [], lightCol = [];
  for (let z = -440; z <= 440; z += 44) { lightPos.push([-18.8, RUNWAY.elevation + 0.35, z], [18.8, RUNWAY.elevation + 0.35, z]); lightCol.push(0xfff4c2, 0xfff4c2); }
  for (let x = -16; x <= 16; x += 4) { lightPos.push([x, RUNWAY.elevation + 0.35, 450], [x, RUNWAY.elevation + 0.35, -450]); lightCol.push(0x36ff78, 0xff3b30); }
  const edgeLights = new InstancedMesh(tg(new SphereGeometry(0.32, 6, 5)), basM(0xffffff), lightPos.length);
  const lm = new Matrix4(), lc = new Color();
  for (let i = 0; i < lightPos.length; i++) { lm.makeTranslation(...lightPos[i]); edgeLights.setMatrixAt(i, lm); edgeLights.setColorAt(i, lc.setHex(lightCol[i])); }
  edgeLights.instanceMatrix.needsUpdate = true; if (edgeLights.instanceColor) edgeLights.instanceColor.needsUpdate = true;
  airportGroup.add(edgeLights);

  const papiLights = Array.from({ length: 4 }, (_, i) => {
    const pMat = basM(i < 2 ? 0xffffff : 0xff2c22);
    addPart(airportGroup, new SphereGeometry(0.68, 8, 6), pMat, -24 - i * 3.8, RUNWAY.elevation + 0.75, 380, false);
    return pMat;
  });

  // Coastal Villages
  const woodP = [], wallP = [], thatchP = [], lampP = [], boats = [], rngV = createRng(404);
  const boatHullMat = stdM(0xf0ece1, 0.65), boatTrimMat = stdM(0x1b8b8e, 0.6);
  for (const isl of ISLANDS) {
    if (!isl.hasVillage) continue;
    const tAng = isl.id === 'coral-cove' ? 2.4 : isl.id === 'emerald-atoll' ? 0.85 : 1.55;
    for (let k = 0, placed = 0; k < 160 && placed < 5; k++) {
      const ang = tAng + (rngV() - 0.5) * 1.15, dist = isl.radius * (0.28 + rngV() * 0.56);
      const vx = isl.x + cos(ang) * dist, vz = isl.z + sin(ang) * dist, h = computeTerrainHeight(vx, vz);
      if (h < 0.6 || h > 4.2) continue;
      const rotY = atan2(isl.z - vz, isl.x - vx) + (rngV() - 0.5) * 0.4, bH = max(h + 1.4, 2.2);
      for (const [sx, sz] of [[-2.1, -2.1], [2.1, -2.1], [-2.1, 2.1], [2.1, 2.1]]) {
        woodP.push(new CylinderGeometry(0.14, 0.14, bH - (h - 0.8), 6).translate(vx + sx * cos(rotY) - sz * sin(rotY), (bH + h - 0.8) * 0.5, vz + sx * sin(rotY) + sz * cos(rotY)));
      }
      woodP.push(new BoxGeometry(5.2, 0.35, 5.2).rotateY(rotY).translate(vx, bH, vz));
      wallP.push(new BoxGeometry(4.0, 2.6, 4.0).rotateY(rotY).translate(vx, bH + 1.45, vz));
      thatchP.push(new ConeGeometry(3.5, 2.2, 4).rotateY(rotY + PI / 4).translate(vx, bH + 3.8, vz));
      lampP.push(new SphereGeometry(0.28, 6, 5).translate(vx + cos(rotY) * 2.2, bH + 2.0, vz + sin(rotY) * 2.2));
      if (placed === 0) {
        const pAng = atan2(-cos(ang), -sin(ang)), px = vx + cos(ang) * 14, pz = vz + sin(ang) * 14;
        woodP.push(new BoxGeometry(2.6, 0.3, 28).rotateY(pAng).translate(px, 1.5, pz));
        for (let p = -10; p <= 12; p += 5.5) {
          const lx = px + sin(pAng) * p, lz = pz + cos(pAng) * p;
          woodP.push(new CylinderGeometry(0.16, 0.16, 3.8, 6).translate(lx, 0.6, lz));
          if (p > 4) lampP.push(new SphereGeometry(0.32, 6, 5).translate(lx, 2.55, lz));
        }
      }
      placed++;
    }
    for (let k = 0, bp = 0; k < 90 && bp < 3; k++) {
      const ang = tAng + (rngV() - 0.5) * 1.1, dist = isl.radius * (0.35 + rngV() * 0.55);
      const bx = isl.x + cos(ang) * dist, bz = isl.z + sin(ang) * dist, h = computeTerrainHeight(bx, bz);
      if (h > -0.4 || h < -5.5) continue;
      const bg = new Group();
      addPart(bg, new BoxGeometry(2.1, 0.9, 6.2), boatHullMat, 0, 0.25, 0);
      addPart(bg, new BoxGeometry(1.5, 0.95, 2.2), boatTrimMat, 0, 1.0, -0.4, false);
      bg.position.set(bx, 0.05, bz); bg.rotation.y = rngV() * PI * 2;
      worldGroup.add(bg); boats.push({ mesh: bg, phase: rngV() * PI * 2 }); bp++;
    }
  }
  for (const [parts, color, rough, basic] of [[woodP, 0x7c5334, 0.88, false], [wallP, 0xefe3c8, 0.8, false], [thatchP, 0xb85832, 0.78, false], [lampP, 0xffc864, 1, true]]) {
    if (!parts.length) continue;
    const m = new Mesh(tg(mergeGeos(parts)), basic ? basM(color) : stdM(color, rough));
    if (!basic) m.castShadow = m.receiveShadow = true;
    worldGroup.add(m);
  }

  // Lush Tropical Forests
  const MAX_PALMS = Math.ceil(GRAPHICS_PRESETS.high.treeCount * 0.52), MAX_CANOPY = GRAPHICS_PRESETS.high.treeCount - MAX_PALMS;
  const trunkGeo = tg(new CylinderGeometry(0.18, 0.34, 8.2, 6, 5).translate(0, 4.1, 0));
  const tPos = trunkGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) tPos.setX(i, tPos.getX(i) + pow(tPos.getY(i) / 8.2, 1.8) * 1.15);
  trunkGeo.computeVertexNormals();
  const crownGeo = tg(mergeGeos(Array.from({ length: 7 }, (_, f) => new ConeGeometry(0.95, 4.6, 4, 2).scale(1, 1, 0.26).rotateZ(-PI * 0.36).translate(2.1, 0.35, 0).rotateY((f / 7) * PI * 2))));
  const canopyGeo = tg(mergeGeos([[0, 3.2, 0, 3.4], [2.1, 2.4, 1.4, 2.4], [-2.0, 2.5, -1.3, 2.5], [0.4, 4.6, -0.5, 2.2]].map(([cx, cy, cz, r]) => new IcosahedronGeometry(r, 1).translate(cx, cy, cz))));
  const palmTrunks = new InstancedMesh(trunkGeo, stdM(0x6b4f39, 0.9), MAX_PALMS);
  const palmCrowns = new InstancedMesh(crownGeo, stdM(0xffffff, 0.72), MAX_PALMS);
  const jungleCanopies = new InstancedMesh(canopyGeo, stdM(0xffffff, 0.86), MAX_CANOPY);

  const rngTree = createRng(777), dummy = new Object3D(), tCol = new Color();
  let palmIdx = 0, canopyIdx = 0;
  for (let tries = 0; tries < 14000 && (palmIdx < MAX_PALMS || canopyIdx < MAX_CANOPY); tries++) {
    const isl = ISLANDS[floor(rngTree() * ISLANDS.length)], ang = rngTree() * PI * 2, dist = sqrt(rngTree()) * isl.radius * 0.92;
    const tx = isl.x + cos(ang) * dist, tz = isl.z + sin(ang) * dist;
    if ((abs(tx) < 140 && abs(tz) < 580) || (abs(tx) < 120 && tz >= 450 && tz < 880)) continue;
    const h = computeTerrainHeight(tx, tz);
    if (h <= 4.8 || h >= 175 || computeSurfaceType(tx, tz) !== 'grass') continue;
    if (h > 25 && fbm2D(tx * 0.0055, tz * 0.0055, 888, 2) < 0.36 && rngTree() < 0.72) continue;
    if (palmIdx < MAX_PALMS && (h < 38 || rngTree() < 0.38)) {
      const sc = 1.75 + rngTree() * 1.15, rot = rngTree() * PI * 2;
      dummy.position.set(tx, h - 0.5, tz); dummy.rotation.set(0, rot, 0); dummy.scale.setScalar(sc); dummy.updateMatrix();
      palmTrunks.setMatrixAt(palmIdx, dummy.matrix);
      dummy.position.set(tx + cos(-rot) * 1.15 * sc, h - 0.5 + 8.0 * sc, tz + sin(-rot) * 1.15 * sc); dummy.updateMatrix();
      palmCrowns.setMatrixAt(palmIdx, dummy.matrix);
      palmCrowns.setColorAt(palmIdx++, tCol.setHSL(0.28 + rngTree() * 0.06, 0.62, 0.24 + rngTree() * 0.1));
    } else if (canopyIdx < MAX_CANOPY) {
      const sc = 2.1 + rngTree() * 1.65;
      dummy.position.set(tx, h - 0.8, tz); dummy.rotation.set(0, rngTree() * PI * 2, 0); dummy.scale.setScalar(sc); dummy.updateMatrix();
      jungleCanopies.setMatrixAt(canopyIdx, dummy.matrix);
      jungleCanopies.setColorAt(canopyIdx++, tCol.setHSL(0.31 + rngTree() * 0.05, 0.56, 0.17 + rngTree() * 0.09));
    }
  }
  for (const m of [palmTrunks, palmCrowns, jungleCanopies]) {
    m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; worldGroup.add(m);
  }

  // Clouds, Shadows & Volcanic Smoke
  const MAX_CLOUDS = GRAPHICS_PRESETS.high.cloudCount, PUFFS = 4, SMOKE_COUNT = 22;
  const cloudMesh = new InstancedMesh(tg(new IcosahedronGeometry(1, 2)), stdM(0xffffff, 0.92, { emissive: 0xffeede, emissiveIntensity: 0.18, transparent: true, opacity: 0.9 }), MAX_CLOUDS * PUFFS);
  const cloudShadowMesh = new InstancedMesh(tg(new CircleGeometry(1, 14).rotateX(-PI / 2)), basM(0x0b2538, { transparent: true, opacity: 0.14, depthWrite: false }), MAX_CLOUDS);
  const smokeMesh = new InstancedMesh(tg(new IcosahedronGeometry(1, 1)), stdM(0xbab3ae, 1, { emissive: 0x3b1f14, emissiveIntensity: 0.35, transparent: true, opacity: 0.58, depthWrite: false }), SMOKE_COUNT);
  cloudMesh.frustumCulled = cloudShadowMesh.frustumCulled = smokeMesh.frustumCulled = false;
  const rngC = createRng(1337);
  const clouds = Array.from({ length: MAX_CLOUDS }, () => ({
    x: (rngC() - 0.5) * 7600, y: 440 + rngC() * 380, z: (rngC() - 0.5) * 7600, speed: 5 + rngC() * 7,
    puffs: Array.from({ length: PUFFS }, (_, p) => ({ ox: p ? (rngC() - 0.5) * 95 : 0, oy: p ? (rngC() - 0.5) * 24 : 6, oz: p ? (rngC() - 0.5) * 75 : 0, sx: 48 + rngC() * 48, sy: 18 + rngC() * 18, sz: 42 + rngC() * 44 })),
  }));
  worldGroup.add(cloudMesh, cloudShadowMesh, smokeMesh);

  let activeClouds = MAX_CLOUDS;
  function setQuality(q) {
    const preset = GRAPHICS_PRESETS[q] || GRAPHICS_PRESETS.high, ratio = preset.treeCount / GRAPHICS_PRESETS.high.treeCount;
    palmTrunks.count = palmCrowns.count = min(palmIdx, round(palmIdx * ratio));
    jungleCanopies.count = min(canopyIdx, round(canopyIdx * ratio));
    palmTrunks.castShadow = palmCrowns.castShadow = jungleCanopies.castShadow = jungleCanopies.receiveShadow = q !== 'low';
    activeClouds = min(MAX_CLOUDS, preset.cloudCount);
    cloudMesh.count = activeClouds * PUFFS; cloudShadowMesh.count = activeClouds;
    if (sunLight.shadow.mapSize.x !== preset.shadowMapSize) {
      sunLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      if (sunLight.shadow.map) { sunLight.shadow.map.dispose(); sunLight.shadow.map = null; }
    }
  }
  setQuality(quality);

  function update(dt, elapsed, playerPos) {
    oceanMat.uniforms.uTime.value = elapsed;
    lavaMat.emissiveIntensity = 2.0 + sin(elapsed * 2.4) * 0.45;
    lavaLight.intensity = 2.2 + sin(elapsed * 3.1) * 0.4;
    radarMast.rotation.y = elapsed * 1.4;
    beaconMat.color.setHex((elapsed % 1.4) < 0.16 ? 0xff4028 : 0x55120c);
    sockPivot.rotation.y = 0.35 + sin(elapsed * 1.7) * 0.12;
    for (let s = 0; s < sockSegments.length; s++) sockSegments[s].position.y = sin(elapsed * 7.5 - s * 1.1) * (0.04 + s * 0.035) - s * 0.05;
    for (const b of boats) {
      b.mesh.position.y = 0.05 + sin(elapsed * 1.6 + b.phase) * 0.14;
      b.mesh.rotation.z = sin(elapsed * 1.3 + b.phase) * 0.045; b.mesh.rotation.x = cos(elapsed * 1.1 + b.phase) * 0.03;
    }
    if (playerPos) {
      const dz = playerPos.z - 380, dy = playerPos.y - RUNWAY.elevation;
      if (dz > 20 && dy > 0) {
        const ang = (atan2(dy, dz) * 180) / PI;
        [7.0, 8.3, 9.7, 11.0].forEach((thr, i) => papiLights[i].color.setHex(ang >= thr ? 0xffffff : 0xff2820));
      }
      const texel = (shadowSpan * 2) / sunLight.shadow.mapSize.x;
      const sx = round(playerPos.x / texel) * texel, sz = round(playerPos.z / texel) * texel;
      sunLight.target.position.set(sx, 0, sz); sunLight.position.set(sx + SUN_DIR.x * 1200, SUN_DIR.y * 1200, sz + SUN_DIR.z * 1200);
    }
    for (let c = 0, inst = 0; c < activeClouds; c++) {
      const cl = clouds[c]; cl.x += cl.speed * dt; if (cl.x > 4000) cl.x = -4000;
      for (const pf of cl.puffs) {
        dummy.position.set(cl.x + pf.ox, cl.y + pf.oy, cl.z + pf.oz); dummy.rotation.set(0, 0, 0); dummy.scale.set(pf.sx, pf.sy, pf.sz); dummy.updateMatrix();
        cloudMesh.setMatrixAt(inst++, dummy.matrix);
      }
      dummy.position.set(cl.x - (SUN_DIR.x / SUN_DIR.y) * cl.y, 0.45, cl.z - (SUN_DIR.z / SUN_DIR.y) * cl.y);
      dummy.rotation.set(0, 0, 0); dummy.scale.set(95, 1, 75); dummy.updateMatrix(); cloudShadowMesh.setMatrixAt(c, dummy.matrix);
    }
    cloudMesh.instanceMatrix.needsUpdate = cloudShadowMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < SMOKE_COUNT; i++) {
      const life = (elapsed * 0.085 + i / SMOKE_COUNT) % 1, sc = 16 + life * 72, drift = life * 165;
      dummy.position.set(MOUNT_API.x + drift * 0.8 + sin(life * 5 + i) * 14, 396 + life * 340, MOUNT_API.z - drift * 0.45 + cos(life * 4 + i) * 12);
      dummy.rotation.set(life * 1.2, i * 0.7, 0); dummy.scale.set(sc, sc * 0.72, sc); dummy.updateMatrix(); smokeMesh.setMatrixAt(i, dummy.matrix);
    }
    smokeMesh.instanceMatrix.needsUpdate = true;
  }

  update(0, 0, null);
  return {
    update, getTerrainHeight: computeTerrainHeight, getSurfaceType: computeSurfaceType, setQuality, getSunDirection: () => SUN_DIR.clone(),
    dispose() { scene.remove(worldGroup); for (const g of disp.g) g.dispose(); for (const m of disp.m) m.dispose(); for (const t of disp.t) t.dispose(); },
  };
}
