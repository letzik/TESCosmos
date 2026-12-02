// Nirn (Milestone 13): the one finite ball. Kirkbride, "Cosmology": "Nirn is a finite ball of
// matter and magic made from all of the god planets"; it is the hub of the Wheel. No Phi, no
// unfolding: a sphere of sea-level radius 1000 in canonical local units (sigma = 5.2 in Mundus).
//
// Geography: Tamriel is laid out after the current in-game map of Tamriel (tamrielMask.ts),
// projected about the Imperial City at the centre of the world map. Atmora lies north, Akavir
// east, sunken Yokuda west and Pyandonea south, as our own rough blobs. The eight Towers stand at
// their lore sites (UESP Lore:The Towers), read off the same map: Ada-Mantia on Balfiera in the
// Iliac Bay, the Red Tower (Red Mountain), White-Gold (the Imperial City), Crystal-Like-Law
// (Summerset), Snow Throat (the Throat of the World), Green-Sap (Valenwood), Orichalc (drowned
// Yokuda), Walk-Brass (Rimmen, where Numidium was raised; it refuted itself).

import * as THREE from 'three';
import { BODIES } from '../cosmos/mundus';
import { SPOKES } from '../cosmos/wheel';
import { clamp, fbm3, mix, ridged3, smoothstep } from '../math/noise';
import { type Vec3, cross, dot, normalize, sub } from '../math/vec';
import { PlaneWorld } from './planeWorld';
import { TAMRIEL_MASK_N, decodeTamrielMask } from './tamrielMask';

export const NIRN_RADIUS_CANON = 1000;
/** Top of Nirn's atmosphere and Rayleigh scale height, canonical units. */
export const NIRN_ATMO_TOP = 1045;
export const NIRN_SCALE_HEIGHT = 9;

const nirnBody = BODIES.find((b) => b.name === 'Nirn')!;

/** Nirn's frame: the same machinery as a plane (centre, sigma, spin), minus Phi. */
export const NIRN = new PlaneWorld({
  name: 'Nirn',
  kind: 'living',
  centreM: nirnBody.position,
  radius: nirnBody.radius,
  spinRate: 1,
  spinPhase: 5,
  atmosphere: true,
});

/**
 * Unit direction (Nirn-local) of a longitude/latitude in degrees. Lat +90 = local +y; east is
 * -z at lon 0, so that, seen from outside with north up, east lies to the right (x, y, z is
 * right-handed). Revised 2026-12-02: east was +z, which drew the world mirrored.
 */
export function lonLatToDir(lonDeg: number, latDeg: number): Vec3 {
  const lon = (lonDeg * Math.PI) / 180;
  const lat = (latDeg * Math.PI) / 180;
  return [Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon)];
}

export function dirToLonLat(d: Vec3): [number, number] {
  return [(Math.atan2(-d[2], d[0]) * 180) / Math.PI, (Math.asin(Math.max(-1, Math.min(1, d[1]))) * 180) / Math.PI];
}

export interface TowerSite {
  readonly tower: string;
  readonly plane: string;
  readonly lon: number;
  readonly lat: number;
  readonly broken?: boolean;
  /** Under the sea (Orichalc sank with Yokuda). */
  readonly sunken?: boolean;
}

// --- Tamriel from the map ------------------------------------------------------------------
//
// Tamriel's coasts come from a 240x240 land mask traced from the current in-game map of Tamriel
// (tamrielMask.ts). The map is laid on the sphere by an azimuthal-equidistant projection about
// the Imperial City, so shapes and distances keep their proportions near the centre. Map cell
// (x, y), x east and y south, sits at geodesic offset ((x - X0) k, (Y0 - y) k) from the centre.

/** Map cell of the projection centre (the Imperial City's isle in Lake Rumare). */
const MAP_X0 = 129;
const MAP_Y0 = 116;
/** Projection centre on Nirn: Tamriel spans about lon -34..28, lat -10..34. */
const MAP_LON0 = 0;
const MAP_LAT0 = 12;
/** Degrees of arc per map cell. */
const MAP_DEG = 0.3;
const MAP_K = (MAP_DEG * Math.PI) / 180;

const MAP_C = lonLatToDir(MAP_LON0, MAP_LAT0);
/** Local east and north at the centre (d/dlon and d/dlat of lonLatToDir). */
const MAP_E: Vec3 = normalize(sub(lonLatToDir(MAP_LON0 + 1e-3, MAP_LAT0), lonLatToDir(MAP_LON0 - 1e-3, MAP_LAT0)));
const MAP_N: Vec3 = normalize(cross(MAP_C, MAP_E));

