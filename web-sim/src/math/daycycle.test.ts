import { describe, expect, it } from 'vitest';
import { Cosmology } from './cosmology';
import { DayCycle, SUN_NOON, sunDirection } from './daycycle';
import { dot, length } from './vec';

const cosmo = new Cosmology();

describe('day cycle', () => {
  it('stays a unit vector, is the noon sun at 12:00 and opposite at midnight', () => {
    for (let h = 0; h < 24; h += 0.5) expect(length(sunDirection(h))).toBeCloseTo(1, 12);
    expect(dot(sunDirection(12), SUN_NOON)).toBeCloseTo(1, 12);
    expect(dot(sunDirection(0), SUN_NOON)).toBeCloseTo(-1, 12);
  });

  it('gives day at the pole (the landing site) at noon and night at midnight, in Space B terms', () => {
    // The Space B light direction at the plane origin is the Jacobian transport of the sun.
    const pole: [number, number, number] = [0, cosmo.R, 0];
    const J = cosmo.jacobianToB(pole);
    expect(J.rotate(sunDirection(12))[1]).toBeGreaterThan(0.9);
    expect(J.rotate(sunDirection(0))[1]).toBeLessThan(-0.9);
    expect(Math.abs(J.rotate(sunDirection(6))[1])).toBeLessThan(0.4);
  });

  it('advances, wraps and pauses', () => {
    const c = new DayCycle(23);
    c.rate = 1;
    c.update(2);
    expect(c.hours).toBeCloseTo(1, 9);
    expect(c.label).toBe('01:00');
    c.paused = true;
    c.update(5);
    expect(c.hours).toBeCloseTo(1, 9);
    c.shift(-2);
    expect(c.label).toBe('23:00');
  });
});
