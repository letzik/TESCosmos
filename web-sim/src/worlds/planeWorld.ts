// A god-plane one can visit (Milestone 10). Every plane lives in canonical local units in which
// its horizon radius is R_H = 1000, so all the Julianos machinery (Phi, G_u, the sky, speeds)
// applies unchanged; the Mundus frame sees it scaled by sigma = radius / 1000, turned by its own
// spin and offset to its centre.

import * as THREE from 'three';
import { SUN_AXIS } from '../math/daycycle';
import { type Vec3, add, cross, dot, scale, sub } from '../math/vec';

export const CANONICAL_RADIUS = 1000;

export type RGB = readonly [number, number, number];

export interface Palette {
  readonly deepOcean: RGB;
  readonly ocean: RGB;
  readonly beach: RGB;
  readonly grass: RGB;
  readonly forest: RGB;
  readonly rock: RGB;
  readonly snow: RGB;
}

export interface PlaneWorldDef {
  readonly name: string;
  /** 'living': procedural geography; 'dead': a dead moon textured from a sphere map, with void holes. */
  readonly kind: 'living' | 'dead';
  readonly centreM: Vec3;
  readonly radius: number;
  /** Local days per Julianos day, and the local hour at Julianos's midnight of day 0. */
  readonly spinRate: number;
  readonly spinPhase: number;
  readonly atmosphere: boolean;
  /** living */
  readonly seed?: number;
  readonly palette?: Palette;
  readonly landmarks?: boolean;
  /** dead */
  readonly albedoUrl?: string;
  readonly tint?: RGB;
  readonly decaySeed?: number;
}

function rodrigues(v: Vec3, k: Vec3, a: number): Vec3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return add(add(scale(v, c), scale(cross(k, v), s)), scale(k, dot(k, v) * (1 - c)));
}

export interface Anchor {
  /** Geography point under the pole (render origin). */
  readonly cx: number;
  readonly cz: number;
  /** Rotation of render axes about the vertical: b = Rot(psi) (p - c). */
  readonly psi: number;
}

export const DEFAULT_ANCHOR: Anchor = { cx: 0, cz: 0, psi: 0 };

export class PlaneWorld {
  readonly def: PlaneWorldDef;
  readonly sigma: number;
  /** Perception anchor (Milestone 11): which part of the infinite plane faces the pole. */
  anchor: Anchor = DEFAULT_ANCHOR;
  /** Clock offset (local hours) introduced by re-anchoring. */
  clockShift = 0;

  constructor(def: PlaneWorldDef) {
    this.def = def;
    this.sigma = def.radius / CANONICAL_RADIUS;
  }

  get name(): string {
    return this.def.name;
  }

  /** Local time of day for a global clock (total Julianos hours). */
  hours(totalHours: number): number {
    const h = totalHours * this.def.spinRate + this.def.spinPhase + this.clockShift;
    return ((h % 24) + 24) % 24;
  }

  spinAngle(totalHours: number): number {
    return ((this.hours(totalHours) - 12) / 24) * 2 * Math.PI;
  }

  /** Mundus-frame direction -> local direction. */
  dirToLocal(dM: Vec3, totalHours: number): Vec3 {
    return rodrigues(dM, SUN_AXIS, this.spinAngle(totalHours));
  }

  dirFromLocal(dA: Vec3, totalHours: number): Vec3 {
    return rodrigues(dA, SUN_AXIS, -this.spinAngle(totalHours));
  }

  toLocal(pM: Vec3, totalHours: number): Vec3 {
    return scale(this.dirToLocal(sub(pM, this.def.centreM), totalHours), 1 / this.sigma);
  }

  fromLocal(pA: Vec3, totalHours: number): Vec3 {
    return add(scale(this.dirFromLocal(pA, totalHours), this.sigma), this.def.centreM);
  }

  /** Rotation taking Mundus-frame vectors to local (as a quaternion). */
  spinQuaternion(totalHours: number): THREE.Quaternion {
    return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...SUN_AXIS), this.spinAngle(totalHours));
  }

  /** Row-major 3x3: local -> Mundus frame. */
  localToMundusMatrix(totalHours: number): number[] {
    const c0 = this.dirFromLocal([1, 0, 0], totalHours);
    const c1 = this.dirFromLocal([0, 1, 0], totalHours);
    const c2 = this.dirFromLocal([0, 0, 1], totalHours);
    return [c0[0], c1[0], c2[0], c0[1], c1[1], c2[1], c0[2], c1[2], c2[2]];
  }

  /** Back to the default perception (the plane's origin at the pole, the canonical clock). */
  resetAnchor(): void {
    this.anchor = DEFAULT_ANCHOR;
    this.clockShift = 0;
  }

  get anchored(): boolean {
    return this.anchor !== DEFAULT_ANCHOR || this.clockShift !== 0;
  }

  /** Distance (Mundus units) at which a voyager hands over from the Mundus frame to this plane. */
  get activationRadius(): number {
    return 20 * this.def.radius;
  }
}
