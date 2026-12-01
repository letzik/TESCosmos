// Owns the visitable planes and their resources, and which one is active (Milestone 10).
//
// - The active plane is rendered through Phi (globe, unfolding, Space B); every other plane is a
//   body in the cosmos shader, painted from its orbital albedo (equirectangular over its sea-level
//   sphere, i.e. the very surface the Phi globe shows), so handing over at the activation radius
//   is seamless.
// - Living planes bake their geography lazily on first activation; dead moons sample their sphere
//   map directly (Space B geography is that map unrolled through Phi).

import * as THREE from 'three';
import { Cosmology, DEFAULT_COSMOLOGY } from '../math/cosmology';
import { DEFAULT_GEOGRAPHY, Geography } from '../math/geography';
import { mix, smoothstep } from '../math/noise';
import { type Vec3, distance, normalize } from '../math/vec';
import { type GeoTextures, bakeGeoTextures, displayColor } from '../terrain/geoTextures';
import { renderToGeo } from './anchor';
import type { PlaneWorld, RGB } from './planeWorld';
import { PLANES } from './registry';

export const ALBEDO_W = 256;
export const ALBEDO_H = 128;

/** The canonical cosmology every plane shares in local units (R_H = 1000). */
export const CANON = new Cosmology(DEFAULT_COSMOLOGY);
/** Sea-level sphere (Phi^-1 of the plane y = 0) in canonical local units. */
export const GROUND_RADIUS = CANON.K / (2 * CANON.zenithHeight);
export const GROUND_CENTRE: Vec3 = [0, GROUND_RADIUS - CANON.R, 0];

export function equirectDir(u: number, v: number): Vec3 {
  const phi = u * 2 * Math.PI - Math.PI;
  const th = v * Math.PI;
  return [Math.sin(th) * Math.cos(phi), Math.cos(th), Math.sin(th) * Math.sin(phi)];
}

export function equirectUV(d: Vec3): [number, number] {
  return [Math.atan2(d[2], d[0]) / (2 * Math.PI) + 0.5, Math.acos(Math.max(-1, Math.min(1, d[1]))) / Math.PI];
}

/** Sea-level direction nu (from GROUND_CENTRE) of a Space B plane point. */
export function planeToNu(x: number, z: number): Vec3 {
  const g = CANON.toA([x, 0, z]);
  return normalize([g[0] - GROUND_CENTRE[0], g[1] - GROUND_CENTRE[1], g[2] - GROUND_CENTRE[2]]);
}

interface MoonMap {
  readonly texture: THREE.Texture;
  readonly pixels: ImageData; // 256 x 128 blurred copy for CPU heights and the albedo bake
}

export class WorldManager {
  readonly planes = PLANES;
  active: PlaneWorld;
  readonly albedo: THREE.DataArrayTexture;
  private readonly geos = new Map<string, Geography>();
  private readonly baked = new Map<string, GeoTextures>();
  private readonly moons = new Map<string, MoonMap>();

  private constructor(moons: Map<string, MoonMap>) {
    this.moons = moons;
    this.active = PLANES[0];
    for (const p of PLANES) {
      if (p.def.kind === 'living') {
        const seed = p.name === 'Julianos' ? DEFAULT_GEOGRAPHY.seed : p.def.seed!;
        this.geos.set(p.name, new Geography({ ...DEFAULT_GEOGRAPHY, seed }, !!p.def.landmarks));
      }
    }
    this.albedo = this.bakeAlbedo();
  }

  /** Loads the moon maps, then builds the manager. */
  static async create(julianosSeed: number): Promise<WorldManager> {
    const moons = new Map<string, MoonMap>();
    await Promise.all(
      PLANES.filter((p) => p.def.kind === 'dead').map(async (p) => {
        const img = new Image();
        img.src = p.def.albedoUrl!;
        await img.decode();
        const c = document.createElement('canvas');
        // A blurred 256 x 128 copy: CPU relief (matching the shader's mip level) and the albedo bake.
        c.width = 256;
        c.height = 128;
        const ctx = c.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(img, 0, 0, c.width, c.height);
        const texture = new THREE.Texture(img);
        texture.colorSpace = THREE.NoColorSpace;
        texture.flipY = false; // row 0 = north (v = 0), like the CPU copy and the albedo array
        texture.wrapS = THREE.RepeatWrapping;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.generateMipmaps = true;
        texture.needsUpdate = true;
        moons.set(p.name, { texture, pixels: ctx.getImageData(0, 0, c.width, c.height) });
      }),
    );
    const m = new WorldManager(moons);
    if (julianosSeed !== DEFAULT_GEOGRAPHY.seed) m.geos.set('Julianos', new Geography({ ...DEFAULT_GEOGRAPHY, seed: julianosSeed }, true));
    return m;
  }

  index(p: PlaneWorld): number {
    return PLANES.indexOf(p);
  }

  geography(p: PlaneWorld): Geography | undefined {
    return this.geos.get(p.name);
  }

  moonMap(p: PlaneWorld): MoonMap | undefined {
    return this.moons.get(p.name);
  }

