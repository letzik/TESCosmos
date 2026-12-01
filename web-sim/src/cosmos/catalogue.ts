// Catalogue of the star-holes one can fly to (Milestone 7). Every star is a tear in the
// firmament (the inside surface of space, radius FIRMAMENT_RADIUS around Nirn): a circular hole of
// angular radius `alpha` as seen from Nirn, i.e. physical radius R_F·alpha. "Larger stars are not
// closer to the mortal plane, they are just larger tears in Oblivion" (Kirkbride, Cosmology).
//
// Named stars from the lore (UESP Lore:Stars): Magnus, the Nine Coruscations of the Magna Ge
// (Iana-Lor the Violet Star ... Xero-Lyg the Black Star), the Southron Pole Star, the Northern
// Sisters, the Star of the East, the Three Stars of Locanda and Zenithar's blue star. Their
// positions and sizes are this project's design; the constellation stars come from mundus.ts.

import { type Vec3, add, distance, dot, normalize, scale, sub } from '../math/vec';
import { BODIES, CONSTELLATIONS, ECLIPTIC_N, FIRMAMENT_RADIUS, JULIANOS, MAGNUS, offsetDir, zodiacCentre } from './mundus';

export type StarKind = 'magnus' | 'coruscation' | 'named' | 'constellation';

export interface CatalogueStar {
  readonly name: string;
  readonly kind: StarKind;
  /** Unit direction from Nirn (Mundus frame). */
  readonly dir: Vec3;
  /** Angular radius of the tear as seen from Nirn (radians). */
  readonly alpha: number;
  /** Light colour (linear, 0..1); the Black Star is dark. */
  readonly color: Vec3;
  /** Brightness multiplier of the Aetherius light behind the tear. */
  readonly intensity: number;
}

/** Physical centre and radius of a star's tear on the firmament. */
export function holeOf(s: CatalogueStar): { centre: Vec3; radius: number } {
  return { centre: scale(s.dir, FIRMAMENT_RADIUS), radius: FIRMAMENT_RADIUS * s.alpha };
}

const MAGNUS_DIR = normalize(MAGNUS);
/** Magnus's tear is sized so that from Julianos it subtends ~0.54° (radius 0.0095 rad). */
const MAGNUS_ALPHA = (0.0095 * distance(MAGNUS, JULIANOS)) / FIRMAMENT_RADIUS;

const CORUSCATIONS: readonly [string, Vec3][] = [
  ['Iana-Lor, the Violet Star', [0.62, 0.38, 1.0]],
  ['Londa-Vera, the Green Star', [0.45, 1.0, 0.5]],
  ['Merid-Nunda, the Red Star', [1.0, 0.35, 0.3]],
  ['Mnemo-Li, the Blue Star', [0.4, 0.6, 1.0]],
  ['Prime Archon, the White Star', [1.0, 1.0, 1.0]],
  ['Sheza-Rana, the Cyan Star', [0.4, 1.0, 1.0]],
  ['Unala-Se, the Yellow Star', [1.0, 0.92, 0.4]],
  ['Valia-Sha, the Orange Star', [1.0, 0.62, 0.25]],
  ['Xero-Lyg, the Black Star', [0.04, 0.0, 0.08]],
];

