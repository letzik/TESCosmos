import { describe, expect, it } from 'vitest';
import { Cosmology } from './cosmology';
import { Unfolding, sct } from './unfold';
import { type Vec3, add, distance, dot, length, scale, sub } from './vec';

const cosmo = new Cosmology();
const unf = new Unfolding(cosmo);
const R = cosmo.R;

const terrainPoints: Vec3[] = [];
for (let i = 0; i < 400; i++) {
  const a = i * 2.399963;
  const r = 30 * Math.sqrt(i) * 10;
  terrainPoints.push([r * Math.cos(a), (i % 7) * 20 - 30, r * Math.sin(a)]);
}
const eyes: Vec3[] = [
  [0, R * 1.5, 0],
  [2000, 1200, -900],
  [-300, 1003, 200],
  scale([0.3, 0.9, -0.31], (R + 40) / length([0.3, 0.9, -0.31])),
  [0, -R * 4, 100],
];

function jacobianFD(f: (p: Vec3) => Vec3, p: Vec3, e = 1e-4): Vec3[] {
  const cols: Vec3[] = [];
  for (const k of [0, 1, 2]) {
    const dp: Vec3 = [k === 0 ? e : 0, k === 1 ? e : 0, k === 2 ? e : 0];
    cols.push(scale(sub(f(add(p, dp)), f(sub(p, dp))), 1 / (2 * e)));
  }
  return cols;
}

describe('SCT', () => {
  it('fixes the origin with identity derivative and inverts with -beta', () => {
    const beta: Vec3 = [0.001, -0.002, 0.0005];
    expect(length(sct(beta, [0, 0, 0]))).toBe(0);
    const J = jacobianFD((x) => sct(beta, x), [0, 0, 0], 1e-6);
    expect(distance(J[0], [1, 0, 0]) + distance(J[1], [0, 1, 0]) + distance(J[2], [0, 0, 1])).toBeLessThan(1e-8);
    const x: Vec3 = [120, -40, 75];
    expect(distance(sct(scale(beta, -1), sct(beta, x)), x)).toBeLessThan(1e-9);
  });
});

describe('unfolding family G_u', () => {
  it('u = 0 is exactly Phi^-1 (the globe)', () => {
    for (const eye of eyes) {
      const s = unf.state(eye, 0);
      for (const b of terrainPoints) {
        const viaG = add(eye, unf.toRender(s, b));
        const exact = cosmo.toA(b);
        expect(distance(viaG, exact) / Math.max(1, length(exact))).toBeLessThan(1e-9);
      }
    }
  });

  it('u = 1 is the affine Space B view from Phi(eye) (a similarity)', () => {
    const eye = eyes[1];
    const s = unf.state(eye, 1);
    const p0 = unf.toRender(s, terrainPoints[3]);
    const p1 = unf.toRender(s, terrainPoints[50]);
    const b0 = terrainPoints[3];
    const b1 = terrainPoints[50];
    expect(distance(p0, p1)).toBeCloseTo(distance(b0, b1) * s.lambdaA, 6);
    // Midpoints map to midpoints only for affine maps.
    const mid = unf.toRender(s, scale(add(b0, b1), 0.5));
    expect(distance(mid, scale(add(p0, p1), 0.5))).toBeLessThan(1e-9);
  });

  it('keeps the eye and the local frame fixed for every u (near field never moves)', () => {
    const eye = eyes[3];
    const ref = unf.state(eye, 0);
    const Jref = jacobianFD((b) => unf.toRender(ref, b), ref.bEye);
    for (const u of [0.2, 0.5, 0.9, 1]) {
      const s = unf.state(eye, u);
      expect(length(unf.toRender(s, s.bEye))).toBeLessThan(1e-12);
      const J = jacobianFD((b) => unf.toRender(s, b), s.bEye);
      for (const k of [0, 1, 2]) expect(distance(J[k], Jref[k])).toBeLessThan(1e-6);
    }
  });

  it('is conformal for every u', () => {
    for (const u of [0, 0.3, 0.7, 0.95]) {
      const s = unf.state(eyes[2], u);
      for (const b of terrainPoints.slice(0, 60)) {
        const [a, c, e] = jacobianFD((x) => unf.toRender(s, x), b);
        const la = length(a);
        expect(length(c) / la).toBeCloseTo(1, 5);
        expect(length(e) / la).toBeCloseTo(1, 5);
        expect(dot(a, c) / (la * la)).toBeCloseTo(0, 5);
      }
    }
  });

  it('fromRender inverts toRender', () => {
    for (const u of [0, 0.4, 1]) {
      const s = unf.state(eyes[1], u);
      for (const b of terrainPoints.slice(0, 80)) {
        expect(distance(unf.fromRender(s, unf.toRender(s, b)), b)).toBeLessThan(1e-7 * Math.max(1, length(b)));
      }
    }
  });

  it("realises the brief's law R_eff(u) = R_H / (1 - u) for the sky plane through the eye", () => {
    const eye = scale([0.4, 0.8, 0.2], R / length([0.4, 0.8, 0.2])); // on the horizon: b_e on the sky plane
    for (const u of [0, 0.25, 0.5, 0.8]) {
      const s = unf.state(eye, u);
      // Image of the sky plane: the sphere through four image points.
      const pts = ([[0.1, 0.2], [400, -50], [-250, 300], [120, -420]] as const).map(([dx, dz]) =>
        unf.toRender(s, [s.bEye[0] + dx, cosmo.skyHeight, s.bEye[2] + dz]),
      );
      const circumradius = circumsphereRadius(pts);
      expect(circumradius / (R / (1 - u))).toBeCloseTo(1, 4);
    }
  });

  it('u(d) is 1 at the horizon and decays away from it', () => {
    expect(unf.u(0)).toBe(1);
    expect(unf.u(-5)).toBe(1);
    expect(unf.u(1e6)).toBeLessThan(1e-9);
    expect(Unfolding.lensStrength(1, 1.5)).toBe(0);
    // Barely noticeable from the Orbit bookmark (d ~ 7900), negligible far out.
    expect(Unfolding.lensStrength(0, 1.6, 7900)).toBeLessThan(0.2);
    expect(Unfolding.lensStrength(0, 1.6, 50000)).toBeLessThan(0.005);
  });
});


/** Radius of the sphere through four points (solve the 3x3 linear system for the centre). */
function circumsphereRadius(p: Vec3[]): number {
  const [a, ...rest] = p;
  const rows = rest.map((q) => [2 * (q[0] - a[0]), 2 * (q[1] - a[1]), 2 * (q[2] - a[2]), dot(q, q) - dot(a, a)]);
  const det3 = (m: number[][]) =>
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
    m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
    m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det3(rows.map((r) => r.slice(0, 3)));
  const centre = [0, 1, 2].map((k) => det3(rows.map((r) => r.slice(0, 3).map((v, j) => (j === k ? r[3] : v)))) / D) as unknown as Vec3;
  return distance(centre, a);
}
