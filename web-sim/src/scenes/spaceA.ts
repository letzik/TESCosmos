// Space A (Mundus) runtime scene: full-screen cosmic background (stars, nebula, sun, Nirn,
// Masser, Secunda, exterior lensing, atmosphere shell) plus the portal terrain displaced through
// G_u. Rendering is camera-relative: the camera sits at the origin, the world moves around it.

import * as THREE from 'three';
import type { Cosmology } from '../math/cosmology';
import { type UnfoldState, Unfolding } from '../math/unfold';
import { type Vec3, length, normalize, sub } from '../math/vec';
import lensSource from '../shaders/cosmicLens.glsl?raw';
import { loadShader } from '../shaders/loader';
import type { GeoTextures } from '../terrain/geoTextures';
import { createPortalTerrain } from '../terrain/portalTerrain';

export const SUN_DIRECTION_A: Vec3 = normalize([0.75, 0.9, 0.45]);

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

/** Exterior lensing strength at u = 0 (g > 1 puts the Einstein ring outside the disk). */
export const LENS_G0 = 1.6;

const m3 = (m: readonly number[]) => new THREE.Matrix3().set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8]);

export class SpaceAScene {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly shared: Record<string, THREE.IUniform>;
  private readonly bgUniforms: Record<string, THREE.IUniform>;
  private readonly terrain: THREE.Mesh;
  private readonly cosmo: Cosmology;
  lensG = 0;

  constructor(cosmo: Cosmology, tex: GeoTextures) {
    this.cosmo = cosmo;
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.05, 2e6);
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
      uSunA: { value: new THREE.Vector3(...SUN_DIRECTION_A) },
      uSphereC: { value: new THREE.Vector3() },
    };

    const { vertexShader, fragmentShader } = loadShader(lensSource);
    this.bgUniforms = {
      ...this.shared,
      uCamRot: { value: new THREE.Matrix3() },
      uTanHalfFov: { value: 1 },
      uAspect: { value: 1 },
      uPixelAngle: { value: 0.001 },
      uPlanetDir: { value: new THREE.Vector3() },
      uCosPlanet: { value: 0 },
      uPlanetAng: { value: 0.1 },
      uLensG: { value: LENS_G0 },
      uNirnPos: { value: new THREE.Vector3() },
      uNirnR: { value: BODIES[0].radius },
      uMasserPos: { value: new THREE.Vector3() },
      uMasserR: { value: BODIES[1].radius },
      uSecundaPos: { value: new THREE.Vector3() },
      uSecundaR: { value: BODIES[2].radius },
    };
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const bg = new THREE.Mesh(
      tri,
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader,
        fragmentShader,
        uniforms: this.bgUniforms,
        depthTest: false,
        depthWrite: false,
      }),
    );
    bg.frustumCulled = false;
    bg.renderOrder = -1;
    this.scene.add(bg);

    this.terrain = createPortalTerrain(tex, this.shared);
    this.scene.add(this.terrain);
  }

  /** Updates all uniforms for an eye position (Space A, float64) and camera orientation. */
  update(s: UnfoldState, orientation: THREE.Quaternion, viewportHeightPx: number): void {
    const c = this.cosmo;
    const u = this.shared;
    u.uBEye.value.set(...s.bEye);
    u.uBeta.value.set(...s.beta);
    u.uRotA.value.copy(m3(s.rotA));
    u.uRotB.value.copy(m3(s.rotB));
    u.uLambdaA.value = s.lambdaA;
    u.uLambdaB.value = s.lambdaB;
    u.uSphereC.value.set(-s.eye[0], -s.eye[1], -s.eye[2]);

    const tu = this.terrain.material as THREE.ShaderMaterial;
    tu.uniforms.uCenter.value.set(s.footprint[0], s.footprint[1]);
    tu.uniforms.uS0.value = Math.min(40, Math.max(0.6, s.bEye[1] * 0.012));

    this.camera.position.set(0, 0, 0);
    this.camera.quaternion.copy(orientation);
    this.camera.updateMatrixWorld();

    const r = length(s.eye);
    const bg = this.bgUniforms;
    bg.uCamRot.value.setFromMatrix4(this.camera.matrixWorld);
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    bg.uTanHalfFov.value = tanHalf;
    bg.uAspect.value = this.camera.aspect;
    bg.uPixelAngle.value = (2 * tanHalf) / Math.max(1, viewportHeightPx);
    bg.uPlanetDir.value.set(-s.eye[0] / r, -s.eye[1] / r, -s.eye[2] / r);
    const ang = Math.asin(Math.min(1, c.R / r));
    bg.uPlanetAng.value = ang;
    bg.uCosPlanet.value = Math.cos(ang);
    this.lensG = Unfolding.lensStrength(s.u, LENS_G0);
    bg.uLensG.value = this.lensG;
    bg.uNirnPos.value.set(...sub(BODIES[0].position, s.eye));
    bg.uMasserPos.value.set(...sub(BODIES[1].position, s.eye));
    bg.uSecundaPos.value.set(...sub(BODIES[2].position, s.eye));
  }
}
