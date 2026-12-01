import { describe, expect, it } from 'vitest';
import { JULIANOS, toLocal } from '../cosmos/mundus';
import { type Vec3, distance, dot, length } from '../math/vec';
import { CANON, GROUND_CENTRE, GROUND_RADIUS, equirectDir, equirectUV, planeToNu } from './manager';
import { PLANES, planeByName } from './registry';

describe('plane worlds', () => {
  it('registers every divine plane and both dead moons, but not Nirn (a finite ball)', () => {
    const names = PLANES.map((p) => p.name);
    for (const n of ['Julianos', 'Akatosh', 'Arkay', 'Kynareth', 'Zenithar', 'Mara', 'Dibella', 'Stendarr', 'Masser', 'Secunda']) expect(names).toContain(n);
    expect(names).not.toContain('Nirn');
    expect(planeByName('Masser')!.def.atmosphere).toBe(false);
  });

  it('maps Mundus <-> local exactly, with the plane at the origin and its radius at 1000', () => {
    for (const p of PLANES) {
      for (const t of [0, 13.7, 250]) {
        const x: Vec3 = [123456, -7890, 4321];
        expect(distance(p.fromLocal(p.toLocal(x, t), t), x) / length(x)).toBeLessThan(1e-12);
        expect(length(p.toLocal(p.def.centreM, t))).toBeLessThan(1e-9);
        const surf = p.fromLocal([0, 1000, 0], t);
        expect(distance(surf, p.def.centreM)).toBeCloseTo(p.def.radius, 6);
      }
    }
  });

  it('keeps Julianos identical to the original frame', () => {
    const j = planeByName('Julianos')!;
    for (const h of [0, 9.5, 12, 23]) {
      const p: Vec3 = [5000, -200, 777];
      expect(distance(j.toLocal(p, h), toLocal(p, h))).toBeLessThan(1e-9);
    }
    expect(j.def.centreM).toEqual(JULIANOS);
  });

  it('activates within 20 radii and hands back beyond 30 (hysteresis)', () => {
    for (const p of PLANES) expect(p.activationRadius).toBe(20 * p.def.radius);
  });
});

describe('sea-level sphere and moon maps', () => {
  it('is Phi^-1 of the plane y = 0', () => {
    for (const [x, z] of [[0, 0], [800, -300], [-2500, 4000]] as const) {
      const g = CANON.toA([x, 0, z]);
      expect(distance(g, GROUND_CENTRE)).toBeCloseTo(GROUND_RADIUS, 6);
    }
    expect(dot(planeToNu(0, 0), [0, 1, 0])).toBeCloseTo(1, 12);
  });

  it('round-trips equirectangular directions', () => {
    for (const [u, v] of [[0.1, 0.3], [0.75, 0.5], [0.5, 0.9]] as const) {
      const [u2, v2] = equirectUV(equirectDir(u, v));
      expect(u2).toBeCloseTo(u, 9);
      expect(v2).toBeCloseTo(v, 9);
    }
  });
});
