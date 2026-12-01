// Milestone 1 acceptance: identical coastlines and landmarks across the Space A globe and the
// Space B terrain. The globe and the overlays are built through separate code paths, then
// checked against the plane geography through Phi.

import { describe, expect, it } from 'vitest';
import { Cosmology } from '../math/cosmology';
import { isoSegments, sampleGrid } from '../math/contour';
import { Geography, WORLD_HALF_EXTENT } from '../math/geography';
import { hash2i, noise2 } from '../math/noise';
import { buildGlobeGeometry } from './globeDebug';

const cosmo = new Cosmology();
const geo = new Geography();

describe('geography', () => {
  it('is deterministic and pinned (port contract for Python / GLSL)', () => {
    expect([hash2i(0, 0, 0), hash2i(1, -1, 7), hash2i(-123456, 987654, 1337)]).toMatchInlineSnapshot(`
      [
        2409258929,
        3266055667,
        1750730799,
      ]
    `);
    expect(noise2(12.34, -56.78, 1337).toFixed(12)).toMatchInlineSnapshot(`"-0.404312519859"`);
    expect([geo.height(0, 0), geo.height(1234.5, -876.25), geo.height(-2000, 1500)].map((h) => h.toFixed(9))).toMatchInlineSnapshot(`
      [
        "96.821427702",
        "83.000232584",
        "-34.437209562",
      ]
    `);
  });

  it('keeps terrain below the sky plane and turns into open ocean far away', () => {
    const grid = sampleGrid((x, z) => geo.height(x, z), -3000, 3000, 200);
    expect(Math.max(...grid.heights)).toBeLessThan(cosmo.skyHeight);
    for (let a = 0; a < 64; a++) {
      const r = 4500 + a * 2500;
      expect(geo.height(r * Math.cos(a), r * Math.sin(a))).toBeLessThan(-50);
    }
  });

  it('has a substantial continent inside the 4500 x 4500 square', () => {
    const grid = sampleGrid((x, z) => geo.height(x, z), -WORLD_HALF_EXTENT, WORLD_HALF_EXTENT, 150);
    const land = grid.heights.filter((h) => h > 0).length / grid.heights.length;
    expect(land).toBeGreaterThan(0.35);
    expect(land).toBeLessThan(0.85);
  });

  it('places every landmark on land (the caldera holds a lake inside a land rim)', () => {
    for (const lm of geo.landmarks) {
      if (lm.id === 'caldera') {
        expect(geo.height(lm.x, lm.z)).toBeLessThan(0);
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          expect(geo.height(lm.x + lm.radius * Math.cos(a), lm.z + lm.radius * Math.sin(a))).toBeGreaterThan(0);
        }
      } else {
        expect(geo.height(lm.x, lm.z)).toBeGreaterThan(0);
      }
    }
  });
});

