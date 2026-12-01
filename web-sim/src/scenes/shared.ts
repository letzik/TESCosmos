import * as THREE from 'three';
import type { LandmarkKind } from '../math/geography';

export const LANDMARK_COLORS: Record<LandmarkKind, number> = {
  beacon: 0xffc640,
  spire: 0xff4a3d,
  caldera: 0xd65cff,
  mesa: 0x3de0ff,
};

export const COAST_COLOR = 0xff3b6b;
export const GRID_COLOR = 0x8fb8ff;
/** Sun direction shared by both spaces (J is the identity at the pole, so it agrees there). */
export const SUN_DIRECTION = new THREE.Vector3(0.75, 0.9, 0.45).normalize();
/** Lift (in Space B units) applied to overlay lines so they don't z-fight the surface. */
export const OVERLAY_LIFT = 1.5;

/** Sky-plane grid lines in plane coordinates: [x0, z0, x1, z1, ...] split into polylines. */
export function skyGridLines(extent: number, spacing: number, samples: number): number[][] {
  const lines: number[][] = [];
  for (let c = -extent; c <= extent + 1e-6; c += spacing) {
    const a: number[] = [];
    const b: number[] = [];
    for (let k = 0; k <= samples; k++) {
      const t = -extent + (2 * extent * k) / samples;
      a.push(c, t);
      b.push(t, c);
    }
    lines.push(a, b);
  }
  return lines;
}

export function lights(scene: THREE.Scene, target?: THREE.Vector3): void {
  scene.add(new THREE.HemisphereLight(0xbfd8ff, 0x2a2016, 0.55));
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.2);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(10000);
  if (target) sun.target.position.copy(target);
  scene.add(sun, sun.target);
}
