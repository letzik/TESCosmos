import { describe, expect, it } from 'vitest';
import { Cosmology, type Frame } from './cosmology';
import { type Vec3, cross, distance, dot, length, normalize } from './vec';

const cosmo = new Cosmology();
const R = cosmo.R;

// Deterministic PRNG for reproducible random tests.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const rand = rng(42);
const randDir = (): Vec3 => {
  const z = rand() * 2 - 1;
  const a = rand() * Math.PI * 2;
  const s = Math.sqrt(1 - z * z);
  return [s * Math.cos(a), z, s * Math.sin(a)];
};
/** Random point at a given radius, avoiding a small cap around the antipode (Q = infinity). */
const randPointAt = (r: number): Vec3 => {
  for (;;) {
    const d = randDir();
    if (d[1] > -0.95) return [d[0] * r, d[1] * r, d[2] * r];
  }
};
const randFrame = (): Frame => {
  const forward = randDir();
  const right = normalize(cross(forward, randDir()));
  return { forward, up: cross(right, forward), right };
};

describe('Phi / Phi^-1', () => {
  it('round-trips points inside and outside the horizon', () => {
    for (let i = 0; i < 2000; i++) {
      const p = randPointAt(R * (0.2 + rand() * 20));
      const back = cosmo.toA(cosmo.toB(p));
      expect(distance(back, p) / length(p)).toBeLessThan(1e-12);
    }
  });

  it('maps the horizon sphere onto the sky plane', () => {
    for (let i = 0; i < 500; i++) {
      expect(cosmo.toB(randPointAt(R))[1]).toBeCloseTo(cosmo.skyHeight, 8);
    }
  });

  it('puts the inside below the sky and the outside above it', () => {
    for (let i = 0; i < 500; i++) {
      expect(cosmo.toB(randPointAt(R * 0.9))[1]).toBeLessThan(cosmo.skyHeight);
      const above = cosmo.toB(randPointAt(R * 1.1))[1];
      expect(above).toBeGreaterThan(cosmo.skyHeight);
    }
  });

  it('sends the pole to the plane origin and A-infinity to the zenith point', () => {
    const pole = cosmo.toB([0, R, 0]);
    expect(pole[0]).toBeCloseTo(0, 12);
    expect(pole[1]).toBeCloseTo(cosmo.skyHeight, 9);
    const far = cosmo.toB([3e9, 1e9, -2e9]);
    expect(distance(far, [0, cosmo.zenithHeight, 0])).toBeLessThan(1e-2);
  });

  it('is stereographic on the horizon: rho = 2 S R tan(theta/2)', () => {
    for (const theta of [0.1, 0.5, 1.0, 2.0, 3.0]) {
      const p: Vec3 = [R * Math.sin(theta), R * Math.cos(theta), 0];
      const b = cosmo.toB(p);
      expect(Math.hypot(b[0], b[2])).toBeCloseTo(cosmo.horizonPlaneRadius(theta), 6);
    }
  });

  it("reproduces the brief's dolly curve along the polar axis (k_dolly = 1/2R), C1 at d = 0", () => {
    for (const d of [-500, -50, -1, 0, 1, 50, 500, 1e5]) {
      expect(cosmo.toB([0, R + d, 0])[1] - cosmo.skyHeight).toBeCloseTo(cosmo.axialDepth(d), 6);
      if (d >= 0) {
        expect(cosmo.axialDepth(d)).toBeCloseTo(d / (1 + cosmo.kDolly * Math.max(0, d)), 9);
      }
    }
    const h = 1e-4;
    const slopeOut = (cosmo.axialDepth(h) - cosmo.axialDepth(0)) / h;
    const slopeIn = (cosmo.axialDepth(0) - cosmo.axialDepth(-h)) / h;
    expect(slopeOut).toBeCloseTo(cosmo.S, 5);
    expect(slopeIn).toBeCloseTo(cosmo.S, 5);
  });
});

