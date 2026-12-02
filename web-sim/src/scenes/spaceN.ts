// Nirn view (Milestone 13): the finite ball, approached and walked on as a sphere. The sky is
// the cosmos seen through Nirn's spherical atmosphere; the surface is the sphere terrain.

import type * as THREE from 'three';
import type { Vec3 } from '../math/vec';
import cosmosChunk from '../shaders/cosmos.glsl?raw';
import { loadShader } from '../shaders/loader';
import nirnChunk from '../shaders/nirn.glsl?raw';
import nirnSkySource from '../shaders/nirnSky.glsl?raw';
import type { World } from './world';

export class SpaceNView {
  readonly material: THREE.ShaderMaterial;
  private readonly world: World;

  constructor(world: World) {
    this.world = world;
    this.material = world.backgroundMaterial(loadShader(nirnSkySource, [cosmosChunk, nirnChunk]), {});
  }

  update(eyeN: Vec3, orientation: THREE.Quaternion, viewportHeightPx: number): void {
    const w = this.world;
    w.background.material = this.material;
    w.terrain.visible = false;
    w.nirnTerrain.visible = true;
    w.setNirnGrid(eyeN);
    w.setCamera(orientation, viewportHeightPx);
  }
}
