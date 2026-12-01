import { describe, expect, it } from 'vitest';
import { distance, length, normalize, scale, sub } from '../math/vec';
import { CATALOGUE, apparentRadius, holeApproachPoint, holeOf, pickStar, starByName, visibleHoles } from './catalogue';
import { BODIES, FIRMAMENT_RADIUS, JULIANOS, MAGNUS, fromLocal, toLocal } from './mundus';
import { Acclimation, SLIPSTREAM_DEPTH, WALL_GAP, constrain, nearestSurface, slipstreamDepth } from './voyage';

describe('star-hole catalogue', () => {
  it('has Magnus, the Nine Coruscations and the constellation stars, all on the firmament', () => {
    expect(starByName('Magnus')).toBeDefined();
    expect(CATALOGUE.filter((s) => s.kind === 'coruscation')).toHaveLength(9);
    expect(starByName('Xero-Lyg, the Black Star')!.intensity).toBe(0);
    for (const s of CATALOGUE) expect(length(holeOf(s).centre)).toBeCloseTo(FIRMAMENT_RADIUS, 3);
  });

  it('makes Magnus the largest tear, ~0.54° across from Julianos', () => {
    const magnus = starByName('Magnus')!;
    expect(distance(holeOf(magnus).centre, MAGNUS)).toBeLessThan(1e-6);
    expect(apparentRadius(magnus, JULIANOS)).toBeCloseTo(0.0095, 5);
    for (const s of CATALOGUE) if (s !== magnus) expect(s.alpha).toBeLessThan(magnus.alpha);
  });

  it('picks the star under the crosshair and keeps a forced target among the visible holes', () => {
    const londa = starByName('Londa-Vera, the Green Star')!;
    const view = normalize(sub(holeOf(londa).centre, JULIANOS));
    expect(pickStar(JULIANOS, view)?.name).toBe(londa.name);
    const vis = visibleHoles(JULIANOS, 16, londa);
    expect(vis).toContain(londa);
    expect(vis[0].name).toBe('Magnus');
  });

  it('stops just inside the firmament, on the tear axis', () => {
    const s = starByName('Mnemo-Li, the Blue Star')!;
    const p = holeApproachPoint(s);
    expect(FIRMAMENT_RADIUS - length(p)).toBeCloseTo(Math.max(3 * holeOf(s).radius, 40), 3);
  });
});

describe('voyage in the Mundus frame', () => {
  it('converts Julianos-local and Mundus positions both ways at any hour', () => {
    for (const h of [0, 7.3, 12, 19]) {
      const p: [number, number, number] = [123, -4567, 890];
      expect(distance(toLocal(fromLocal(p, h), h), p)).toBeLessThan(1e-9);
    }
  });

  it('finds the nearest surface', () => {
    expect(nearestSurface(scale(normalize(JULIANOS), length(JULIANOS) + 2000), 1000).name).toBe('Julianos');
    expect(nearestSurface([0, 0, 6000], 1000).name).toBe('Nirn');
    expect(nearestSurface([0, FIRMAMENT_RADIUS - 50, 0], 1000)).toEqual({ distance: 50, name: 'Firmament' });
  });

  it('keeps a voyager out of the god-planes', () => {
    const nirn = BODIES[0];
    const p = constrain([100, 0, 0], new Acclimation());
    expect(distance(p, nirn.position)).toBeCloseTo(nirn.radius * 1.02, 6);
  });

  it('lets one deeper into the Slipstream only as acclimation grows', () => {
    const a = new Acclimation();
    const atWall = [0, FIRMAMENT_RADIUS - 1, 0] as [number, number, number];
    expect(length(constrain(atWall, a))).toBeCloseTo(FIRMAMENT_RADIUS - SLIPSTREAM_DEPTH, 3);
    expect(slipstreamDepth(constrain(atWall, a))).toBeCloseTo(0, 9);
    for (let i = 0; i < 1000; i++) a.update(0.05, 0.5);
    expect(a.level).toBe(1);
    expect(length(constrain(atWall, a))).toBeCloseTo(FIRMAMENT_RADIUS - WALL_GAP, 3);
    expect(a.distortion(0.9)).toBeLessThan(a.distortion.call(Object.assign(new Acclimation(), { level: 0 }), 0.9));
  });
});
