// One Three.js scene serves both spaces: a full-screen background pass (Space A cosmos with
// lensing, or the Space B sky with its zenith portal) and the shared portal terrain. Rendering is
// camera-relative: the camera stays at the origin and only rotates.

import * as THREE from 'three';
import type { Cosmology } from '../math/cosmology';
import { SUN_NOON } from '../math/daycycle';
import type { Vec3 } from '../math/vec';
import type { GeoTextures } from '../terrain/geoTextures';
import { createPortalTerrain } from '../terrain/portalTerrain';

export interface CelestialBody {
  readonly name: string;
  readonly position: Vec3;
  readonly radius: number;
}

const NIRN: CelestialBody = { name: 'Nirn', position: [-26000, 9000, -38000], radius: 5200 };
export const BODIES: readonly CelestialBody[] = [
  NIRN,
  { name: 'Masser', position: [NIRN.position[0] + 7000, NIRN.position[1] + 2500, NIRN.position[2] + 9000], radius: 900 },
  { name: 'Secunda', position: [NIRN.position[0] - 5000, NIRN.position[1] + 4000, NIRN.position[2] + 8000], radius: 420 },
];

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
      uNirnPos: { value: new THREE.Vector3(...BODIES[0].position) },
      uNirnR: { value: BODIES[0].radius },
      uMasserPos: { value: new THREE.Vector3(...BODIES[1].position) },
      uMasserR: { value: BODIES[1].radius },
      uSecundaPos: { value: new THREE.Vector3(...BODIES[2].position) },
      uSecundaR: { value: BODIES[2].radius },
      uMoonSpin: { value: 0 },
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

  /** Sun direction (Space A) and lunar decay spin for this frame. */
  setSky(sun: Vec3, moonSpin: number): void {
    this.shared.uSunA.value.set(...sun);
    this.shared.uMoonSpin.value = moonSpin;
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