/** Nirn-local direction of a map cell (fractional cells allowed). */
export function mapCellToDir(x: number, y: number): Vec3 {
  const e = (x - MAP_X0) * MAP_K;
  const n = (MAP_Y0 - y) * MAP_K;
  const r = Math.hypot(e, n);
  if (r < 1e-12) return MAP_C;
  const s = Math.sin(r) / r;
  const c = Math.cos(r);
  return normalize([
    c * MAP_C[0] + s * (e * MAP_E[0] + n * MAP_N[0]),
    c * MAP_C[1] + s * (e * MAP_E[1] + n * MAP_N[1]),
    c * MAP_C[2] + s * (e * MAP_E[2] + n * MAP_N[2]),
  ]);
}

export function mapCellToLonLat(x: number, y: number): [number, number] {
  return dirToLonLat(mapCellToDir(x, y));
}

/** Map cell of a Nirn-local unit direction (inverse of mapCellToDir). */
export function dirToMapCell(p: Vec3): [number, number] {
  const r = Math.acos(clamp(dot(p, MAP_C), -1, 1));
  const e = dot(p, MAP_E);
  const n = dot(p, MAP_N);
  const s = Math.hypot(e, n);
  if (s < 1e-12) return [MAP_X0, MAP_Y0];
  return [MAP_X0 + (r * e) / s / MAP_K, MAP_Y0 - (r * n) / s / MAP_K];
}

/** 1D squared Euclidean distance transform (Felzenszwalb & Huttenlocher). */
function edt1(f: Float64Array, n: number): Float64Array {
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) ** 2 + f[v[k]];
  }
  return d;
}

/** Distance (cells) from each cell to the nearest cell where target[i] is 1. */
function distanceTo(target: Uint8Array, N: number): Float64Array {
  const BIG = 1e12;
  const g = new Float64Array(N * N);
  const col = new Float64Array(N);
  for (let x = 0; x < N; x++) {
    for (let y = 0; y < N; y++) col[y] = target[y * N + x] ? 0 : BIG;
    const d = edt1(col, N);
    for (let y = 0; y < N; y++) g[y * N + x] = d[y];
  }
  const row = new Float64Array(N);
  const out = new Float64Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) row[x] = g[y * N + x];
    const d = edt1(row, N);
    for (let x = 0; x < N; x++) out[y * N + x] = Math.sqrt(d[x]);
  }
  return out;
}

/** Fill sea pockets smaller than `minCells` that the sea cannot reach (specks inside the land). */
function fillSpecks(m: Uint8Array, N: number, minCells: number): void {
  const seen = new Uint8Array(N * N);
  for (let s = 0; s < N * N; s++) {
    if (m[s] || seen[s]) continue;
    const comp: number[] = [s];
    seen[s] = 1;
    for (let i = 0; i < comp.length; i++) {
      const p = comp[i];
      const x = p % N;
      const y = (p / N) | 0;
      if (x > 0 && !m[p - 1] && !seen[p - 1]) (seen[p - 1] = 1), comp.push(p - 1);
      if (x < N - 1 && !m[p + 1] && !seen[p + 1]) (seen[p + 1] = 1), comp.push(p + 1);
      if (y > 0 && !m[p - N] && !seen[p - N]) (seen[p - N] = 1), comp.push(p - N);
      if (y < N - 1 && !m[p + N] && !seen[p + N]) (seen[p + N] = 1), comp.push(p + N);
    }
    if (comp.length < minCells) for (const p of comp) m[p] = 1;
  }
}

/** Signed distance to Tamriel's coast in map cells: positive on land, negative at sea. */
const TAMRIEL_SDF: Float32Array = (() => {
  const N = TAMRIEL_MASK_N;
  const m = decodeTamrielMask();
  fillSpecks(m, N, 4);
  const sea = m.map((v) => 1 - v);
  const toSea = distanceTo(sea, N);
  const toLand = distanceTo(m, N);
  const sdf = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) sdf[i] = m[i] ? toSea[i] - 0.5 : 0.5 - toLand[i];
  // One [1 2 1] pass each way rounds the mask's staircase corners.
  const tmp = new Float32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      tmp[i] = (sdf[x > 0 ? i - 1 : i] + 2 * sdf[i] + sdf[x < N - 1 ? i + 1 : i]) / 4;
    }
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      sdf[i] = (tmp[y > 0 ? i - N : i] + 2 * tmp[i] + tmp[y < N - 1 ? i + N : i]) / 4;
    }
  return sdf;
})();

