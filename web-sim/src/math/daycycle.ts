// Day/night cycle. The sun turns about a fixed Space A axis so that at noon it stands ~20° from
// the pole (the Space B continent is in daylight) and at midnight it is below the antipode side.
// In Space B the light is the Jacobian transport of this direction, so dawn and dusk sweep across
// the plane as a moving terminator (the globe's day/night boundary seen from inside).

import { type Vec3, add, cross, dot, normalize, scale } from './vec';

export const SUN_NOON: Vec3 = normalize([0.3, 1, 0.18]);
/** Rotation axis: perpendicular to the noon sun and close to Space A's z axis. */
export const SUN_AXIS: Vec3 = normalize(cross(SUN_NOON, [1, 0, 0]));

/** Rodrigues rotation of v about unit axis k by angle a. */
function rotate(v: Vec3, k: Vec3, a: number): Vec3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return add(add(scale(v, c), scale(cross(k, v), s)), scale(k, dot(k, v) * (1 - c)));
}

/** Unit sun direction in Space A at a time of day (hours, 12 = noon). */
export function sunDirection(hours: number): Vec3 {
  return rotate(SUN_NOON, SUN_AXIS, ((hours - 12) / 24) * 2 * Math.PI);
}

/** Lunar "decay spin": one full cycle of crescents every LUNAR_DAYS game days. */
export const LUNAR_DAYS = 8;

export class DayCycle {
  /** Total game hours elapsed since day 0, 00:00. */
  totalHours: number;
  /** Game hours per real second. */
  rate = 0.1;
  paused = false;

  constructor(startHour = 10) {
    this.totalHours = startHour;
  }

  get hours(): number {
    return ((this.totalHours % 24) + 24) % 24;
  }

  update(dt: number): void {
    if (!this.paused) this.totalHours += dt * this.rate;
  }

  shift(hours: number): void {
    this.totalHours += hours;
  }

  get sun(): Vec3 {
    return sunDirection(this.hours);
  }

  get moonSpin(): number {
    return ((this.totalHours / 24) / LUNAR_DAYS) * 2 * Math.PI;
  }

  get label(): string {
    const h = Math.floor(this.hours);
    const m = Math.floor((this.hours - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
}