  /** Baked terrain textures of a living plane (baked on first use). */
  terrainTextures(p: PlaneWorld): GeoTextures | undefined {
    const geo = this.geos.get(p.name);
    if (!geo) return undefined;
    let t = this.baked.get(p.name);
    if (!t) {
      t = bakeGeoTextures(geo, 1024, undefined, p.def.palette);
      this.baked.set(p.name, t);
      console.info(`[aurbis] charted ${p.name} in ${t.bakeMs.toFixed(0)} ms`);
    }
    return t;
  }

  /** The plane a voyager in the Mundus frame should hand over to, if any. */
  planeToEnter(eyeM: Vec3): PlaneWorld | null {
    let best: PlaneWorld | null = null;
    let bestRatio = 1;
    for (const p of PLANES) {
      const ratio = distance(eyeM, p.def.centreM) / p.activationRadius;
      if (ratio < bestRatio) {
        bestRatio = ratio;
        best = p;
      }
    }
    return best;
  }

  /** Moon sea-level colour (linear-ish 0..1, tinted) at direction nu. */
  moonColor(p: PlaneWorld, nu: Vec3): RGB {
    const m = this.moons.get(p.name)!;
    const [u, v] = equirectUV(nu);
    const W = m.pixels.width;
    const H = m.pixels.height;
    const fx = u * W - 0.5;
    const fy = Math.min(H - 1, Math.max(0, v * H - 0.5));
    const i0 = Math.floor(fx);
    const j0 = Math.floor(fy);
    const ax = fx - i0;
    const ay = fy - j0;
    const t = p.def.tint ?? [1, 1, 1];
    const d = m.pixels.data;
    const px = (i: number, j: number, ch: number) => d[((Math.min(H - 1, j) * W + (((i % W) + W) % W)) * 4) + ch] / 255;
    const out = [0, 1, 2].map((ch) => {
      const a = px(i0, j0, ch) * (1 - ax) + px(i0 + 1, j0, ch) * ax;
      const b = px(i0, j0 + 1, ch) * (1 - ax) + px(i0 + 1, j0 + 1, ch) * ax;
      return Math.min(1, (a * (1 - ay) + b * ay) * t[ch]);
    });
    return [out[0], out[1], out[2]];
  }

  /** Space B ground height of a plane (for flight collisions). Must match the terrain shader. */
  ground(p: PlaneWorld, bx: number, bz: number): number {
    const [x, z] = renderToGeo(p, bx, bz);
    const geo = this.geos.get(p.name);
    if (geo) return Math.max(geo.height(x, z), 0);
    const c = this.moonColor(p, planeToNu(x, z));
    return moonHeight(c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722);
  }

  private bakeAlbedo(): THREE.DataArrayTexture {
    const data = new Uint8Array(ALBEDO_W * ALBEDO_H * 4 * PLANES.length);
    PLANES.forEach((p, layer) => this.bakeLayer(p, data, layer));
    const tex = new THREE.DataArrayTexture(data, ALBEDO_W, ALBEDO_H, PLANES.length);
    tex.format = THREE.RGBAFormat;
    tex.type = THREE.UnsignedByteType;
    tex.colorSpace = THREE.NoColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.wrapS = THREE.RepeatWrapping;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  }

  /** Re-paints one plane's orbital albedo (after its perception anchor moved). */
  rebakeAlbedo(p: PlaneWorld): void {
    this.bakeLayer(p, this.albedo.image.data as Uint8Array, this.index(p));
    this.albedo.needsUpdate = true;
  }

  /** The sea-level sphere as the Phi globe shows it: direction nu -> render b -> geography. */
  private bakeLayer(p: PlaneWorld, data: Uint8Array, layer: number): void {
    const W = ALBEDO_W;
    const H = ALBEDO_H;
    const geo = this.geos.get(p.name);
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const nu = equirectDir((i + 0.5) / W, (j + 0.5) / H);
        const g: Vec3 = [GROUND_CENTRE[0] + GROUND_RADIUS * nu[0], GROUND_CENTRE[1] + GROUND_RADIUS * nu[1], GROUND_CENTRE[2] + GROUND_RADIUS * nu[2]];
        const b = CANON.toB(g);
        const bx = Number.isFinite(b[0]) ? b[0] : 1e9;
        const bz = Number.isFinite(b[2]) ? b[2] : 0;
        const [x, z] = renderToGeo(p, bx, bz);
        let c: RGB;
        if (geo) {
          const s = geo.sample(x, z);
          if (s.height <= 0) {
            const pal = p.def.palette!;
            const t = smoothstep(0, 110, -s.height);
            c = [mix(pal.ocean[0], pal.deepOcean[0], t), mix(pal.ocean[1], pal.deepOcean[1], t), mix(pal.ocean[2], pal.deepOcean[2], t)];
          } else {
            c = displayColor(s.height, s.moisture, geo.params.maxHeight, p.def.palette);
          }
        } else {
          c = this.moonColor(p, p.anchored ? planeToNu(x, z) : nu);
        }
        const k = ((layer * H + j) * W + i) * 4;
        data[k] = Math.round(c[0] * 255);
        data[k + 1] = Math.round(c[1] * 255);
        data[k + 2] = Math.round(c[2] * 255);
        data[k + 3] = 255;
      }
    }
  }
}

/** Dead-moon relief from albedo luminance (bright = high); the shader uses the same formula. */
export function moonHeight(luminance: number): number {
  return (luminance - 0.45) * 40;
}