/** Bilinear signed coast distance at fractional map cell (x, y); beyond the map it keeps falling. */
function tamrielSdf(x: number, y: number): number {
  const N = TAMRIEL_MASK_N;
  const fx = x - 0.5;
  const fy = y - 0.5;
  const cx = clamp(fx, 0, N - 1.001);
  const cy = clamp(fy, 0, N - 1.001);
  const outside = Math.hypot(fx - cx, fy - cy);
  const i = Math.floor(cx);
  const j = Math.floor(cy);
  const tx = cx - i;
  const ty = cy - j;
  const a = TAMRIEL_SDF[j * N + i];
  const b = TAMRIEL_SDF[j * N + i + 1];
  const c = TAMRIEL_SDF[(j + 1) * N + i];
  const d = TAMRIEL_SDF[(j + 1) * N + i + 1];
  return mix(mix(a, b, tx), mix(c, d, tx), ty) - outside;
}

/** Tower sites in map cells, read off the same map (Orichalc, beyond its western edge, in lon/lat). */
const SITE_CELLS: Record<string, [number, number]> = {
  'Ada-Mantia': [46, 84], // Balfiera, the isle in the Iliac Bay
  'Red Tower': [174, 81], // Red Mountain, the heart of Vvardenfell
  'White-Gold': [MAP_X0, MAP_Y0], // the Imperial City's isle in Lake Rumare
  'Crystal-Like-Law': [36, 168], // Summerset Isle
  'Snow Throat': [115, 78], // the Throat of the World
  'Green-Sap': [95, 163], // Falinesti's grove, Valenwood
  'Walk-Brass': [128, 150], // Rimmen, north-east Elsweyr
};

const SITES: Record<string, [number, number, boolean?]> = {
  ...Object.fromEntries(Object.entries(SITE_CELLS).map(([k, [x, y]]) => [k, mapCellToLonLat(x, y)])),
  Orichalc: [-68, 1, true], // drowned Yokuda
};

export const TOWERS: readonly TowerSite[] = SPOKES.map((s) => {
  const [lon, lat, sunken] = SITES[s.tower];
  return { tower: s.tower, plane: s.plane, lon, lat, broken: s.broken, sunken };
});

const TOWER_DIRS: readonly Vec3[] = TOWERS.map((t) => lonLatToDir(t.lon, t.lat));
/** Height of a Tower's needle above its plinth, canonical units. */
export const TOWER_NEEDLE = 5;

// --- Beyond Tamriel ------------------------------------------------------------------------

type Blob = [lon: number, lat: number, rLon: number, rLat: number, weight: number];

/** The other continents: rough blobs of our own (centre, radii in degrees). */
const BLOBS: readonly Blob[] = [
  [0, 63, 26, 9, 1], // Atmora
  [70, 10, 22, 28, 1], // Akavir
  [-15, -55, 14, 8, 1], // Pyandonea
  // Drowned Yokuda: only scattered isles remain
  [-72, 4, 3, 2, 0.8],
  [-64, -3, 2.5, 2, 0.8],
  [-76, -6, 2, 1.5, 0.8],
];

function blobField(lon: number, lat: number): number {
  let f = -0.55;
  const cosLat = Math.cos((lat * Math.PI) / 180);
  for (const [bl, bt, rl, rt, w] of BLOBS) {
    let dl = lon - bl;
    dl = ((dl + 540) % 360) - 180;
    const x = (dl * cosLat) / rl;
    const y = (lat - bt) / rt;
    f += w * Math.exp(-(x * x + y * y) * 1.6);
  }
  return f;
}

// --- Mountains -----------------------------------------------------------------------------

/** Tamriel's ranges as map-cell polylines (height in canonical units). */
const MAP_RANGES: readonly { pts: [number, number][]; h: number }[] = [
  { pts: [[92, 100], [108, 97], [124, 96], [140, 96], [150, 99]], h: 4.5 }, // the Jerall Mountains
  { pts: [[144, 64], [148, 82], [152, 98], [156, 112]], h: 4.5 }, // the Velothi Mountains
  { pts: [[80, 58], [86, 72], [86, 90]], h: 4 }, // the Wrothgarian Mountains
  { pts: [[68, 104], [80, 114], [90, 124]], h: 3 }, // the Dragontail Mountains
  { pts: [[156, 112], [160, 124], [164, 136]], h: 3.5 }, // the Valus Mountains
];

