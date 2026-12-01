import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { distance, dot } from '../math/vec';
import { CANON } from './manager';
import { PlaneWorld } from './planeWorld';
import { PLANE_DEFS } from './registry';
import { geoToRender, reanchor, renderToGeo, sunInB } from './anchor';

const fresh = (name = 'Julianos') => new PlaneWorld(PLANE_DEFS.find((d) => d.name === name)!);

describe('observer-centred sphere (re-anchoring)', () => {
  it('render <-> geography coordinates invert for any anchor', () => {
    const p = fresh();
    p.anchor = { cx: 1234, cz: -567, psi: 0.8 };
    const [x, z] = geoToRender(p, ...renderToGeo(p, 300, -40));
    expect(x).toBeCloseTo(300, 9);
    expect(z).toBeCloseTo(-40, 9);
  });

  for (const [name, t] of [['Julianos', 9.5], ['Julianos', 17.2], ['Akatosh', 40], ['Masser', 101]] as const) {
    it(`keeps the voyager's ground, view and sun continuous (${name}, t=${t})`, () => {
      const p = fresh(name);
      const eye: [number, number, number] = [3400, CANON.skyHeight - 0.01, -2100];
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 1.1, 0));
      const geoBefore = renderToGeo(p, eye[0], eye[2]);
      const sunBefore = sunInB(CANON, p, eye, t);
      const r = reanchor(CANON, p, eye, q, t);
      expect(r.changed).toBe(true);
      // The voyager now stands over the pole, on the same patch of ground.
      expect(Math.hypot(r.eyeB[0], r.eyeB[2])).toBe(0);
      const geoAfter = renderToGeo(p, 0, 0);
      expect(distance([geoAfter[0], 0, geoAfter[1]], [geoBefore[0], 0, geoBefore[1]])).toBeLessThan(1e-9);
      // The sun keeps its elevation and bearing relative to the (turned) view.
      const sunAfter = sunInB(CANON, p, r.eyeB, t);
      const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.anchor.psi);
      const rotatedBefore = new THREE.Vector3(...sunBefore).applyQuaternion(turn);
      expect(dot(sunAfter, [rotatedBefore.x, rotatedBefore.y, rotatedBefore.z])).toBeGreaterThan(0.9999);
      // The view direction relative to the sun is unchanged.
      const fwdBefore = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
      const fwdAfter = new THREE.Vector3(0, 0, -1).applyQuaternion(r.orientation);
      expect(fwdAfter.dot(new THREE.Vector3(...sunAfter))).toBeCloseTo(fwdBefore.dot(new THREE.Vector3(...sunBefore)), 6);
    });
  }

  it('is a rigid relabelling: distances on the plane are preserved', () => {
    const p = fresh();
    const a = renderToGeo(p, 100, 200);
    const b = renderToGeo(p, -700, 50);
    reanchor(CANON, p, [2500, CANON.skyHeight, 900], new THREE.Quaternion(), 12);
    const a2 = geoToRender(p, ...a);
    const b2 = geoToRender(p, ...b);
    expect(Math.hypot(a2[0] - b2[0], a2[1] - b2[1])).toBeCloseTo(Math.hypot(800, 150), 9);
  });

  it('does nothing when the voyager is already near the pole', () => {
    const p = fresh();
    expect(reanchor(CANON, p, [50, CANON.skyHeight, -30], new THREE.Quaternion(), 12).changed).toBe(false);
    expect(p.anchored).toBe(false);
  });
});
