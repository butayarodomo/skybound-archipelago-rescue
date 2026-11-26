/**
 * Deterministic PRNG (Mulberry32) and 2D procedural noise utilities.
 */

export function createRng(seed = 1) {
  let state = (Number(seed) || 0) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix, iz, seed) {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function quintic(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Smooth 2D value noise in [0, 1].
 */
export function valueNoise2D(x, z, seed = 1) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = quintic(fx);
  const v = quintic(fz);

  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);

  const x1 = a + (b - a) * u;
  const x2 = c + (d - c) * u;
  return x1 + (x2 - x1) * v;
}

/**
 * Multi-octave fractional Brownian motion in [0, 1].
 */
export function fbm2D(x, z, seed = 1, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  let px = x;
  let pz = z;

  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2D(px * freq, pz * freq, seed + i * 97);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
    // Slight domain rotation per octave avoids axis-aligned grid artifacts.
    const rx = px * 0.8 - pz * 0.6;
    const rz = px * 0.6 + pz * 0.8;
    px = rx + 17.3;
    pz = rz - 11.7;
  }
  return norm > 0 ? sum / norm : 0;
}