/** Ranges elsewhere, as lon/lat polylines. */
const LONLAT_RANGES: readonly { pts: [number, number][]; h: number }[] = [
  { pts: [[60, 30], [70, 10], [78, -10]], h: 7 }, // Akaviri spine
];

/** Single peaks in map cells: [x, y, height, radius in cells]. */
const PEAKS: readonly [number, number, number, number][] = [
  [174, 81, 9, 3], // Red Mountain
  [115, 78, 12, 3], // the Throat of the World
];

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const t = clamp(((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy), 0, 1);
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

function rangeHeight(ranges: readonly { pts: [number, number][]; h: number }[], px: number, py: number, degPerUnit: number, falloff = 0.35): number {
  let mtn = 0;
  for (const r of ranges) {
    for (let i = 0; i + 1 < r.pts.length; i++) {
      const d = segDist(px, py, r.pts[i][0], r.pts[i][1], r.pts[i + 1][0], r.pts[i + 1][1]) * degPerUnit;
      mtn = Math.max(mtn, r.h * Math.exp(-d * d * falloff));
    }
  }
  return mtn;
}

/** Gaussian weight of a map-cell ellipse, for biomes. */
function region(x: number, y: number, cx: number, cy: number, rx: number, ry: number): number {
  return Math.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2));
}

export interface NirnSample {
  readonly height: number;
  readonly color: readonly [number, number, number];
}

/** Height and colour at (lon, lat). The bake leaves the needles out (`needles` false); the GPU adds them. */
export function nirnSample(lon: number, lat: number, needles = true): NirnSample {
  const seed = 4242;
  const p = lonLatToDir(lon, lat);
  // 3D noise on the unit sphere: no seams, no projection stripes.
  const n = (s: number, oct: number, sd: number) => fbm3(p[0] * s, p[1] * s, p[2] * s, oct, sd);

  // Tamriel: the traced coast, with a little sub-cell wobble (only near the map, to keep the bake fast).
  const [mx0, my0] = dirToMapCell(p);
  const N = TAMRIEL_MASK_N;
  const onMap = mx0 > -12 && my0 > -12 && mx0 < N + 12 && my0 < N + 12;
  let tam = -0.9;
  if (onMap) {
    const sdfDeg = tamrielSdf(mx0, my0) * MAP_DEG + n(45, 3, seed + 5) * 0.15;
    tam = sdfDeg >= 0 ? 0.85 * Math.tanh(sdfDeg / 2.2) : 0.9 * Math.tanh(sdfDeg / 2.5);
  }

  // The rest of the world: warped blobs.
  const warp = n(3, 3, seed + 7) * 3.5;
  const blobs = blobField(lon + warp, lat + warp * 0.6) + n(6, 5, seed) * 0.28;
  const field = Math.max(tam, blobs);

  let h: number;
  if (field > 0) {
    // The ranges meander: their distance is taken at a warped point, and broken up by the ridges.
    let mtn = rangeHeight(LONLAT_RANGES, lon, lat, 1);
    if (onMap && tam > 0) {
      const rx = mx0 + n(14, 2, seed + 31) * 9;
      const ry = my0 + n(14, 2, seed + 32) * 9;
      mtn = Math.max(mtn, rangeHeight(MAP_RANGES, rx, ry, MAP_DEG, 0.6));
    }
    const ridge = ridged3(p[0] * 9, p[1] * 9, p[2] * 9, 4, seed + 3);
    h = 0.4 + field * 3 + mtn * (0.5 + ridge) + ridge * ridge * 1.6;
    for (const [px, py, ph, pr] of PEAKS) h += ph * Math.exp(-((mx0 - px) ** 2 + (my0 - py) ** 2) / (pr * pr));
  } else {
    h = field * 9;
  }
  const hGround = h;
  // The Towers: needles on their sites (Orichalc under the sea), each on a small plinth of land.
  // d is the chord in degrees, as in nirnHeight (nirn.glsl), which adds the needles on the GPU.
  for (let i = 0; i < TOWERS.length; i++) {
    const t = TOWERS[i];
    const c = sub(p, TOWER_DIRS[i]);
    const d2 = dot(c, c) * (180 / Math.PI) ** 2;
    if (d2 >= 1) continue;
    if (t.sunken) h = Math.min(h, -1.5);
    else {
      if (d2 < 0.12) h = Math.max(h, 0.6);
      if (needles) h += TOWER_NEEDLE * Math.exp(-d2 * 30);
    }
  }

  // Colours: latitude temperature, moisture noise, and the provinces' climates from the map.
  const hc = h > 0 ? Math.min(h, Math.max(hGround, 0.6)) : h; // the needles keep their ground's colour
  const skyrim = region(mx0, my0, 116, 70, 34, 20);
  const temp = 1 - Math.abs(lat) / 65 - Math.max(hc, 0) * 0.04 - skyrim * 0.22;
  const valenwood = region(mx0, my0, 95, 162, 20, 20);
  const moist = clamp(0.5 + n(4, 3, seed + 11) * 0.6 + valenwood * 0.35, 0, 1);
  let c: [number, number, number];
  if (hc <= 0) {
    const t = smoothstep(0, 6, -hc);
    c = [mix(0.07, 0.02, t), mix(0.25, 0.07, t), mix(0.45, 0.2, t)];
  } else {
    const grass: [number, number, number] = [0.42, 0.56, 0.26];
    const forest: [number, number, number] = [0.16, 0.34, 0.16];
    const desert: [number, number, number] = [0.78, 0.66, 0.42];
    const tundra: [number, number, number] = [0.62, 0.64, 0.6];
    const snow: [number, number, number] = [0.94, 0.95, 0.98];
    const swamp: [number, number, number] = [0.28, 0.34, 0.2];
    const ash: [number, number, number] = [0.36, 0.31, 0.28];
    const lerp = (a: readonly number[], b: readonly number[], k: number): [number, number, number] => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
    c = lerp(grass, forest, smoothstep(0.45, 0.7, moist));
    const elsweyr = region(mx0, my0, 128, 160, 14, 14);
    const alikr = region(mx0, my0, 52, 112, 20, 9);
    c = lerp(c, desert, clamp(Math.max(elsweyr, alikr) * 1.3 + smoothstep(0.35, 0.15, moist) * smoothstep(0.6, 0.85, temp), 0, 1));
    c = lerp(c, swamp, clamp(region(mx0, my0, 178, 155, 25, 30), 0, 1));
    c = lerp(c, ash, clamp(region(mx0, my0, 174, 82, 11, 12) * 1.2, 0, 1));
    c = lerp(c, tundra, smoothstep(0.45, 0.2, temp));
    c = lerp(c, snow, Math.max(smoothstep(0.2, 0.0, temp), smoothstep(7, 11, hc)));
  }
  return { height: h, color: c };
}

