// The Wheel of the Aurbis (Milestone 12; BRIEF.md §7.2).
//
// Lore (UESP Lore:The Towers; Vivec, 36 Lessons, Sermon 21): Mundus is the hub; the eight spokes
// are the Aedra, their "lent bones" (the Earth Bones); the spaces between the spokes are Oblivion,
// the Daedric Princes; outside the spokes, the rim, is Aetherius. Turned on its side, the Wheel is
// a Tower; the Towers of Nirn are its idols, built on the Earth Bones' joint-points.
// Here: spokes are the lines from Nirn to the eight Aedric planes (all in the zodiac plane). The
// Tower <-> Aedra pairing and the Princes' sectors are this project's design, not canon.

import { type Vec3, cross, dot, length, normalize } from '../math/vec';
import { BODIES, ECLIPTIC_N, FIRMAMENT_RADIUS } from './mundus';

export interface Spoke {
  readonly plane: string;
  readonly tower: string;
  /** Walk-Brass "refuted itself into nonexistence": its spoke flickers. */
  readonly broken?: boolean;
}

export const SPOKES: readonly Spoke[] = [
  { plane: 'Akatosh', tower: 'Ada-Mantia' },
  { plane: 'Julianos', tower: 'Crystal-Like-Law' },
  { plane: 'Kynareth', tower: 'Snow Throat' },
  { plane: 'Arkay', tower: 'Red Tower' },
  { plane: 'Mara', tower: 'Green-Sap' },
  { plane: 'Stendarr', tower: 'White-Gold' },
  { plane: 'Zenithar', tower: 'Orichalc' },
  { plane: 'Dibella', tower: 'Walk-Brass', broken: true },
];

/** The sixteen Princes, two to each space between spokes (assignment is ours). */
export const PRINCES: readonly string[] = [
  'Azura', 'Boethiah', 'Clavicus Vile', 'Hermaeus Mora', 'Hircine', 'Malacath', 'Mehrunes Dagon', 'Mephala',
  'Meridia', 'Molag Bal', 'Namira', 'Nocturnal', 'Peryite', 'Sanguine', 'Sheogorath', 'Vaermina',
];

/** Wheel-plane basis: axis = ECLIPTIC_N; angle 0 towards Julianos. */
const AXIS = ECLIPTIC_N;
const E0 = normalize(BODIES.find((b) => b.name === 'Julianos')!.position);
const E1 = normalize(cross(AXIS, E0));

export function wheelAngle(p: Vec3): number {
  return Math.atan2(dot(p, E1), dot(p, E0));
}

export function wheelPoint(angle: number, radius: number): Vec3 {
  const c = Math.cos(angle) * radius;
  const s = Math.sin(angle) * radius;
  return [E0[0] * c + E1[0] * s, E0[1] * c + E1[1] * s, E0[2] * c + E1[2] * s];
}

export interface Sector {
  readonly prince: string;
  readonly angle: number;
}

/** Oblivion: the Princes between consecutive spokes (by angle), two per gap. */
export function oblivionSectors(): Sector[] {
  const angles = SPOKES.map((s) => wheelAngle(BODIES.find((b) => b.name === s.plane)!.position)).sort((a, b) => a - b);
  const out: Sector[] = [];
  let k = 0;
  for (let i = 0; i < angles.length; i++) {
    const a0 = angles[i];
    let a1 = angles[(i + 1) % angles.length];
    if (a1 <= a0) a1 += 2 * Math.PI;
    out.push({ prince: PRINCES[k++ % PRINCES.length], angle: a0 + (a1 - a0) / 3 });
    out.push({ prince: PRINCES[k++ % PRINCES.length], angle: a0 + (2 * (a1 - a0)) / 3 });
  }
  return out;
}

/** Distance of a point from the wheel plane (0 for the Aedric planes). */
export function offWheel(p: Vec3): number {
  return Math.abs(dot(p, AXIS));
}

export const WHEEL_AXIS = AXIS;
export const RIM_RADIUS = FIRMAMENT_RADIUS;
export { length as wheelLength };
