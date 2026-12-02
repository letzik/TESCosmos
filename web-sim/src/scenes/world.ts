// One Three.js scene serves both spaces: a full-screen background pass (Space A cosmos with
// lensing, or the Space B day/night sky) and the shared portal terrain. Rendering is
// camera-relative: the camera stays at the origin and only rotates. The Mundus star system
// (cosmos/mundus.ts) is placed per frame in the active plane's local frame (canonical units,
// turning with its day); every other plane is a body painted from its orbital albedo.

import * as THREE from 'three';
import type { Cosmology } from '../math/cosmology';
import { SUN_NOON } from '../math/daycycle';
import { BODIES, FIRMAMENT_RADIUS, MAGNUS, serpentStars } from '../cosmos/mundus';
import type { PlaneWorld } from '../worlds/planeWorld';
import { GROUND_CENTRE, GROUND_RADIUS, type WorldManager } from '../worlds/manager';
import { planeByName } from '../worlds/registry';
import { NIRN, NIRN_ATMO_TOP, NIRN_SCALE_HEIGHT, TOWERS, TOWER_NEEDLE, type NirnTextures, lonLatToDir, towerAlignment } from '../worlds/nirn';
import nirnChunk from '../shaders/nirn.glsl?raw';
import nirnTerrainSource from '../shaders/nirnTerrain.glsl?raw';
import { loadShader } from '../shaders/loader';
import { ANGULAR_SEGMENTS, RING_GROWTH, buildRadialGrid } from '../terrain/portalTerrain';
import { type CatalogueStar, holeOf } from '../cosmos/catalogue';
import { STAR_TEX_GAIN, bakeConstellationTexture } from '../cosmos/starChart';
import { type Vec3, length, normalize, sub } from '../math/vec';

export const HOLE_COUNT = 16;
import type { GeoTextures } from '../terrain/geoTextures';
import { createPortalTerrain } from '../terrain/portalTerrain';

const STYLE_CODE = { nirn: 0, deadMoon: 1, planet: 2 } as const;
const lin = (c: readonly number[]) => new THREE.Vector3(c[0] ** 2.2, c[1] ** 2.2, c[2] ** 2.2);

export const m3 = (m: readonly number[]) => new THREE.Matrix3().set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8]);

