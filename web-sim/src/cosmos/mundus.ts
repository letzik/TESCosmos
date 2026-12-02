// The Mundus star system, after the lore. All positions are in the Mundus frame M (Nirn at the
// origin), at the simulation epoch; the home plane is Julianos.
//
// Lore basis (see BRIEF.md §6):
//  - Michael Kirkbride, "Cosmology" (Temple Zero Society, 1999): the planets are the gods and
//    their planes, infinite, seen as spheres only through "mortal mental stress"; eight planets
//    for the Eight Divines; the Dominion Planets Akatosh, Julianos and Arkay are the eyes of the
//    Warrior, Sage (Mage) and Thief; stars are holes on the inside surface of space, equidistant
//    from Nirn; Magnus, the sun, is the largest tear; thirteen constellations, the last made of
//    unstars (the Snake / Serpent).
//  - UESP "Lore:Planets": Stendarr orbits Julianos; Mara orbits Zenithar and Dibella orbits Mara;
//    Kynareth, Akatosh and Arkay have no satellites; Baan Dar is a rogue plane with its own orbit.
//  - Birthsign months (Morning Star = Ritual ... Evening Star = Thief) give the zodiac order;
//    the Serpent has no month and wanders.
// Star patterns, colours, sizes and distances are this project's own design, not canon.

import { SUN_AXIS, SUN_NOON } from '../math/daycycle';
import { type Vec3, add, cross, dot, length, normalize, scale, sub } from '../math/vec';

export type BodyStyle = 'nirn' | 'deadMoon' | 'planet';

export interface Body {
  readonly name: string;
  /** Body it orbits ('' for Nirn / free bodies). */
  readonly parent: string;
  readonly position: Vec3;
  readonly radius: number;
  /** Base surface colour (sRGB-ish, 0..1) and secondary band colour. */
  readonly color: Vec3;
  readonly color2: Vec3;
  readonly style: BodyStyle;
}

export interface ConstellationStar {
  /** Unit direction from Nirn (Mundus frame). */
  readonly dir: Vec3;
  /** Relative brightness. */
  readonly mag: number;
}

export interface Constellation {
  readonly name: string;
  readonly month: string;
  /** Guardian of three others, with a Dominion Planet as its eye. */
  readonly guardian?: { readonly eye: string; readonly charges: readonly string[] };
  readonly stars: readonly ConstellationStar[];
  /** Index pairs into stars, for the star-chart overlay. */
  readonly lines: readonly (readonly [number, number])[];
  /** Direction of the centre (the eye, for guardians). */
  readonly centre: Vec3;
}

/** Radius of the firmament (the inside surface of space) around Nirn. */
export const FIRMAMENT_RADIUS = 2.0e6;
/** Magnus's angular radius as seen from Julianos (radians). */
export const MAGNUS_ANGULAR_RADIUS = 0.0095;
/** Julianos, the home plane: its centre in the Mundus frame at noon (frame M = Julianos-local at 12:00). */
export const JULIANOS: Vec3 = [26000, -9000, 38000];

const deg = Math.PI / 180;

