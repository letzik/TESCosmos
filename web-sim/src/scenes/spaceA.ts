// Space A (Mundus) view: cosmos with exterior lensing (cosmicLens.glsl) and the portal terrain
// displaced through the unfolding map G_u, clipped to the horizon aperture.

import * as THREE from 'three';
import { type UnfoldState, Unfolding } from '../math/unfold';
import { length } from '../math/vec';
import cosmosChunk from '../shaders/cosmos.glsl?raw';
import lensSource from '../shaders/cosmicLens.glsl?raw';
import { loadShader } from '../shaders/loader';
import { type World, m3 } from './world';

/** Exterior lensing strength at u = 0 (g > 1 puts the Einstein ring outside the disk). */
export const LENS_G0 = 1.6;

export class SpaceAView {
  readonly material: THREE.ShaderMaterial;
  lensG = 0;
  private readonly world: World;

  constructor(world: World) {
    this.world = world;
    this.material = world.backgroundMaterial(loadShader(lensSource, [cosmosChunk]), {
      uEyeA: { value: new THREE.Vector3() },
      uPlanetDir: { value: new THREE.Vector3() },
      uCosPlanet: { value: 0 },
      uPlanetAng: { value: 0.1 },
      uLensG: { value: LENS_G0 },
      uSlip: { value: 0 },
    });
  }

  /** Slipstream distortion strength for the Space A / M view (0..1). */
  slip = 0;

  update(s: UnfoldState, orientation: THREE.Quaternion, viewportHeightPx: number): void {
    const w = this.world;
    const c = w.cosmo;
    const u = w.shared;
    w.background.material = this.material;
    w.terrainUniforms.uClip.value = 1;
    w.terrain.visible = true;
    w.nirnTerrain.visible = false;

    u.uBEye.value.set(...s.bEye);
    u.uBeta.value.set(...s.beta);
    u.uRotA.value.copy(m3(s.rotA));
    u.uRotB.value.copy(m3(s.rotB));
    u.uLambdaA.value = s.lambdaA;
    u.uLambdaB.value = s.lambdaB;
    u.uSphereC.value.set(-s.eye[0], -s.eye[1], -s.eye[2]);
    u.uEyeY.value = Math.max(s.bEye[1], c.skyHeight);

    w.setTerrainGrid(s.footprint, s.bEye[1]);
    w.setCamera(orientation, viewportHeightPx);

    const r = length(s.eye);
    const bg = this.material.uniforms;
    bg.uEyeA.value.set(...s.eye);
    bg.uPlanetDir.value.set(-s.eye[0] / r, -s.eye[1] / r, -s.eye[2] / r);
    const ang = Math.asin(Math.min(1, c.R / r));
    bg.uPlanetAng.value = ang;
    bg.uCosPlanet.value = Math.cos(ang);
    this.lensG = Unfolding.lensStrength(s.u, LENS_G0, s.d);
    bg.uLensG.value = this.lensG;
    bg.uSlip.value = this.slip;
  }
}
