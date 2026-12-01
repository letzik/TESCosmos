// Voyaging in the Mundus frame (Milestone 7): distance to the nearest surface (it sets flight speed),
// collisions with the god-planes, and Slipstream acclimation before the firmament.
//
// Lore: "mortal minds must be acclimated to Oblivion by gentle degrees to prevent mental
// distortion"; the Mananauts used Slipstream Realms, where the truths of different realms coexist
// (UESP Lore:Slipstream Realm). Here: a shell of depth SLIPSTREAM_DEPTH inside the firmament. One
// may go only as deep into it as one's acclimation allows, and acclimation grows while inside.

import { type Vec3, distance, length, normalize, scale, sub } from '../math/vec';
import { BODIES, FIRMAMENT_RADIUS, JULIANOS } from './mundus';

export const SLIPSTREAM_DEPTH = 1.0e5;
/** Seconds of dwelling in the Slipstream for full acclimation. */
export const ACCLIMATION_SECONDS = 25;
/** Closest approach to the inside surface of space (the wall), in Space A units. */
export const WALL_GAP = 2;

export interface SurfaceInfo {
  /** Distance to the nearest surface (Julianos horizon, a body, or the firmament). */
  readonly distance: number;
  readonly name: string;
}

export function nearestSurface(pM: Vec3, horizonRadius: number): SurfaceInfo {
  let best: SurfaceInfo = { distance: distance(pM, JULIANOS) - horizonRadius, name: 'Julianos' };
  for (const b of BODIES) {
    const d = distance(pM, b.position) - b.radius;
    if (d < best.distance) best = { distance: d, name: b.name };
  }
  const wall = FIRMAMENT_RADIUS - length(pM);
  if (wall < best.distance) best = { distance: wall, name: 'Firmament' };
  return best;
}

/** Depth into the Slipstream shell, 0 outside it, 1 at the wall. */
export function slipstreamDepth(pM: Vec3): number {
  const h = FIRMAMENT_RADIUS - length(pM);
  return Math.min(1, Math.max(0, 1 - h / SLIPSTREAM_DEPTH));
}

export class Acclimation {
  level = 0;

  update(dt: number, depth: number): void {
    if (depth > 0) this.level = Math.min(1, this.level + dt / ACCLIMATION_SECONDS);
    else this.level = Math.max(0, this.level - dt / (ACCLIMATION_SECONDS * 6));
  }

  /** Largest allowed distance from Nirn for this acclimation level. */
  maxRadius(): number {
    return FIRMAMENT_RADIUS - WALL_GAP - (SLIPSTREAM_DEPTH - WALL_GAP) * (1 - this.level);
  }

  /** Visual "conceptual abrasion": strongest when deep in the shell without acclimation. */
  distortion(depth: number): number {
    return depth > 0 ? Math.min(1, (0.25 + depth) * (1 - this.level * 0.85)) : 0;
  }
}

/** Clamps a Mundus-frame point: outside every god-plane and inside the allowed firmament radius. */
export function constrain(pM: Vec3, acclimation: Acclimation): Vec3 {
  let p = pM;
  for (const b of BODIES) {
    const v = sub(p, b.position);
    const r = length(v);
    const min = b.radius * 1.02;
    if (r < min) p = sub(b.position, scale(normalize(v), -min));
  }
  const rMax = acclimation.maxRadius();
  const r = length(p);
  return r > rMax ? scale(p, rMax / r) : p;
}