function buildCatalogue(): CatalogueStar[] {
  const out: CatalogueStar[] = [];
  out.push({ name: 'Magnus', kind: 'magnus', dir: MAGNUS_DIR, alpha: MAGNUS_ALPHA, color: [1.0, 0.93, 0.8], intensity: 40 });

  // The Nine Coruscations ring the sky at mid-latitudes of the zodiac, 40° apart.
  CORUSCATIONS.forEach(([name, color], i) => {
    const dir = zodiacCentre(i * (12 / 9) + 0.5, i % 2 === 0 ? 28 : -24);
    out.push({ name, kind: 'coruscation', dir, alpha: 4.5e-4 + 1e-4 * (i % 3), color, intensity: name.includes('Black') ? 0 : 2.2 });
  });

  const pole = ECLIPTIC_N;
  const south = scale(pole, -1);
  const zen = BODIES.find((b) => b.name === 'Zenithar')!;
  out.push({ name: 'Southron Pole Star', kind: 'named', dir: south, alpha: 3.2e-4, color: [0.9, 0.95, 1.0], intensity: 3 });
  out.push({ name: 'Northern Sisters (I)', kind: 'named', dir: offsetDir(pole, -1.2, 0.4), alpha: 2.6e-4, color: [0.85, 0.9, 1.0], intensity: 3 });
  out.push({ name: 'Northern Sisters (II)', kind: 'named', dir: offsetDir(pole, 1.2, -0.4), alpha: 2.6e-4, color: [0.85, 0.9, 1.0], intensity: 3 });
  out.push({ name: 'Star of the East', kind: 'named', dir: zodiacCentre(4.5, 12), alpha: 3.5e-4, color: [1.0, 0.95, 0.85], intensity: 3 });
  ['I', 'II', 'III'].forEach((n, i) =>
    out.push({ name: `Three Stars of Locanda (${n})`, kind: 'named', dir: offsetDir(zodiacCentre(9.5, -30), i * 1.6 - 1.6, i === 1 ? 0.9 : 0), alpha: 2.2e-4, color: [1.0, 0.55, 0.45], intensity: 3 }),
  );
  // "Zenithar hangs near Tamriel" when his large blue star is visible: place it just off his planet.
  out.push({ name: "Zenithar's Blue Star", kind: 'named', dir: offsetDir(normalize(zen.position), 2.5, 1.5), alpha: 3.8e-4, color: [0.45, 0.65, 1.0], intensity: 3.5 });

  for (const c of CONSTELLATIONS) {
    c.stars.forEach((st, i) => {
      if (st.mag <= 0) return;
      out.push({
        name: `${c.name} ${'αβγδεζηθικ'[i] ?? i}`,
        kind: 'constellation',
        dir: st.dir,
        alpha: 6e-5 + 9e-5 * st.mag,
        color: [0.92, 0.94, 1.0],
        intensity: 2.5,
      });
    });
  }
  return out;
}

export const CATALOGUE: readonly CatalogueStar[] = buildCatalogue();

export function starByName(name: string): CatalogueStar | undefined {
  return CATALOGUE.find((s) => s.name === name);
}

/** Apparent angular radius of a tear from a Mundus-frame point. */
export function apparentRadius(s: CatalogueStar, fromM: Vec3): number {
  const { centre, radius } = holeOf(s);
  return Math.atan2(radius, Math.max(1e-6, distance(centre, fromM)));
}

/** The k tears that look largest from a point (Magnus and a forced target are always kept). */
export function visibleHoles(fromM: Vec3, k: number, forced?: CatalogueStar): CatalogueStar[] {
  const ranked = [...CATALOGUE].sort((a, b) => apparentRadius(b, fromM) - apparentRadius(a, fromM)).slice(0, k);
  if (forced && !ranked.includes(forced)) ranked[ranked.length - 1] = forced;
  return ranked;
}

/** The catalogue star nearest to a view direction (Mundus frame) within maxAngle, or null. */
export function pickStar(fromM: Vec3, viewDirM: Vec3, maxAngle = 0.12): CatalogueStar | null {
  let best: CatalogueStar | null = null;
  let bestA = maxAngle;
  for (const s of CATALOGUE) {
    const to = normalize(sub(holeOf(s).centre, fromM));
    const a = Math.acos(Math.max(-1, Math.min(1, dot(to, normalize(viewDirM)))));
    // Prefer bigger tears when they are about equally close to the crosshair.
    const score = a - 0.02 * Math.log10(1 + apparentRadius(s, fromM) * 1e4);
    if (score < bestA) {
      bestA = score;
      best = s;
    }
  }
  return best;
}

/** Where to stop in front of a tear: on its axis, just inside the firmament. */
export function holeApproachPoint(s: CatalogueStar, standoff?: number): Vec3 {
  const { centre, radius } = holeOf(s);
  const off = standoff ?? Math.max(3 * radius, 40);
  return add(centre, scale(s.dir, -off));
}