describe('Jacobian', () => {
  it('matches finite differences of Phi', () => {
    for (let i = 0; i < 200; i++) {
      const p = randPointAt(R * (0.5 + rand() * 3));
      const J = cosmo.jacobianToB(p);
      const e = 1e-3;
      for (const axis of [0, 1, 2]) {
        const dp: Vec3 = [axis === 0 ? e : 0, axis === 1 ? e : 0, axis === 2 ? e : 0];
        const pp: Vec3 = [p[0] + dp[0], p[1] + dp[1], p[2] + dp[2]];
        const pm: Vec3 = [p[0] - dp[0], p[1] - dp[1], p[2] - dp[2]];
        const bp = cosmo.toB(pp);
        const bm = cosmo.toB(pm);
        const fd: Vec3 = [(bp[0] - bm[0]) / (2 * e), (bp[1] - bm[1]) / (2 * e), (bp[2] - bm[2]) / (2 * e)];
        const an = J.rotate([dp[0] / e, dp[1] / e, dp[2] / e]).map((c) => c * J.lambda) as unknown as Vec3;
        expect(distance(fd, an)).toBeLessThan(1e-5 * Math.max(1, J.lambda));
      }
    }
  });

  it('is conformal and orientation-preserving (rot in SO(3))', () => {
    for (let i = 0; i < 500; i++) {
      const J = cosmo.jacobianToB(randPointAt(R * (0.3 + rand() * 5)));
      const ex = J.rotate([1, 0, 0]);
      const ey = J.rotate([0, 1, 0]);
      const ez = J.rotate([0, 0, 1]);
      expect(length(ex)).toBeCloseTo(1, 12);
      expect(dot(ex, ey)).toBeCloseTo(0, 12);
      expect(dot(cross(ex, ey), ez)).toBeCloseTo(1, 12);
    }
  });

  it('is the identity at the pole (1:1 crossing there): outward -> up', () => {
    const J = cosmo.jacobianToB([0, R, 0]);
    expect(J.lambda).toBeCloseTo(cosmo.S, 12);
    const up = J.rotate([0, 1, 0]);
    expect(up[1]).toBeCloseTo(1, 12);
    expect(J.rotate([1, 0, 0])[0]).toBeCloseTo(1, 12);
    expect(J.rotate([0, 0, 1])[2]).toBeCloseTo(1, 12);
  });

  it('scales by S sec^2(theta/2) on the horizon', () => {
    for (const theta of [0.3, 1.2, 2.5]) {
      const J = cosmo.jacobianToB([R * Math.sin(theta), R * Math.cos(theta), 0]);
      expect(J.lambda).toBeCloseTo(cosmo.S / Math.cos(theta / 2) ** 2, 9);
    }
  });
});

describe('frame and velocity transport', () => {
  it('accumulates no drift over 10,000 A -> B -> A crossings', () => {
    let p = randPointAt(R);
    let f = randFrame();
    const p0 = p;
    const f0 = f;
    let v: Vec3 = [3, -1, 2];
    const v0 = v;
    for (let i = 0; i < 10_000; i++) {
      const b = cosmo.toB(p);
      const fB = cosmo.frameToB(p, f);
      const vB = cosmo.velocityToB(p, v);
      f = cosmo.frameToA(b, fB);
      v = cosmo.velocityToA(b, vB);
      p = cosmo.toA(b);
    }
    expect(distance(p, p0)).toBeLessThan(1e-9);
    expect(distance(f.forward, f0.forward)).toBeLessThan(1e-11);
    expect(distance(f.up, f0.up)).toBeLessThan(1e-11);
    expect(distance(v, v0)).toBeLessThan(1e-10);
    expect(dot(f.forward, f.up)).toBeCloseTo(0, 12);
  });

  it('transported frames stay orthonormal and right-handed at any crossing point', () => {
    for (let i = 0; i < 500; i++) {
      const p = randPointAt(R * (0.98 + rand() * 0.04));
      const fB = cosmo.frameToB(p, randFrame());
      expect(length(fB.forward)).toBeCloseTo(1, 12);
      expect(dot(fB.forward, fB.up)).toBeCloseTo(0, 12);
      expect(dot(cross(fB.forward, fB.up), fB.right)).toBeCloseTo(1, 12); // right = forward x up
    }
  });

  it('a descent onto the pole becomes a descent onto the plane origin', () => {
    const vB = cosmo.velocityToB([0, R, 0], [0, -10, 0]);
    expect(vB[1]).toBeCloseTo(-10 * cosmo.S, 9);
  });
});