export class World {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.05, 2e6);
  /** Uniform objects shared by every material (update once, all see it). */
  readonly shared: Record<string, THREE.IUniform>;
  readonly terrain: THREE.Mesh;
  readonly background: THREE.Mesh;
  readonly cosmo: Cosmology;

  /** Nirn's surface (M13): a radial grid on the sphere around the point under the eye. */
  readonly nirnTerrain: THREE.Mesh;

  constructor(cosmo: Cosmology, tex: GeoTextures, private readonly worlds: WorldManager, nirn: NirnTextures) {
    this.cosmo = cosmo;
    this.shared = {
      uR: { value: cosmo.R },
      uYOff: { value: cosmo.zenithHeight },
      uSkyH: { value: cosmo.skyHeight },
      uBEye: { value: new THREE.Vector3() },
      uBeta: { value: new THREE.Vector3() },
      uRotA: { value: new THREE.Matrix3() },
      uRotB: { value: new THREE.Matrix3() },
      uLambdaA: { value: 1 },
      uLambdaB: { value: 1 },
      uSunA: { value: new THREE.Vector3(...SUN_NOON) },
      uSphereC: { value: new THREE.Vector3() },
      uEyeY: { value: cosmo.skyHeight },
      uAir: { value: 1 },
      uGroundC: { value: new THREE.Vector3(...GROUND_CENTRE) },
      uGroundR: { value: GROUND_RADIUS },
      uAnchor: { value: new THREE.Vector3() },
      // cosmos.glsl
      uCamRot: { value: new THREE.Matrix3() },
      uTanHalfFov: { value: 1 },
      uAspect: { value: 1 },
      uPixelAngle: { value: 0.001 },
      uSkyRot: { value: new THREE.Matrix3() },
      uFirmamentR: { value: FIRMAMENT_RADIUS },
      uStarTex: { value: bakeConstellationTexture() },
      uStarTexGain: { value: STAR_TEX_GAIN },
      uBodyPR: { value: BODIES.map(() => new THREE.Vector4()) },
      uBodyC1: { value: BODIES.map((b) => new THREE.Vector4(...b.color, STYLE_CODE[b.style])) },
      uBodyRot: { value: BODIES.map(() => new THREE.Matrix3()) },
      uBodyX: { value: BODIES.map(() => new THREE.Vector4()) },
      uBodyAnchor: { value: BODIES.map(() => new THREE.Vector3()) },
      uAlbedo: { value: null },
      uNirnAlbedo: { value: null },
      uTowerDir: { value: TOWERS.map((t) => new THREE.Vector3(...lonLatToDir(t.lon, t.lat))) },
      uTowerGlow: { value: TOWERS.map(() => 0) },
      uTowerNeedle: { value: TOWERS.map((t) => (t.sunken ? 0 : TOWER_NEEDLE)) },
      uEyeN: { value: new THREE.Vector3() },
      uNirnHeight: { value: null },
      uNirnColor: { value: null },
      uNirnAtmoTop: { value: NIRN_ATMO_TOP },
      uNirnHs: { value: NIRN_SCALE_HEIGHT },
      uBodyC2: { value: BODIES.map((b) => new THREE.Vector3(...b.color2)) },
      uBodySun: { value: BODIES.map(() => new THREE.Vector3()) },
      uSerpent: { value: Array.from({ length: 7 }, () => new THREE.Vector3()) },
      uSkyOriginM: { value: new THREE.Vector3() },
      uSkyQ: { value: 1 },
      uWallVis: { value: 0 },
      uTime: { value: 0 },
      uHole: { value: Array.from({ length: HOLE_COUNT }, () => new THREE.Vector4()) },
      uHoleCol: { value: Array.from({ length: HOLE_COUNT }, () => new THREE.Vector4()) },
    };

    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.background = new THREE.Mesh(tri);
    this.background.frustumCulled = false;
    this.background.renderOrder = -1;
    this.scene.add(this.background);

    this.shared.uAlbedo.value = worlds.albedo;
    this.shared.uNirnAlbedo.value = nirn.color;
    this.shared.uNirnColor.value = nirn.color;
    this.shared.uNirnHeight.value = nirn.height;
    this.terrain = createPortalTerrain(tex, this.shared);
    this.scene.add(this.terrain);

    const nirnShader = loadShader(nirnTerrainSource, [nirnChunk], [nirnChunk]);
    this.nirnTerrain = new THREE.Mesh(
      buildRadialGrid(),
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        ...nirnShader,
        uniforms: {
          ...this.shared,
          uSub: { value: new THREE.Vector3(0, 1, 0) },
          uE1: { value: new THREE.Vector3(1, 0, 0) },
          uE2: { value: new THREE.Vector3(0, 0, 1) },
          uTheta0: { value: 0.001 },
          uQ: { value: RING_GROWTH },
          uNA: { value: ANGULAR_SEGMENTS },
        },
        side: THREE.DoubleSide,
      }),
    );
    this.nirnTerrain.frustumCulled = false;
    this.nirnTerrain.visible = false;
    this.scene.add(this.nirnTerrain);
  }

  /** Current glow (alignment) of a Tower, 0..1. */
  towerGlow(tower: string): number {
    const i = TOWERS.findIndex((t) => t.tower === tower);
    return i < 0 ? 0 : Math.min(1, this.shared.uTowerGlow.value[i] as number);
  }

  /** Nirn mode (space N): the sphere terrain instead of a plane's portal terrain. */
  setNirnGrid(eyeN: Vec3): void {
    const u = (this.nirnTerrain.material as THREE.ShaderMaterial).uniforms;
    const r = length(eyeN);
    const sub = normalize(eyeN);
    const ref: Vec3 = Math.abs(sub[1]) < 0.99 ? [0, 1, 0] : [1, 0, 0];
    const e1 = normalize([ref[1] * sub[2] - ref[2] * sub[1], ref[2] * sub[0] - ref[0] * sub[2], ref[0] * sub[1] - ref[1] * sub[0]]);
    const e2: Vec3 = [sub[1] * e1[2] - sub[2] * e1[1], sub[2] * e1[0] - sub[0] * e1[2], sub[0] * e1[1] - sub[1] * e1[0]];
    u.uSub.value.set(...sub);
    u.uE1.value.set(...e1);
    u.uE2.value.set(...e2);
    // First ring ~ 1.2% of the altitude, as an angle on the sphere.
    u.uTheta0.value = Math.min(0.05, Math.max(2e-5, (Math.max(r - 1000, 0.5) * 0.012) / 1000));
    this.shared.uEyeN.value.set(...eyeN);
  }

  /** Perception anchor of the active plane (Milestone 11). */
  setAnchor(p: PlaneWorld): void {
    this.shared.uAnchor.value.set(p.anchor.cx, p.anchor.cz, p.anchor.psi);
  }

  /** Points the terrain at a plane's surface (baked geography or a dead moon's sphere map). */
  setTerrain(p: PlaneWorld): void {
    const tu = this.terrainUniforms;
    this.shared.uAir.value = p.def.atmosphere ? 1 : 0;
    this.setAnchor(p);
    if (p.def.kind === 'dead') {
      tu.uSurface.value = 1;
      tu.uMoonTex.value = this.worlds.moonMap(p)!.texture;
      tu.uMoonTint.value.set(...(p.def.tint ?? [1, 1, 1]));
      tu.uDecaySeed.value = p.def.decaySeed ?? 0;
      return;
    }
    const t = this.worlds.terrainTextures(p)!;
    tu.uSurface.value = 0;
    tu.uHeightTex.value = t.height;
    tu.uColorTex.value = t.color;
    tu.uExtent.value = t.extent;
    tu.uTexel.value = (2 * t.extent) / (t.size - 1);
    tu.uWaterShallow.value.copy(lin(p.def.palette!.ocean));
    tu.uWaterDeep.value.copy(lin(p.def.palette!.deepOcean));
  }

  get terrainUniforms(): Record<string, THREE.IUniform> {
    return (this.terrain.material as THREE.ShaderMaterial).uniforms;
  }

  /** Background material factory: shared uniforms + extras, no depth. */
  backgroundMaterial(shader: { vertexShader: string; fragmentShader: string }, extra: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      ...shader,
      uniforms: { ...this.shared, ...extra },
      depthTest: false,
      depthWrite: false,
    });
  }

  /**
   * Places the Mundus system in the active plane's local frame at a moment (total Julianos hours):
   * its spin turns the firmament (stars and Magnus) and every body; other planes are drawn as
   * their sea-level spheres, painted in their own turning frames.
   */
  setSky(active: PlaneWorld, totalHours: number): void {
    const s = this.shared;
    s.uSkyRot.value.copy(m3(active.localToMundusMatrix(totalHours)));
    const magnus = active.toLocal(MAGNUS, totalHours);
    s.uSunA.value.set(...normalize(magnus));
    const toBody = (pl: PlaneWorld) => {
      const c = (e: Vec3) => pl.dirToLocal(active.dirFromLocal(e, totalHours), totalHours);
      const c0 = c([1, 0, 0]);
      const c1 = c([0, 1, 0]);
      const c2 = c([0, 0, 1]);
      return [c0[0], c1[0], c2[0], c0[1], c1[1], c2[1], c0[2], c1[2], c2[2]];
    };
    BODIES.forEach((b, i) => {
      const pl = planeByName(b.name);
      let centre: Vec3;
      let radius: number;
      if (b.name === active.name) {
        centre = [0, 0, 0];
        radius = 0;
      } else if (b.name === 'Nirn') {
        centre = active.toLocal(b.position, totalHours);
        radius = b.radius / active.sigma;
        s.uBodyRot.value[i].copy(m3(toBody(NIRN)));
      } else if (pl) {
        centre = active.toLocal(pl.fromLocal(GROUND_CENTRE, totalHours), totalHours);
        radius = (GROUND_RADIUS * pl.sigma) / active.sigma;
        s.uBodyRot.value[i].copy(m3(toBody(pl)));
        s.uBodyX.value[i].set(this.worlds.index(pl), pl.def.atmosphere ? 1 : 0, pl.def.decaySeed ?? 0, 0);
        s.uBodyAnchor.value[i].set(pl.anchor.cx, pl.anchor.cz, pl.anchor.psi);
        s.uBodyC1.value[i].w = pl.def.kind === 'dead' ? 1 : 3;
      } else {
        centre = active.toLocal(b.position, totalHours);
        radius = b.radius / active.sigma;
      }
      s.uBodyPR.value[i].set(centre[0], centre[1], centre[2], radius);
      s.uBodySun.value[i].set(...normalize(sub(magnus, centre)));
    });
    serpentStars(totalHours).forEach((d, i) => s.uSerpent.value[i].set(...d));
    // The Towers are lit when their plane stands near their zenith (the spoke aligned).
    TOWERS.forEach((t, i) => {
      const a = towerAlignment(t, totalHours);
      s.uTowerGlow.value[i] = Math.max(0, (a - 0.9) / 0.1) ** 2 * (t.broken ? 0.4 + 0.3 * Math.sin(totalHours * 40) : 1);
    });
  }

  /**
   * Firmament as seen from the sky origin (Mundus frame, float64 on the CPU): the exact
   * R_F^2 - |origin|^2 and the tears relative to the origin, so nothing cancels in float32.
   */
  setFirmament(originM: Vec3, holes: readonly CatalogueStar[], time: number): void {
    const s = this.shared;
    s.uSkyOriginM.value.set(...originM);
    const r = length(originM);
    const h = FIRMAMENT_RADIUS - r;
    s.uSkyQ.value = h * (FIRMAMENT_RADIUS + r);
    s.uWallVis.value = Math.max(0, Math.min(1, 1 - h / (0.03 * FIRMAMENT_RADIUS)));
    s.uTime.value = time;
    for (let i = 0; i < HOLE_COUNT; i++) {
      const star = holes[i];
      if (!star) {
        s.uHole.value[i].set(0, 0, 0, 0);
        continue;
      }
      const { centre, radius } = holeOf(star);
      const rel = sub(centre, originM);
      s.uHole.value[i].set(rel[0], rel[1], rel[2], radius);
      s.uHoleCol.value[i].set(star.color[0], star.color[1], star.color[2], star.intensity);
    }
  }

  /** Camera orientation and the per-frame camera uniforms. */
  setCamera(orientation: THREE.Quaternion, viewportHeightPx: number): void {
    this.camera.position.set(0, 0, 0);
    this.camera.quaternion.copy(orientation);
    this.camera.updateMatrixWorld();
    const s = this.shared;
    s.uCamRot.value.setFromMatrix4(this.camera.matrixWorld);
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    s.uTanHalfFov.value = tanHalf;
    s.uAspect.value = this.camera.aspect;
    s.uPixelAngle.value = (2 * tanHalf) / Math.max(1, viewportHeightPx);
  }

  /** Terrain grid centre (plane footprint) and first-ring spacing from the B-equivalent altitude. */
  setTerrainGrid(footprint: readonly [number, number], altitudeB: number): void {
    const tu = this.terrainUniforms;
    tu.uCenter.value.set(footprint[0], footprint[1]);
    tu.uS0.value = Math.min(40, Math.max(0.5, altitudeB * 0.012));
  }
}
