// Space B (planetary plane) view: the terrain in its own flat coordinates (identity map) under a
// Rayleigh sky whose zenith opens onto Space A through the reverse aperture H_u (skyPortal.glsl).

import * as THREE from 'three';
import type { PortalState } from '../math/skyPortal';
import cosmosChunk from '../shaders/cosmos.glsl?raw';
import { loadShader } from '../shaders/loader';
import skySource from '../shaders/skyPortal.glsl?raw';
import { type World, m3 } from './world';

const IDENTITY = new THREE.Matrix3();

export class SpaceBView {
  readonly material: THREE.ShaderMaterial;
  private readonly world: World;

  constructor(world: World) {
    this.world = world;
    this.material = world.backgroundMaterial(loadShader(skySource, [cosmosChunk]), {
      uPortalAEye: { value: new THREE.Vector3() },
      uPortalLambda: { value: 1 },
      uPortalRot: { value: new THREE.Matrix3() },
      uPortalGamma: { value: new THREE.Vector3() },
      uRimK: { value: 0 },
      uRimM: { value: new THREE.Vector3() },
      uRimC: { value: -1 },
      uRimFar: { value: 1 },
      uPortalU: { value: 0 },
    });
  }

  update(p: PortalState, orientation: THREE.Quaternion, viewportHeightPx: number): void {
    const w = this.world;
    const u = w.shared;
    w.background.material = this.material;
    w.terrainUniforms.uClip.value = 0;

    // Identity unfolding: render positions are b - eye_B.
    u.uBEye.value.set(...p.eyeB);
    u.uBeta.value.set(0, 0, 0);
    u.uRotA.value.copy(IDENTITY);
    u.uRotB.value.copy(IDENTITY);
    u.uLambdaA.value = 1;
    u.uLambdaB.value = 1;
    u.uEyeY.value = p.eyeB[1];

    w.setTerrainGrid([p.eyeB[0], p.eyeB[2]], p.eyeB[1]);
    w.setCamera(orientation, viewportHeightPx);

    const s = this.material.uniforms;
    s.uPortalAEye.value.set(...p.aEye);
    s.uPortalLambda.value = p.lambdaA;
    s.uPortalRot.value.copy(m3(p.rotA));
    s.uPortalGamma.value.set(...p.gamma);
    s.uRimK.value = p.rim.k;
    s.uRimM.value.set(...p.rim.m);
    s.uRimC.value = p.rim.c;
    s.uRimFar.value = p.farSign;
    s.uPortalU.value = p.u;
  }
}