/** Orthonormal tangent basis (e1, e2) at unit direction c. */
function tangentBasis(c: Vec3): [Vec3, Vec3] {
  const ref: Vec3 = Math.abs(c[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const e1 = normalize(cross(ref, c));
  return [e1, cross(c, e1)];
}

/** Direction at angular offset (x, y) in degrees from centre c. */
export function offsetDir(c: Vec3, x: number, y: number): Vec3 {
  const [e1, e2] = tangentBasis(c);
  const r = Math.hypot(x, y) * deg;
  if (r === 0) return c;
  const t = normalize(add(scale(e1, x), scale(e2, y)));
  return normalize(add(scale(c, Math.cos(r)), scale(t, Math.sin(r))));
}

// --- Zodiac: twelve monthly signs along a great circle through Julianos (the Mage's eye) -------

const MAGE_DIR = normalize(JULIANOS);
/** Normal of the zodiac's great circle (as seen from Nirn). */
export const ECLIPTIC_N = normalize(cross(MAGE_DIR, [0.2, 1, 0.1]));
const ECLIPTIC_T = normalize(cross(ECLIPTIC_N, MAGE_DIR));

const ZODIAC: readonly { name: string; month: string }[] = [
  { name: 'The Ritual', month: 'Morning Star' },
  { name: 'The Lover', month: "Sun's Dawn" },
  { name: 'The Lord', month: 'First Seed' },
  { name: 'The Mage', month: "Rain's Hand" },
  { name: 'The Shadow', month: 'Second Seed' },
  { name: 'The Steed', month: 'Midyear' },
  { name: 'The Apprentice', month: "Sun's Height" },
  { name: 'The Warrior', month: 'Last Seed' },
  { name: 'The Lady', month: 'Hearthfire' },
  { name: 'The Tower', month: 'Frostfall' },
  { name: 'The Atronach', month: "Sun's Dusk" },
  { name: 'The Thief', month: 'Evening Star' },
];

/** Centre direction (from Nirn) of zodiac sign k; the Mage (k = 3) sits on Julianos. */
export function zodiacCentre(k: number, latitude = 0): Vec3 {
  const a = (k - 3) * 30 * deg;
  const onCircle = normalize(add(scale(MAGE_DIR, Math.cos(a)), scale(ECLIPTIC_T, Math.sin(a))));
  return normalize(add(scale(onCircle, Math.cos(latitude * deg)), scale(ECLIPTIC_N, Math.sin(latitude * deg))));
}

// Original stick-figure patterns: [x°, y°, magnitude]; lines index into the list.
type Pattern = { pts: [number, number, number][]; lines: [number, number][]; eye?: number };
const PATTERNS: Record<string, Pattern> = {
  'The Warrior': {
    pts: [[0, 0, 0], [0, 4, 1.0], [-3, 2, 0.8], [3, 2, 0.8], [0, -4, 0.9], [-2, -8, 0.7], [2, -8, 0.7], [6, 6, 0.9], [8, 9, 0.6]],
    lines: [[1, 0], [0, 4], [4, 5], [4, 6], [2, 1], [1, 3], [3, 7], [7, 8]],
    eye: 0,
  },
  'The Mage': {
    pts: [[0, 0, 0], [0, 5, 0.9], [-3, -2, 0.8], [3, -2, 0.8], [-4, -7, 0.7], [4, -7, 0.7], [-6, 4, 0.9], [-6, -8, 0.6]],
    lines: [[1, 0], [0, 2], [0, 3], [2, 4], [3, 5], [4, 5], [6, 7]],
    eye: 0,
  },
  'The Thief': {
    pts: [[0, 0, 0], [-2, 3, 0.8], [2, 3, 0.8], [0, 6, 0.9], [-3, -4, 0.8], [3, -4, 0.7], [5, -1, 0.6]],
    lines: [[3, 1], [3, 2], [1, 0], [2, 0], [0, 4], [0, 5], [5, 6]],
    eye: 0,
  },
  'The Lady': { pts: [[0, 5, 0.9], [-2, 1, 0.7], [2, 1, 0.7], [-4, -5, 0.8], [4, -5, 0.8], [0, -2, 0.6]], lines: [[0, 1], [0, 2], [1, 3], [2, 4], [3, 5], [5, 4]] },
  'The Steed': { pts: [[-6, 0, 0.8], [-2, 2, 0.7], [3, 2, 0.8], [6, 5, 0.9], [-5, -4, 0.6], [4, -4, 0.6], [7, 1, 0.6]], lines: [[0, 1], [1, 2], [2, 3], [3, 6], [0, 4], [2, 5]] },
  'The Lord': { pts: [[0, 6, 1.0], [-3, 3, 0.7], [3, 3, 0.7], [0, 0, 0.8], [-2, -5, 0.7], [2, -5, 0.7]], lines: [[1, 0], [0, 2], [1, 3], [2, 3], [3, 4], [3, 5]] },
  'The Apprentice': { pts: [[0, 4, 0.8], [0, 0, 0.7], [-3, -3, 0.6], [3, -3, 0.6], [5, 4, 0.9]], lines: [[0, 1], [1, 2], [1, 3], [0, 4]] },
  'The Atronach': { pts: [[-3, 4, 0.8], [3, 4, 0.8], [-4, 0, 0.7], [4, 0, 0.7], [-3, -4, 0.8], [3, -4, 0.8], [0, 0, 0.9]], lines: [[0, 1], [1, 3], [3, 5], [5, 4], [4, 2], [2, 0], [2, 6], [6, 3]] },
  'The Ritual': { pts: [[0, 5, 0.9], [-4, 2, 0.7], [4, 2, 0.7], [-4, -3, 0.7], [4, -3, 0.7], [0, -5, 0.9]], lines: [[0, 1], [1, 3], [3, 5], [5, 4], [4, 2], [2, 0]] },
  'The Lover': { pts: [[-4, 3, 0.8], [-1, 4, 0.7], [0, 1, 0.9], [1, 4, 0.7], [4, 3, 0.8], [0, -5, 0.8]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [4, 5]] },
  'The Shadow': { pts: [[0, 5, 0.6], [-3, 1, 0.5], [3, 1, 0.5], [-2, -5, 0.6], [2, -5, 0.6]], lines: [[0, 1], [0, 2], [1, 3], [2, 4]] },
  'The Tower': { pts: [[0, 7, 1.0], [-1.5, 3, 0.7], [1.5, 3, 0.7], [-2, -2, 0.7], [2, -2, 0.7], [-3, -7, 0.8], [3, -7, 0.8]], lines: [[0, 1], [0, 2], [1, 3], [2, 4], [3, 5], [4, 6], [5, 6]] },
};

const GUARDIANS: Record<string, { eye: string; charges: string[] }> = {
  'The Warrior': { eye: 'Akatosh', charges: ['The Lady', 'The Steed', 'The Lord'] },
  'The Mage': { eye: 'Julianos', charges: ['The Apprentice', 'The Atronach', 'The Ritual'] },
  'The Thief': { eye: 'Arkay', charges: ['The Lover', 'The Shadow', 'The Tower'] },
};

function buildConstellation(k: number): Constellation {
  const { name, month } = ZODIAC[k];
  const p = PATTERNS[name];
  // Small latitude wobble so the band isn't a perfect line (guardians sit exactly on it).
  const centre = zodiacCentre(k, GUARDIANS[name] ? 0 : ((k * 37) % 9) - 4);
  const stars = p.pts.map(([x, y, mag]) => ({ dir: offsetDir(centre, x, y), mag }));
  return { name, month, guardian: GUARDIANS[name], stars, lines: p.lines, centre };
}

export const CONSTELLATIONS: readonly Constellation[] = ZODIAC.map((_, k) => buildConstellation(k));

/** The Serpent, made of unstars, wanders: one lap of a tilted great circle every SERPENT_DAYS. */
export const SERPENT_DAYS = 30;
const SERPENT_SHAPE: [number, number][] = [[-9, 0], [-6, 2], [-3, 0], [0, -2], [3, 0], [6, 2], [9, 1]];
export function serpentStars(totalHours: number): Vec3[] {
  const a = ((totalHours / 24) / SERPENT_DAYS) * 2 * Math.PI;
  const tilt = normalize(add(ECLIPTIC_N, scale(MAGE_DIR, 0.6)));
  const t2 = normalize(cross(tilt, MAGE_DIR));
  const centre = normalize(add(scale(MAGE_DIR, Math.cos(a)), scale(t2, Math.sin(a))));
  return SERPENT_SHAPE.map(([x, y]) => offsetDir(centre, x, y));
}

// --- Bodies ------------------------------------------------------------------------------

const at = (dir: Vec3, dist: number): Vec3 => scale(normalize(dir), dist);

// The Wheel (BRIEF.md §7.2): every Aedric plane lies in the zodiac plane around Nirn, so the
// system is a wheel seen from the pole and a line, a Tower, seen edge-on. Five primary spokes stand
// 60° apart (Julianos 0°, Kynareth 60°, Akatosh 120°, Zenithar 180°, Arkay 240°); the satellites
// keep close to their primaries; the sixth slot (300°) is left empty, the Missing God's absence
// (our design). zodiacCentre(k) sits at (k - 3) * 30° from Julianos.
const inWheel = (k: number, dist: number): Vec3 => at(zodiacCentre(k), dist);
const AKATOSH = at(CONSTELLATIONS[7].centre, 180000);
const ARKAY = at(CONSTELLATIONS[11].centre, 140000);
const ZENITHAR = inWheel(9, 110000);
const MARA = inWheel(9.22, 111000);

export const BODIES: readonly Body[] = [
  { name: 'Nirn', parent: '', position: [0, 0, 0], radius: 5200, color: [0.1, 0.3, 0.5], color2: [0.4, 0.34, 0.22], style: 'nirn' },
  { name: 'Masser', parent: 'Nirn', position: [7000, 2500, 9000], radius: 900, color: [1.0, 0.72, 0.6], color2: [1.0, 0.72, 0.6], style: 'deadMoon' },
  { name: 'Secunda', parent: 'Nirn', position: [-5000, 4000, 8000], radius: 420, color: [0.92, 0.94, 1.0], color2: [0.92, 0.94, 1.0], style: 'deadMoon' },
  { name: 'Julianos', parent: '', position: JULIANOS, radius: 1000, color: [0.42, 0.58, 0.26], color2: [0.07, 0.25, 0.45], style: 'planet' },
  { name: 'Stendarr', parent: 'Julianos', position: inWheel(3.45, length(JULIANOS) + 1500), radius: 650, color: [0.78, 0.82, 0.9], color2: [0.55, 0.62, 0.75], style: 'planet' },
  { name: 'Akatosh', parent: '', position: AKATOSH, radius: 1800, color: [1.0, 0.86, 0.55], color2: [1.0, 0.98, 0.9], style: 'planet' },
  { name: 'Arkay', parent: '', position: ARKAY, radius: 1100, color: [0.62, 0.66, 0.74], color2: [0.32, 0.34, 0.4], style: 'planet' },
  { name: 'Kynareth', parent: '', position: inWheel(5, 90000), radius: 1300, color: [0.7, 0.9, 1.0], color2: [0.95, 0.98, 1.0], style: 'planet' },
  { name: 'Zenithar', parent: '', position: ZENITHAR, radius: 1500, color: [0.72, 0.52, 0.3], color2: [0.95, 0.8, 0.45], style: 'planet' },
  { name: 'Mara', parent: 'Zenithar', position: MARA, radius: 600, color: [0.95, 0.62, 0.6], color2: [0.98, 0.85, 0.8], style: 'planet' },
  { name: 'Dibella', parent: 'Mara', position: inWheel(9.27, 112500), radius: 260, color: [1.0, 0.85, 0.92], color2: [0.95, 0.75, 0.95], style: 'planet' },
  { name: 'Baan Dar', parent: '', position: at([0.8, -0.3, -0.52], 60000), radius: 380, color: [0.35, 0.3, 0.38], color2: [0.6, 0.45, 0.25], style: 'planet' },
];

export const HOME_PLANE = 'Julianos';

/** Magnus on the firmament, placed so that from Julianos at noon it lies along SUN_NOON. */
export const MAGNUS: Vec3 = (() => {
  // Solve |J + t s| = R_F for t > 0.
  const b = dot(JULIANOS, SUN_NOON);
  const c = dot(JULIANOS, JULIANOS) - FIRMAMENT_RADIUS * FIRMAMENT_RADIUS;
  const t = -b + Math.sqrt(b * b - c);
  return add(JULIANOS, scale(SUN_NOON, t));
})();

/** Planet spin of Julianos: rotation taking Mundus-frame vectors to Julianos-local at a time of day. */
export function spinAngle(hours: number): number {
  return ((hours - 12) / 24) * 2 * Math.PI;
}

/** Rodrigues rotation about SUN_AXIS (the same rotation the day cycle applies to the sun). */
export function spin(v: Vec3, hours: number): Vec3 {
  const a = spinAngle(hours);
  const k = SUN_AXIS;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return add(add(scale(v, c), scale(cross(k, v), s)), scale(k, dot(k, v) * (1 - c)));
}

/** Mundus-frame position -> Julianos-local Space A position at a time of day. */
export function toLocal(pM: Vec3, hours: number): Vec3 {
  return spin(sub(pM, JULIANOS), hours);
}

/** Julianos-local Space A position -> Mundus-frame position at a time of day. */
export function fromLocal(pA: Vec3, hours: number): Vec3 {
  return add(spin(pA, 24 - hours), JULIANOS);
}

/** Row-major 3x3 of the inverse spin (Julianos-local -> Mundus frame). */
export function localToMundusMatrix(hours: number): number[] {
  const inv = (v: Vec3) => spin(v, 24 - hours + 0); // spin by -angle: spinAngle(24 - h) = -spinAngle(h) mod 2π
  const c0 = inv([1, 0, 0]);
  const c1 = inv([0, 1, 0]);
  const c2 = inv([0, 0, 1]);
  return [c0[0], c1[0], c2[0], c0[1], c1[1], c2[1], c0[2], c1[2], c2[2]];
}

export function bodyByName(name: string): Body {
  const b = BODIES.find((x) => x.name === name);
  if (!b) throw new Error(`no body ${name}`);
  return b;
}

export { length as vecLength };
