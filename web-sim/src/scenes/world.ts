// One Three.js scene serves both spaces: a full-screen background pass (Space A cosmos with
// lensing, or the Space B day/night sky) and the shared portal terrain. Rendering is
// camera-relative: the camera stays at the origin and only rotates. The Mundus star system
// (cosmos/mundus.ts) is placed per frame in Julianos-local coordinates, turning with its day.

import * as THREE from 'three';
import type { Cosmology } from '../math/cosmology';
import { SUN_NOON } from '../math/daycycle';
import { BODIES, FIRMAMENT_RADIUS, JULIANOS, MAGNUS, localToMundusMatrix, serpentStars, toLocal } from '../cosmos/mundus';
import { type CatalogueStar, holeOf } from '../cosmos/catalogue';
import { STAR_TEX_GAIN, bakeConstellationTexture } from '../cosmos/starChart';
import { type Vec3, length, normalize, sub } from '../math/vec';

export const HOLE_COUNT = 16;
import type { GeoTextures } from '../terrain/geoTextures';
import { createPortalTerrain } from '../terrain/portalTerrain';

const STYLE_CODE = { nirn: 0, deadMoon: 1, planet: 2 } as const;

export const m3 = (m: readonly number[]) => new THREE.Matrix3().set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8]);

export class World {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.05, 2e6);
  /** Uniform objects shared by every material (update once, all see it). */
  readonly shared: Record<string, THREE.IUniform>;
  readonly terrain: THREE.Mesh;
  readonly background: THREE.Mesh;
  readonly cosmo: Cosmology;

  constructor(cosmo: Cosmology, tex: GeoTextures) {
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
      // cosmos.glsl
      uCamRot: { value: new THREE.Matrix3() },
      uTanHalfFov: { value: 1 },
      uAspect: { value: 1 },
      uPixelAngle: { value: 0.001 },
      uSkyRot: { value: new THREE.Matrix3() },
      uJulianosM: { value: new THREE.Vector3(...JULIANOS) },
      uFirmamentR: { value: FIRMAMENT_RADIUS },
      uStarTex: { value: bakeConstellationTexture() },
      uStarTexGain: { value: STAR_TEX_GAIN },
      uMoonSpin: { value: 0 },
      uBodyPR: { value: BODIES.map(() => new THREE.Vector4()) },
      uBodyC1: { value: BODIES.map((b) => new THREE.Vector4(...b.color, STYLE_CODE[b.style])) },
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

    this.terrain = createPortalTerrain(tex, this.shared);
    this.scene.add(this.terrain);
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
   * Places the Mundus system for a time of day: Julianos's spin turns the firmament (stars and
   * Magnus) and the bodies into Julianos-local coordinates.
   */
  setSky(hours: number, totalHours: number, moonSpin: number): void {
    const s = this.shared;
    s.uSkyRot.value.copy(m3(localToMundusMatrix(hours)));
    const magnus = toLocal(MAGNUS, hours);
    s.uSunA.value.set(...normalize(magnus));
    s.uMoonSpin.value = moonSpin;
    BODIES.forEach((b, i) => {
      const p = toLocal(b.position, hours);
      s.uBodyPR.value[i].set(p[0], p[1], p[2], b.radius);
      s.uBodySun.value[i].set(...normalize(sub(magnus, p)));
    });
    serpentStars(totalHours).forEach((d, i) => s.uSerpent.value[i].set(...d));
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

  /** Julianos-local position of a body at a time of day. */
  static bodyLocal(name: string, hours: number): Vec3 | null {
    const b = BODIES.find((x) => x.name === name);
    return b ? toLocal(b.position, hours) : null;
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
