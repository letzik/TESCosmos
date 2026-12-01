import { describe, expect, it } from 'vitest';
import { SUN_NOON, sunDirection } from '../math/daycycle';
import { type Vec3, distance, dot, length, normalize, sub } from '../math/vec';
import {
  BODIES,
  CONSTELLATIONS,
  FIRMAMENT_RADIUS,
  JULIANOS,
  MAGNUS,
  bodyByName,
  localToMundusMatrix,
  serpentStars,
  spin,
  toLocal,
} from './mundus';

const angleBetween = (a: Vec3, b: Vec3) => Math.acos(Math.min(1, Math.max(-1, dot(normalize(a), normalize(b)))));
const mulRM = (m: number[], v: Vec3): Vec3 => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];

describe('Mundus (lore structure)', () => {
  it('has the eight divine planets (Julianos is home), the moons of Nirn and Baan Dar', () => {
    const names = BODIES.map((b) => b.name);
    for (const n of ['Akatosh', 'Arkay', 'Dibella', 'Kynareth', 'Mara', 'Stendarr', 'Zenithar']) expect(names).toContain(n);
    expect(names).not.toContain('Julianos');
    for (const n of ['Nirn', 'Masser', 'Secunda', 'Baan Dar']) expect(names).toContain(n);
  });

  it('keeps the canonical satellite chains', () => {
    expect(bodyByName('Stendarr').parent).toBe('Julianos');
    expect(bodyByName('Mara').parent).toBe('Zenithar');
    expect(bodyByName('Dibella').parent).toBe('Mara');
    expect(distance(bodyByName('Stendarr').position, JULIANOS)).toBeLessThan(15000);
    expect(distance(bodyByName('Mara').position, bodyByName('Zenithar').position)).toBeLessThan(15000);
    expect(distance(bodyByName('Dibella').position, bodyByName('Mara').position)).toBeLessThan(5000);
  });

  it('has thirteen constellations: twelve monthly signs plus the wandering Serpent', () => {
    expect(CONSTELLATIONS).toHaveLength(12);
    expect(new Set(CONSTELLATIONS.map((c) => c.month)).size).toBe(12);
    const a = serpentStars(0);
    const b = serpentStars(24 * 5);
    expect(a).toHaveLength(7);
    expect(angleBetween(a[3], b[3])).toBeGreaterThan(0.5);
  });

  it('puts the Dominion Planets in the eyes of the guardian constellations (as seen from Nirn)', () => {
    const eyes: Record<string, string> = { 'The Warrior': 'Akatosh', 'The Thief': 'Arkay' };
    for (const c of CONSTELLATIONS.filter((x) => x.guardian)) {
      const eyeDir = c.guardian!.eye === 'Julianos' ? JULIANOS : bodyByName(c.guardian!.eye).position;
      expect(angleBetween(c.centre, eyeDir)).toBeLessThan(1e-9);
      if (eyes[c.name]) expect(c.guardian!.eye).toBe(eyes[c.name]);
    }
    const guardians = CONSTELLATIONS.filter((c) => c.guardian).flatMap((c) => c.guardian!.charges);
    expect(new Set(guardians).size).toBe(9);
  });

  it('puts Magnus on the firmament, along the noon sun as seen from Julianos', () => {
    expect(length(MAGNUS)).toBeCloseTo(FIRMAMENT_RADIUS, 3);
    expect(angleBetween(sub(MAGNUS, JULIANOS), SUN_NOON)).toBeLessThan(1e-9);
  });

  it('turns the whole firmament with the day: the sun and the stars stay locked together', () => {
    for (const h of [0, 6, 9.5, 12, 18]) {
      const sunLocal = normalize(toLocal(MAGNUS, h));
      expect(angleBetween(sunLocal, sunDirection(h))).toBeLessThan(1e-9);
      // local -> Mundus matrix inverts the spin
      const v: Vec3 = [0.3, -0.5, 0.81];
      const back = mulRM(localToMundusMatrix(h), spin(v, h));
      expect(distance(back, v)).toBeLessThan(1e-12);
    }
    // Nirn hangs where the previous fixed scene had it at noon.
    expect(distance(toLocal([0, 0, 0], 12), [-26000, 9000, -38000])).toBeLessThan(1e-9);
  });
});