export interface NirnTextures {
  readonly height: THREE.DataTexture;
  readonly color: THREE.DataTexture;
  readonly albedoPixels: Uint8Array;
  readonly bakeMs: number;
}

export const NIRN_TEX_W = 1024;
export const NIRN_TEX_H = 512;

/** Equirectangular bake: u = atan2(z, x)/2pi + 0.5, v = acos(y)/pi (same as equirectUV). */
export function bakeNirn(W = NIRN_TEX_W, H = NIRN_TEX_H): NirnTextures {
  const t0 = performance.now();
  const heights = new Uint16Array(W * H);
  const colors = new Uint8Array(W * H * 4);
  for (let j = 0; j < H; j++) {
    const lat = 90 - ((j + 0.5) / H) * 180;
    for (let i = 0; i < W; i++) {
      const lon = 180 - ((i + 0.5) / W) * 360; // u grows with atan2(z, x) = -lon
      const s = nirnSample(lon, lat, false);
      const k = j * W + i;
      heights[k] = THREE.DataUtils.toHalfFloat(s.height);
      colors[k * 4] = Math.round(s.color[0] * 255);
      colors[k * 4 + 1] = Math.round(s.color[1] * 255);
      colors[k * 4 + 2] = Math.round(s.color[2] * 255);
      colors[k * 4 + 3] = 255;
    }
  }
  const height = new THREE.DataTexture(heights, W, H, THREE.RedFormat, THREE.HalfFloatType);
  const color = new THREE.DataTexture(colors, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  for (const t of [height, color]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    t.colorSpace = THREE.NoColorSpace;
    t.needsUpdate = true;
  }
  return { height, color, albedoPixels: colors, bakeMs: performance.now() - t0 };
}

/** Alignment of a Tower with its plane: 1 when the plane stands in the Tower's zenith. */
export function towerAlignment(t: TowerSite, totalHours: number): number {
  const zenithM = NIRN.dirFromLocal(lonLatToDir(t.lon, t.lat), totalHours);
  const plane = BODIES.find((b) => b.name === t.plane)!;
  return dot(zenithM, normalize(plane.position));
}
