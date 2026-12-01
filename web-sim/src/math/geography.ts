// Shared deterministic geography, sampled in Space B plane coordinates (x, z).
//
// Space B is the canonical domain (BRIEF.md §2.1 revision): the continent lives inside the
// 4500 x 4500 square, open ocean extends to infinity. The Space A globe is the Phi^-1 image of
// this surface, so coastlines and landmarks match by construction. Track B's generate_planet.py
// must port this file (and noise.ts) operation-for-operation.

import { clamp, fbm2, mix, ridged2, smoothstep } from './noise';

export const WORLD_HALF_EXTENT = 2250;

export enum Biome {
  DeepOcean = 0,
  Ocean = 1,
  Beach = 2,
  Grassland = 3,
  Forest = 4,
  Rock = 5,
  Snow = 6,
}

export type LandmarkKind = 'beacon' | 'spire' | 'caldera' | 'mesa';

export interface Landmark {
  readonly id: LandmarkKind;
  readonly name: string;
  /** Plane coordinates in Space B. */
  readonly x: number;
  readonly z: number;
  /** Footprint radius in Space B units. */
  readonly radius: number;
}

/** The four observation landmarks (positions are seed-independent; terrain is stamped to fit). */
export const LANDMARKS: readonly Landmark[] = [
  { id: 'beacon', name: 'Mananaut Beacon', x: 0, z: 0, radius: 160 },
  { id: 'spire', name: 'Spire', x: 1150, z: -700, radius: 190 },
  { id: 'caldera', name: 'Caldera', x: -1250, z: -950, radius: 260 },
  { id: 'mesa', name: 'Mesa', x: -450, z: 1400, radius: 280 },
];

export interface GeographyParams {
  readonly seed: number;
  /** Heights saturate smoothly below this value; must stay under the cosmology's skyHeight. */
  readonly maxHeight: number;
  readonly oceanDepth: number;
}

export const DEFAULT_GEOGRAPHY: GeographyParams = { seed: 1337, maxHeight: 135, oceanDepth: 150 };

export interface GeoSample {
  /** Terrain height (sea level = 0). */
  readonly height: number;
  /** Continentalness: > 0 land, < 0 sea (before landmark lakes). */
  readonly continent: number;
  readonly moisture: number;
  readonly biome: Biome;
}

export class Geography {
  readonly params: GeographyParams;
  /** The four observation landmarks exist on Julianos only. */
  readonly landmarks: readonly Landmark[];

  constructor(params: GeographyParams = DEFAULT_GEOGRAPHY, withLandmarks = true) {
    this.params = params;
    this.landmarks = withLandmarks ? LANDMARKS : [];
  }

  height(x: number, z: number): number {
    return this.sample(x, z).height;
  }

  isLand(x: number, z: number): boolean {
    return this.height(x, z) > 0;
  }

  sample(x: number, z: number): GeoSample {
    const seed = this.params.seed | 0;
    const L = WORLD_HALF_EXTENT;

    // Domain warp for organic coastlines.
    const wx = fbm2(x / 1100 + 11.3, z / 1100 - 4.7, 3, seed + 101);
    const wz = fbm2(x / 1100 - 7.1, z / 1100 + 2.9, 3, seed + 202);
    const qx = x + wx * 380;
    const qz = z + wz * 380;

    // Square-ish continent (superellipse, p = 4) that fills the 4500 x 4500 world.
    const ax = Math.abs(qx) / L;
    const az = Math.abs(qz) / L;
    const r = Math.sqrt(Math.sqrt(ax * ax * ax * ax + az * az * az * az));
    const shape = 1 - smoothstep(0.55, 1.0, r);
    const base = fbm2(qx / 1400, qz / 1400, 6, seed);
    let c = 0.55 * shape + 0.45 * base - 0.22 - 0.6 * smoothstep(1.0, 1.4, r);

    // Landmarks always sit on land (the caldera carves its lake afterwards).
    let stamp = 0;
    for (const lm of this.landmarks) {
      const dx = x - lm.x;
      const dz = z - lm.z;
      const t = Math.sqrt(dx * dx + dz * dz) / lm.radius;
      if (t > 2.2) continue;
      c = Math.max(c, 0.3 * (1 - smoothstep(0.6, 2.2, t)));
      stamp += landmarkStamp(lm.id, t);
    }

    let raw: number;
    if (c > 0) {
      const ridge = ridged2(qx / 520, qz / 520, 5, seed + 303);
      const hills = fbm2(x / 260, z / 260, 4, seed + 404);
      const mountains = smoothstep(0.08, 0.4, c);
      raw = c * 90 + mountains * ridge * ridge * 140 + hills * 8 * smoothstep(0, 0.05, c);
    } else {
      raw = c * 260;
    }
    raw += stamp;

    let height: number;
    if (raw > 0) {
      const H = this.params.maxHeight;
      height = H * (1 - Math.exp(-raw / H));
    } else {
      height = Math.max(raw, -this.params.oceanDepth * 1.6);
      // Far ocean flattens to a constant abyss so the globe's antipode (plane infinity) is calm.
      height = mix(height, -this.params.oceanDepth, smoothstep(1.4, 2.5, r));
    }

    const moisture = clamp(fbm2(x / 700 + 3.3, z / 700 - 8.8, 3, seed + 505) * 0.5 + 0.5, 0, 1);
    return { height, continent: c, moisture, biome: classify(height, moisture, this.params.maxHeight) };
  }
}

/** Height stamp of a landmark as a function of normalised distance t = dist / radius. */
function landmarkStamp(id: LandmarkKind, t: number): number {
  switch (id) {
    case 'beacon': {
      // Low flat landing plateau with a central mound.
      return 25 * (1 - smoothstep(0.7, 1.3, t)) + 30 * Math.exp(-t * t * 40);
    }
    case 'spire': {
      // Needle peak.
      return 260 * Math.exp(-t * t * 6) + 60 * (1 - smoothstep(0.5, 1.6, t));
    }
    case 'caldera': {
      // Raised rim ring around a lake below sea level.
      const rim = 90 * Math.exp(-((t - 1) * (t - 1)) * 18);
      const bowl = -140 * (1 - smoothstep(0.55, 0.9, t));
      return rim + bowl;
    }
    case 'mesa': {
      // Flat-topped table with steep sides.
      return 85 * (1 - smoothstep(0.85, 1.05, t));
    }
  }
}

function classify(h: number, moisture: number, maxHeight: number): Biome {
  if (h < -60) return Biome.DeepOcean;
  if (h <= 0) return Biome.Ocean;
  if (h < 4) return Biome.Beach;
  if (h > maxHeight * 0.82) return Biome.Snow;
  if (h > maxHeight * 0.6) return Biome.Rock;
  return moisture > 0.55 ? Biome.Forest : Biome.Grassland;
}

/** Linear-ish sRGB display colours per biome (debug/visualisation only). */
export const BIOME_COLORS: Record<Biome, readonly [number, number, number]> = {
  [Biome.DeepOcean]: [0.03, 0.09, 0.22],
  [Biome.Ocean]: [0.07, 0.25, 0.45],
  [Biome.Beach]: [0.82, 0.76, 0.55],
  [Biome.Grassland]: [0.42, 0.58, 0.26],
  [Biome.Forest]: [0.17, 0.36, 0.17],
  [Biome.Rock]: [0.45, 0.41, 0.37],
  [Biome.Snow]: [0.93, 0.94, 0.97],
};
