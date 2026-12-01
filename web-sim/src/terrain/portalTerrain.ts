// Camera-centred radial grid over the infinite Space B plane, displaced on the GPU through G_u.
// Rings grow geometrically from the sub-eye footprint out to ~1e6 plane units, which under
// Phi^-1 reaches all the way round the globe to the antipode Q.

import * as THREE from 'three';
import portalSource from '../shaders/portalForward.glsl?raw';
import { loadShader } from '../shaders/loader';
import type { GeoTextures } from './geoTextures';

export const RING_COUNT = 260;
export const ANGULAR_SEGMENTS = 192;
export const RING_GROWTH = 1.05;

export function buildRadialGrid(rings = RING_COUNT, segments = ANGULAR_SEGMENTS): THREE.BufferGeometry {
  const cols = segments + 1;
  const grid = new Float32Array((rings + 1) * cols * 2);
  for (let k = 0; k <= rings; k++) {
    for (let j = 0; j <= segments; j++) {
      const i = (k * cols + j) * 2;
      grid[i] = k;
      grid[i + 1] = j;
    }
  }
  const index: number[] = [];
  for (let k = 0; k < rings; k++) {
    for (let j = 0; j < segments; j++) {
      const a = k * cols + j;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      index.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('aGrid', new THREE.BufferAttribute(grid, 2));
  // three needs a position attribute to compute draw ranges; it is unused by the shader.
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((rings + 1) * cols * 3), 3));
  g.setIndex(index);
  return g;
}

export function createPortalTerrain(tex: GeoTextures, shared: Record<string, THREE.IUniform>): THREE.Mesh {
  const { vertexShader, fragmentShader } = loadShader(portalSource);
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader,
    fragmentShader,
    uniforms: {
      ...shared,
      uHeightTex: { value: tex.height },
      uColorTex: { value: tex.color },
      uExtent: { value: tex.extent },
      uTexel: { value: (2 * tex.extent) / (tex.size - 1) },
      uCenter: { value: new THREE.Vector2() },
      uS0: { value: 2 },
      uQ: { value: RING_GROWTH },
      uNA: { value: ANGULAR_SEGMENTS },
      uClip: { value: 1 },
      uSurface: { value: 0 },
      uMoonTex: { value: null },
      uMoonTint: { value: new THREE.Vector3(1, 1, 1) },
      uDecaySeed: { value: 0 },
      uWaterShallow: { value: new THREE.Vector3(0.03, 0.16, 0.24) },
      uWaterDeep: { value: new THREE.Vector3(0.008, 0.03, 0.08) },
    },
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(buildRadialGrid(), material);
  mesh.frustumCulled = false;
  return mesh;
}
