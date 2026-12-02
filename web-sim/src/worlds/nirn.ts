// Nirn (Milestone 13): the one finite ball. Kirkbride, "Cosmology": "Nirn is a finite ball of
// matter and magic made from all of the god planets"; it is the hub of the Wheel. No Phi, no
// unfolding: a sphere of sea-level radius 1000 in canonical local units (sigma = 5.2 in Mundus).
//
// Geography: continents placed after the lore (Tamriel at the centre of the map; Atmora north,
// Akavir east, sunken Yokuda west, Pyandonea south) but drawn as our own rough blobs, not copied
// from any map. The eight Towers stand at their lore sites (UESP Lore:The Towers): Ada-Mantia on
// Balfiera in the Iliac Bay, the Red Tower (Red Mountain), White-Gold (the Imperial City),
// Crystal-Like-Law (Summerset), Snow Throat (the Throat of the World), Green-Sap (Valenwood),
// Orichalc (drowned Yokuda), Walk-Brass (Rimmen, where Numidium was raised; it refuted itself).

import * as THREE from 'three';
import { BODIES } from '../cosmos/mundus';
import { SPOKES } from '../cosmos/wheel';
import { clamp, fbm3, mix, ridged3, smoothstep } from '../math/noise';
import { type Vec3, dot, normalize } from '../math/vec';
import { PlaneWorld } from './planeWorld';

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

/** Unit direction (Nirn-local) of a longitude/latitude in degrees. Lat +90 = local +y. */
export function lonLatToDir(lonDeg: number, latDeg: number): Vec3 {
  const lon = (lonDeg * Math.PI) / 180;
  const lat = (latDeg * Math.PI) / 180;
  return [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)];
}