describe('Space A globe <-> Space B terrain', () => {
  const globe = buildGlobeGeometry(geo, cosmo, 192, 96);
  const pos = globe.getAttribute('position');
  const planeXZ = globe.getAttribute('planeXZ');

  it('every globe vertex maps through Phi onto the plane surface it was sampled from', () => {
    let checked = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = planeXZ.getX(i);
      const z = planeXZ.getY(i);
      if (Math.hypot(x, z) > 2 * WORLD_HALF_EXTENT) continue; // float32 precision near Q
      const b = cosmo.toB([pos.getX(i), pos.getY(i), pos.getZ(i)]);
      const lambda = cosmo.jacobianToB([pos.getX(i), pos.getY(i), pos.getZ(i)]).lambda;
      const tol = 2e-4 * cosmo.R * lambda; // float32 storage of A coordinates
      expect(Math.abs(b[0] - x)).toBeLessThan(tol);
      expect(Math.abs(b[2] - z)).toBeLessThan(tol);
      expect(Math.abs(b[1] - Math.max(geo.height(x, z), 0))).toBeLessThan(tol);
      checked++;
    }
    expect(checked).toBeGreaterThan(pos.count * 0.5);
  });

  it('the globe is a closed surface strictly inside the horizon sphere', () => {
    for (let i = 0; i < pos.count; i++) {
      expect(Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i))).toBeLessThanOrEqual(cosmo.R + 1e-3);
    }
  });

  it('globe land/sea classification matches the plane at the same sphere directions', () => {
    // Independent path: for directions on a lat/long grid, compare the sea test of the globe's
    // surface point (y_B of its Phi-image > 0) with the plane geography.
    let mismatches = 0;
    let total = 0;
    for (let lat = -80; lat <= 89; lat += 2.5) {
      for (let lon = 0; lon < 360; lon += 2.5) {
        const t = (lat * Math.PI) / 180;
        const l = (lon * Math.PI) / 180;
        const pH: [number, number, number] = [cosmo.R * Math.cos(t) * Math.cos(l), cosmo.R * Math.sin(t), cosmo.R * Math.cos(t) * Math.sin(l)];
        const b = cosmo.toB(pH);
        const h = geo.height(b[0], b[2]);
        const surface = cosmo.toA([b[0], Math.max(h, 0), b[2]]);
        const back = cosmo.toB(surface);
        const landOnGlobe = back[1] > 1e-6;
        if (landOnGlobe !== h > 0) mismatches++;
        total++;
      }
    }
    expect(total).toBeGreaterThan(9000);
    expect(mismatches).toBe(0);
  });

  it('the coastline round-trips through the globe exactly', () => {
    const coast = isoSegments(sampleGrid((x, z) => geo.height(x, z), -2600, 2600, 256), 0);
    expect(coast.length).toBeGreaterThan(1000);
    for (let i = 0; i < coast.length; i += 2) {
      const a = cosmo.toA([coast[i], 0, coast[i + 1]]);
      expect(Math.hypot(...a)).toBeLessThan(cosmo.R);
      const b = cosmo.toB(a);
      expect(Math.abs(b[0] - coast[i])).toBeLessThan(1e-8);
      expect(Math.abs(b[1])).toBeLessThan(1e-8);
      expect(Math.abs(b[2] - coast[i + 1])).toBeLessThan(1e-8);
    }
  });

  it('landmarks keep their relative layout on the globe (conformal: angles preserved)', () => {
    const [beacon, spire, caldera, mesa] = geo.landmarks.map((lm) => cosmo.horizonPointFromPlane(lm.x, lm.z));
    const angle = (o: readonly number[], p: readonly number[], q: readonly number[]) => {
      // Angle at o between geodesic directions to p and q, measured in the tangent plane at o.
      const n = o.map((c) => c / cosmo.R);
      const tangent = (p: readonly number[]) => {
        const d = p.map((c, i) => c - o[i]);
        const k = d.reduce((s, c, i) => s + c * n[i], 0);
        return d.map((c, i) => c - k * n[i]);
      };
      const u = tangent(p);
      const v = tangent(q);
      const dot = u.reduce((s, c, i) => s + c * v[i], 0);
      return Math.acos(dot / (Math.hypot(...u) * Math.hypot(...v)));
    };
    const planeAngle = (o: { x: number; z: number }, p: { x: number; z: number }, q: { x: number; z: number }) =>
      Math.acos(((p.x - o.x) * (q.x - o.x) + (p.z - o.z) * (q.z - o.z)) / (Math.hypot(p.x - o.x, p.z - o.z) * Math.hypot(q.x - o.x, q.z - o.z)));
    // At the beacon (the pole) the stereographic map is locally a similarity, and straight lines
    // through the origin map to great circles, so angles between landmark bearings agree exactly.
    const [lb, ls, lc, lmesa] = geo.landmarks;
    expect(angle(beacon, spire, caldera)).toBeCloseTo(planeAngle(lb, ls, lc), 6);
    expect(angle(beacon, caldera, mesa)).toBeCloseTo(planeAngle(lb, lc, lmesa), 6);
  });
});
