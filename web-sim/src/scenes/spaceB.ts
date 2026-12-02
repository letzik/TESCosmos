// Space B (planetary plane) view: the terrain in its own flat coordinates (identity map) under an
// ordinary day/night sky dome (skyDome.glsl) that shows Space A's cosmos.

import * as THREE from 'three';
import type { Cosmology } from '../math/cosmology';
import type { Vec3 } from '../math/vec';
import cosmosChunk from '../shaders/cosmos.glsl?raw';
import { loadShader } from '../shaders/loader';
import skySource from '../shaders/skyDome.glsl?raw';
import { type World, m3 } from './world';

const IDENTITY = new THREE.Matrix3();

function rotationMatrix(rotate: (a: Vec3) => Vec3): number[] {
  const c0 = rotate([1, 0, 0]);
  const c1 = rotate([0, 1, 0]);
  const c2 = rotate([0, 0, 1]);
  return [c0[0], c1[0], c2[0], c0[1], c1[1], c2[1], c0[2], c1[2], c2[2]];
}

export class SpaceBView {
  readonly material: THREE.ShaderMaterial;
  private readonly world: World;
  private readonly cosmo: Cosmology;

  constructor(world: World) {
    this.world = world;
    this.cosmo = world.cosmo;
    this.material = world.backgroundMaterial(loadShader(skySource, [cosmosChunk]), {
      uDomeAEye: { value: new THREE.Vector3() },
      uDomeRot: { value: new THREE.Matrix3() },
    });
  }

  update(eyeB: Vec3, orientation: THREE.Quaternion, viewportHeightPx: number): void {
    const w = this.world;
    const u = w.shared;
    w.background.material = this.material;
    w.terrainUniforms.uClip.value = 0;
    w.terrain.visible = true;
    w.nirnTerrain.visible = false;

    // Identity unfolding: render positions are b - eye_B.
    u.uBEye.value.set(...eyeB);
    u.uBeta.value.set(0, 0, 0);
    u.uRotA.value.copy(IDENTITY);
    u.uRotB.value.copy(IDENTITY);
    u.uLambdaA.value = 1;
    u.uLambdaB.value = 1;
    u.uEyeY.value = eyeB[1];

    w.setTerrainGrid([eyeB[0], eyeB[2]], eyeB[1]);
    w.setCamera(orientation, viewportHeightPx);

    const s = this.material.uniforms;
    s.uDomeAEye.value.set(...this.cosmo.toA(eyeB));
    s.uDomeRot.value.copy(m3(rotationMatrix(this.cosmo.jacobianToA(eyeB).rotate)));
  }
}
