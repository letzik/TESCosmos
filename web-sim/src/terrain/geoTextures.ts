// Bakes the canonical CPU geography into GPU textures over the square [-extent, extent]^2.
// Outside the square the shader clamps to the edge texels, which are open ocean by construction.

import * as THREE from 'three';
import { BIOME_COLORS, Biome, type Geography, WORLD_HALF_EXTENT } from '../math/geography';
import { mix, smoothstep } from '../math/noise';
import type { Palette } from '../worlds/planeWorld';

export interface GeoTextures {
  readonly height: THREE.DataTexture;
  readonly color: THREE.DataTexture;
  readonly extent: number;
  readonly size: number;
  readonly bakeMs: number;
}

export function bakeGeoTextures(geo: Geography, size = 1024, extent = WORLD_HALF_EXTENT + 350, palette?: Palette): GeoTextures {
  const t0 = performance.now();
  const heights = new Uint16Array(size * size);
  const colors = new Uint8Array(size * size * 4);
  const step = (2 * extent) / (size - 1);
  for (let j = 0; j < size; j++) {
    const z = -extent + j * step;
    for (let i = 0; i < size; i++) {
      const x = -extent + i * step;
      const s = geo.sample(x, z);
      const k = j * size + i;
      heights[k] = THREE.DataUtils.toHalfFloat(s.height);
      const c = displayColor(s.height, s.moisture, geo.params.maxHeight, palette);
      colors[k * 4] = Math.round(c[0] * 255);
      colors[k * 4 + 1] = Math.round(c[1] * 255);
      colors[k * 4 + 2] = Math.round(c[2] * 255);
      colors[k * 4 + 3] = Math.round(s.moisture * 255);
    }
  }
  const height = new THREE.DataTexture(heights, size, size, THREE.RedFormat, THREE.HalfFloatType);
  const color = new THREE.DataTexture(colors, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  for (const t of [height, color]) {
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    t.colorSpace = THREE.NoColorSpace;
    t.needsUpdate = true;
  }
  return { height, color, extent, size, bakeMs: performance.now() - t0 };
}

type RGB = readonly [number, number, number];
const lerp3 = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/**
 * Smooth display palette (sRGB-authored). Biome classes stay discrete for gameplay/Track B
 * splatmaps; for rendering they are blended across their thresholds to avoid texel staircases.
 */
export function displayColor(h: number, moisture: number, maxHeight: number, palette?: Palette): RGB {
  const C = palette ?? {
    deepOcean: BIOME_COLORS[Biome.DeepOcean],
    ocean: BIOME_COLORS[Biome.Ocean],
    beach: BIOME_COLORS[Biome.Beach],
    grass: BIOME_COLORS[Biome.Grassland],
    forest: BIOME_COLORS[Biome.Forest],
    rock: BIOME_COLORS[Biome.Rock],
    snow: BIOME_COLORS[Biome.Snow],
  };
  if (h <= 0) return lerp3(C.ocean, C.deepOcean, smoothstep(0, 110, -h));
  const veg = lerp3(C.grass, C.forest, smoothstep(0.45, 0.65, moisture));
  let c = lerp3(C.beach, veg, smoothstep(1, 7, h));
  c = lerp3(c, C.rock, smoothstep(maxHeight * 0.52, maxHeight * 0.66, h));
  return lerp3(c, C.snow, smoothstep(maxHeight * 0.78, maxHeight * 0.86, h));
}
