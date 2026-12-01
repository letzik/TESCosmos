// Portable deterministic 2D gradient noise + FBM.
//
// Written to be ported bit-for-bit to Python/numpy (Track B) and closely to GLSL:
//   * the lattice hash uses only 32-bit integer multiply/xor/shift (Math.imul, >>> ; in Python
//     emulate with & 0xFFFFFFFF and signed conversion for the imul inputs),
//   * gradients come from a fixed literal table (no trig), fade is the quintic 6t^5-15t^4+10t^3,
//   * octave rotation uses literal constants.
// Do not swap this for a library noise: identical outputs across languages are the contract.

const D = 0.7071067811865476;
const GRAD_X = [1, -1, 0, 0, D, -D, D, -D];
const GRAD_Y = [0, 0, 1, -1, D, D, -D, -D];

/** 32-bit lattice hash (lowbias32-style finaliser). Returns an unsigned 32-bit integer. */
export function hash2i(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1) ^ 0x2545f491;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

function gradDot(ix: number, iy: number, seed: number, dx: number, dy: number): number {
  const g = hash2i(ix, iy, seed) & 7;
  return GRAD_X[g] * dx + GRAD_Y[g] * dy;
}

/** Gradient noise in roughly [-1, 1]. */
export function noise2(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const u = fade(fx);
  const v = fade(fy);
  const n00 = gradDot(x0, y0, seed, fx, fy);
  const n10 = gradDot(x0 + 1, y0, seed, fx - 1, fy);
  const n01 = gradDot(x0, y0 + 1, seed, fx, fy - 1);
  const n11 = gradDot(x0 + 1, y0 + 1, seed, fx - 1, fy - 1);
  const nx0 = n00 + u * (n10 - n00);
  const nx1 = n01 + u * (n11 - n01);
  return 1.4142135623730951 * (nx0 + v * (nx1 - nx0));
}

// Octave domain rotation (3-4-5 triangle) and lacunarity ~2; literals parse to the same
// IEEE-754 doubles in every language, so keep the operation order when porting.
const RC = 0.8;
const RS = 0.6;
const LACUNARITY = 2.03;

/** Fractal Brownian motion, normalised to roughly [-1, 1]. */
export function fbm2(x: number, y: number, octaves: number, seed: number, gain = 0.5): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let px = x;
  let py = y;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(px, py, seed + i * 1013);
    norm += amp;
    amp *= gain;
    const nx = (RC * px - RS * py) * LACUNARITY;
    const ny = (RS * px + RC * py) * LACUNARITY;
    px = nx + 17.17;
    py = ny - 9.31;
  }
  return sum / norm;
}

/** Ridged FBM in [0, 1]: sharp crests where the base noise crosses zero. */
export function ridged2(x: number, y: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let weight = 1;
  let px = x;
  let py = y;
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(noise2(px, py, seed + i * 1013));
    n *= n;
    n *= weight;
    weight = Math.min(1, Math.max(0, n * 2));
    sum += amp * n;
    norm += amp;
    amp *= 0.5;
    const nx = (RC * px - RS * py) * LACUNARITY;
    const ny = (RS * px + RC * py) * LACUNARITY;
    px = nx + 17.17;
    py = ny - 9.31;
  }
  return sum / norm;
}

export const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
export function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
