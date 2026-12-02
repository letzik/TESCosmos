// The visitable god-planes (Milestone 10; BRIEF.md §7). Nirn is absent on purpose: by the lore it
// is the one finite ball, not a plane, and gets its own milestone. Palettes and seeds are this
// project's design (the lore gives the gods' natures, not their landscapes).

import { JULIANOS, bodyByName } from '../cosmos/mundus';
import type { Palette, PlaneWorldDef } from './planeWorld';
import { PlaneWorld } from './planeWorld';

const P = (p: Partial<Palette>): Palette => ({
  deepOcean: [0.03, 0.09, 0.22],
  ocean: [0.07, 0.25, 0.45],
  beach: [0.82, 0.76, 0.55],
  grass: [0.42, 0.58, 0.26],
  forest: [0.17, 0.36, 0.17],
  rock: [0.45, 0.41, 0.37],
  snow: [0.93, 0.94, 0.97],
  ...p,
});

const living = (name: string, seed: number, palette: Palette, spinRate: number, spinPhase: number): PlaneWorldDef => {
  const b = bodyByName(name);
  return { name, kind: 'living', centreM: b.position, radius: b.radius, spinRate, spinPhase, atmosphere: true, seed, palette };
};

export const PLANE_DEFS: readonly PlaneWorldDef[] = [
  {
    name: 'Julianos',
    kind: 'living',
    centreM: JULIANOS,
    radius: 1000,
    spinRate: 1,
    spinPhase: 0,
    atmosphere: true,
    seed: 1337,
    palette: P({}),
    landmarks: true,
  },
  // Akatosh, time and the dragon: gold and amber.
  living('Akatosh', 101, P({ deepOcean: [0.2, 0.11, 0.03], ocean: [0.42, 0.26, 0.07], beach: [0.95, 0.86, 0.58], grass: [0.82, 0.66, 0.28], forest: [0.6, 0.42, 0.14], rock: [0.62, 0.52, 0.4], snow: [1.0, 0.96, 0.82] }), 1.3, 3),
  // Arkay, the cycle of life and death: misted greys.
  living('Arkay', 202, P({ deepOcean: [0.06, 0.08, 0.11], ocean: [0.13, 0.17, 0.21], beach: [0.6, 0.6, 0.58], grass: [0.45, 0.5, 0.47], forest: [0.25, 0.3, 0.3], rock: [0.5, 0.5, 0.52], snow: [0.86, 0.88, 0.92] }), 0.8, 7),
  // Kynareth, sky and wind: pale cyan plateaus.
  living('Kynareth', 303, P({ ocean: [0.22, 0.52, 0.74], beach: [0.9, 0.92, 0.9], grass: [0.6, 0.84, 0.8], forest: [0.34, 0.64, 0.6], rock: [0.74, 0.84, 0.9] }), 1.6, 11),
  // Zenithar, work and wealth: bronze and ochre.
  living('Zenithar', 404, P({ ocean: [0.14, 0.24, 0.3], beach: [0.86, 0.72, 0.45], grass: [0.64, 0.5, 0.25], forest: [0.45, 0.33, 0.15], rock: [0.55, 0.4, 0.3], snow: [0.95, 0.85, 0.6] }), 0.9, 15),
  // Mara, love: rose meadows.
  living('Mara', 505, P({ ocean: [0.24, 0.2, 0.42], grass: [0.8, 0.5, 0.5], forest: [0.6, 0.3, 0.36], rock: [0.62, 0.48, 0.5] }), 1.1, 19),
  // Dibella, beauty: pearl and lilac.
  living('Dibella', 606, P({ ocean: [0.44, 0.4, 0.6], beach: [0.95, 0.9, 0.92], grass: [0.9, 0.8, 0.88], forest: [0.74, 0.6, 0.76], rock: [0.88, 0.86, 0.92] }), 1.2, 22),
  // Stendarr, mercy and justice: silver-blue.
  living('Stendarr', 707, P({ ocean: [0.1, 0.18, 0.35], grass: [0.55, 0.65, 0.75], forest: [0.34, 0.45, 0.6], rock: [0.7, 0.72, 0.78] }), 1.05, 2),
  // The dead moons (Kirkbride, Cosmology): albedo from NASA/USGS maps, as in the games.
  {
    name: 'Masser',
    kind: 'dead',
    centreM: bodyByName('Masser').position,
    radius: bodyByName('Masser').radius,
    spinRate: 1 / 8,
    spinPhase: 0,
    atmosphere: false,
    albedoUrl: `${import.meta.env.BASE_URL}textures/masser_albedo.jpg`,
    tint: [1.08, 0.82, 0.72],
    decaySeed: 1,
  },
  {
    name: 'Secunda',
    kind: 'dead',
    centreM: bodyByName('Secunda').position,
    radius: bodyByName('Secunda').radius,
    spinRate: 1 / (8 * 1.37),
    spinPhase: 8,
    atmosphere: false,
    albedoUrl: `${import.meta.env.BASE_URL}textures/secunda_albedo.jpg`,
    tint: [0.95, 0.97, 1.02],
    decaySeed: 2,
  },
];

export const PLANES: readonly PlaneWorld[] = PLANE_DEFS.map((d) => new PlaneWorld(d));

export function planeByName(name: string): PlaneWorld | undefined {
  return PLANES.find((p) => p.name === name);
}
