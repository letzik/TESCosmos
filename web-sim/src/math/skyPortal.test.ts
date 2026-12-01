import { describe, expect, it } from 'vitest';
import { Cosmology } from './cosmology';
import { SkyPortal } from './skyPortal';
import { type Vec3, add, distance, length, normalize, scale, sub } from './vec';

const cosmo = new Cosmology();
const portal = new SkyPortal(cosmo);
const D = portal.params.portalDistance;

const eyes: Vec3[] = [
  [0, 60, 0],
  [-450, 95, 1400],
  [800, 150, -300],
  [30, cosmo.skyHeight - 0.5, -20],
];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}
const rand = rng(7);
const randDir = (): Vec3 => normalize([rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1]);

describe('reverse sky portal H_u', () => {
  it('u = 0 is exactly Phi (Space A placed by the true inversion)', () => {
    for (const eye of eyes) {
      const s = portal.state(eye, 0);
      for (let i = 0; i < 200; i++) {
        const a = scale(randDir(), 1100 + rand() * 50000);
        const viaH = add(eye, portal.toRender(s, a));
        const exact = cosmo.toB(a);
        expect(distance(viaH, exact) / Math.max(1, length(exact))).toBeLessThan(1e-8);
      }
    }
  });

  it('toA inverts toRender for every u', () => {
    for (const u of [0, 0.5, 1]) {
      const s = portal.state(eyes[1], u);
      for (let i = 0; i < 100; i++) {
        const a = scale(randDir(), 1200 + rand() * 20000);
        expect(distance(portal.toA(s, portal.toRender(s, a)), a) / length(a)).toBeLessThan(1e-8);
      }
    }
  });

  it('the analytic rim separates near and far Space A exactly, for every u', () => {
    for (const eye of eyes) {
      for (const u of [0, 0.3, 0.7, 0.98, 1]) {
        const s = portal.state(eye, u);
        let checked = 0;
        for (let i = 0; i < 300; i++) {
          const p = scale(randDir(), rand() * 6000);
          const a = portal.toA(s, p);
          const r = length(sub(a, cosmo.antipode));
          if (!Number.isFinite(r) || Math.abs(r - D) < 1e-3 * D) continue;
          const far = s.farSign * portal.rimValue(s, p) > 0;
          expect(far).toBe(r > D);
          checked++;
        }
        expect(checked).toBeGreaterThan(250);
        // The eye itself is always on the near side.
        expect(s.farSign * portal.rimValue(s, [0, 0, 0])).toBeLessThan(0);
      }
    }
  });

  it('at u = 0 the portal is a small ball around the zenith point Q_B', () => {
    const eye = eyes[0];
    const s = portal.state(eye, 0);
    const { k, m, c } = s.rim;
    const centre = scale(m, -1 / (2 * k));
    const radius = Math.sqrt(Math.max(0, (m[0] ** 2 + m[1] ** 2 + m[2] ** 2) / (4 * k * k) - c / k));
    expect(distance(add(eye, centre), [0, cosmo.zenithHeight, 0])).toBeLessThan(1e-6);
    expect(radius).toBeCloseTo(cosmo.K / D, 6);
    // Far region = inside that ball.
    expect(s.farSign * portal.rimValue(s, centre)).toBeGreaterThan(0);
  });

  it('at u = 1 everything beyond D lies outside a sphere around the eye: the full Space A sky', () => {
    const s = portal.state(eyes[3], 1);
    for (let i = 0; i < 100; i++) {
      const dir = randDir();
      // Every ray direction eventually reaches the far region.
      expect(s.farSign * portal.rimValue(s, scale(dir, 1e6))).toBeGreaterThan(0);
    }
  });

  it('u_B is 1 at the sky plane and decays with depth', () => {
    expect(portal.u(0)).toBe(1);
    expect(portal.u(-3)).toBe(1);
    expect(portal.u(100)).toBeLessThan(0.02);
  });
});