export function dirToLonLat(d: Vec3): [number, number] {
  return [(Math.atan2(d[2], d[0]) * 180) / Math.PI, (Math.asin(Math.max(-1, Math.min(1, d[1]))) * 180) / Math.PI];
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

const SITES: Record<string, [number, number, boolean?]> = {
  'Ada-Mantia': [-21.5, 13.5],
  'Red Tower': [24.5, 22.5],
  'White-Gold': [0.5, 7.5],
  'Crystal-Like-Law': [-24, -20],
  'Snow Throat': [-2, 27],
  'Green-Sap': [-14, -9],
  Orichalc: [-68, 1, true],
  'Walk-Brass': [10, -9],
};

export const TOWERS: readonly TowerSite[] = SPOKES.map((s) => {
  const [lon, lat, sunken] = SITES[s.tower];
  return { tower: s.tower, plane: s.plane, lon, lat, broken: s.broken, sunken };
});

// --- Geography -----------------------------------------------------------------------------

type Blob = [lon: number, lat: number, rLon: number, rLat: number, weight: number];

/** Land blobs (centre, radii in degrees). Positive weight adds land, negative carves sea. */
const BLOBS: readonly Blob[] = [
  // Tamriel
  [0, 5, 27, 20, 1], // the Heartland and surroundings
  [-2, 25, 16, 8, 1], // Skyrim
  [21, 14, 10, 12, 1], // Morrowind
  [19, -12, 12, 10, 1], // Black Marsh
  [5, -15, 14, 8, 1], // Elsweyr
  [-14, -12, 8, 9, 1], // Valenwood
  [-24, 7, 9, 10, 1], // Hammerfell
  [-19, 20, 8, 7, 1], // High Rock
  [-22, 14, 4.5, 3, -1.4], // the Iliac Bay
  [-21.5, 13.5, 0.9, 0.7, 1.8], // Balfiera (Ada-Mantia's isle)
  [0.5, 7.5, 2.2, 1.6, -0.9], // Lake Rumare (White-Gold stands on its isle)
  [0.5, 7.5, 0.6, 0.5, 1.6],
  [-24, -20, 6, 4, 1], // Summerset Isle
  [24.5, 22.5, 4, 3, 1], // Vvardenfell
  [21, 21, 3, 2.5, -0.7], // the Inner Sea
  // Beyond Tamriel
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
  for (const [bl, bt, rl, rt, w] of BLOBS) {
    let dl = lon - bl;
    dl = ((dl + 540) % 360) - 180;
    const cosLat = Math.cos((lat * Math.PI) / 180);
    const x = (dl * cosLat) / rl;
    const y = (lat - bt) / rt;
    const d2 = x * x + y * y;
    f += w * Math.exp(-d2 * 1.6);
  }
  return f;
}

/** Mountain ridges: [lon, lat] polylines with height. */
const RANGES: readonly { pts: [number, number][]; h: number }[] = [
  { pts: [[-14, 18], [-4, 19], [8, 18], [14, 16]], h: 7 }, // the Jerall Mountains
  { pts: [[13, 26], [13, 14], [14, 2], [12, -8]], h: 6 }, // the Velothi Mountains
  { pts: [[-30, 8], [-22, 2], [-12, -2]], h: 4 }, // the Dragontail
  { pts: [[60, 30], [70, 10], [78, -10]], h: 7 }, // Akaviri spine
];

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const t = clamp(((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy), 0, 1);
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

export interface NirnSample {
  readonly height: number;
  readonly color: readonly [number, number, number];
}

export function nirnSample(lon: number, lat: number): NirnSample {
  const seed = 4242;
  const p = lonLatToDir(lon, lat);
  // 3D noise on the unit sphere: no seams, no projection stripes.
  const n = (s: number, oct: number, sd: number) => fbm3(p[0] * s, p[1] * s, p[2] * s, oct, sd);
  const warp = n(3, 3, seed + 7) * 3.5;
  const field = blobField(lon + warp, lat + warp * 0.6) + n(6, 5, seed) * 0.28;
  let h: number;
  if (field > 0) {
    let mtn = 0;
    for (const r of RANGES) {
      for (let i = 0; i + 1 < r.pts.length; i++) {
        const d = segDist(lon, lat, r.pts[i][0], r.pts[i][1], r.pts[i + 1][0], r.pts[i + 1][1]);
        mtn = Math.max(mtn, r.h * Math.exp(-d * d * 0.35));
      }
    }
    const ridge = ridged3(p[0] * 9, p[1] * 9, p[2] * 9, 4, seed + 3);
    h = 0.4 + field * 3 + mtn * (0.5 + ridge) + ridge * ridge * 1.6;
    // Red Mountain and the Throat of the World.
    h += 9 * Math.exp(-(((lon - 24.5) ** 2 + (lat - 22.5) ** 2) / 0.8));
    h += 12 * Math.exp(-(((lon + 2) ** 2 + (lat - 27) ** 2) / 0.9));
  } else {
    h = field * 9;
  }
  const hGround = h;
  // The Towers: needles on their sites (Orichalc under the sea).
  for (const t of TOWERS) {
    const d2 = (lon - t.lon) ** 2 + (lat - t.lat) ** 2;
    if (d2 >= 1) continue;
    if (t.sunken) h = Math.min(h, -1.5);
    else h = Math.max(h, 0.6) + 5 * Math.exp(-d2 * 30);
  }

  // Colours: latitude temperature, moisture noise, deserts in Elsweyr, swamp in Black Marsh.
  const hc = h > 0 ? Math.min(h, Math.max(hGround, 0.6)) : h; // the needles keep their ground's colour
  const temp = 1 - Math.abs(lat) / 70 - Math.max(hc, 0) * 0.04;
  const moist = clamp(0.5 + n(4, 3, seed + 11) * 0.6, 0, 1);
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
    const lerp = (a: readonly number[], b: readonly number[], k: number): [number, number, number] => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
    c = lerp(grass, forest, smoothstep(0.45, 0.7, moist));
    const elsweyr = Math.exp(-(((lon - 5) ** 2) / 120 + ((lat + 15) ** 2) / 50));
    c = lerp(c, desert, clamp(elsweyr * 1.3 + smoothstep(0.35, 0.15, moist) * smoothstep(0.6, 0.85, temp), 0, 1));
    const marsh = Math.exp(-(((lon - 19) ** 2) / 90 + ((lat + 12) ** 2) / 70));
    c = lerp(c, swamp, clamp(marsh, 0, 1));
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
      const lon = ((i + 0.5) / W) * 360 - 180;
      const s = nirnSample(lon, lat);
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
