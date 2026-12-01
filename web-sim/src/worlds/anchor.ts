// The sphere follows the observer (Milestone 11; BRIEF.md §7.1).
//
// Lore: a plane looks like a sphere only through "mortal mental stress" (Kirkbride, Cosmology), a
// perception. So when a voyager leaves a plane, the perception re-centres on where they were: the
// globe's face (its pole) becomes the region they explored, instead of everything far away being
// squeezed against the antipode.
//
// Mechanism, at the upward crossing (the voyager at the sky plane):
//  - Space B is relabelled by a plane isometry: geography coordinates p and render coordinates b
//    are related by b = Rot(psi) (p - c); the new anchor puts the voyager at the pole (c' = p_v)
//    and turns the frame by d_psi about the vertical.
//  - The plane's clock is shifted (spin phase) so that the sun's elevation at the voyager is kept,
//    and d_psi is chosen so its azimuth is kept too. Of the two clock solutions, the one where the
//    sun keeps rising (or setting) is taken.
// Nothing the voyager can see near them jumps: position, view and local sun are continuous. The
// globe's face and the plane's clock change instead.

import * as THREE from 'three';
import { MAGNUS } from '../cosmos/mundus';
import type { Cosmology } from '../math/cosmology';
import { SUN_AXIS } from '../math/daycycle';
import { type Vec3, cross, dot, normalize, sub } from '../math/vec';
import type { PlaneWorld } from './planeWorld';

/** Rot2(theta) applied to (x, z): rotation by theta about +y. */
export function rot2(theta: number, x: number, z: number): [number, number] {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return [x * c + z * s, -x * s + z * c];
}

/** Render (Space B) xz -> geography xz for a plane's anchor. */
export function renderToGeo(p: PlaneWorld, bx: number, bz: number): [number, number] {
  const [x, z] = rot2(-p.anchor.psi, bx, bz);
  return [p.anchor.cx + x, p.anchor.cz + z];
}

/** Geography xz -> render (Space B) xz. */
export function geoToRender(p: PlaneWorld, px: number, pz: number): [number, number] {
  return rot2(p.anchor.psi, px - p.anchor.cx, pz - p.anchor.cz);
}

/** Unit sun direction in the plane's local Space A frame at a moment. */
export function sunLocal(p: PlaneWorld, totalHours: number): Vec3 {
  return normalize(p.dirToLocal(sub(MAGNUS, p.def.centreM), totalHours));
}

/** Sun direction as seen in Space B at render point b (Jacobian transport of the local sun). */
export function sunInB(cosmo: Cosmology, p: PlaneWorld, b: Vec3, totalHours: number): Vec3 {
  return cosmo.jacobianToB(cosmo.toA(b)).rotate(sunLocal(p, totalHours));
}

export interface Reanchored {
  readonly eyeB: Vec3;
  readonly orientation: THREE.Quaternion;
  /** False when the voyager was already close to the pole and nothing changed. */
  readonly changed: boolean;
}

/** Minimum horizontal distance from the pole (render units) worth re-centring for. */
export const REANCHOR_MIN = 200;

export function reanchor(cosmo: Cosmology, p: PlaneWorld, eyeB: Vec3, orientation: THREE.Quaternion, totalHours: number): Reanchored {
  if (Math.hypot(eyeB[0], eyeB[2]) < REANCHOR_MIN) return { eyeB, orientation, changed: false };

  // The sun now, at the voyager, and whether it is rising.
  const L = sunInB(cosmo, p, eyeB, totalHours);
  const dt = 0.01 / Math.max(p.def.spinRate, 1e-6);
  const rising = sunInB(cosmo, p, eyeB, totalHours + dt)[1] > L[1];

  // New clock: the local sun at the pole equals the B direction there (J = identity at the pole),
  // so solve s_y(a) = L_y for the spin angle a, with s(a) = Rodrigues(m, k, a).
  const m = normalize(sub(MAGNUS, p.def.centreM));
  const k = SUN_AXIS;
  const km = dot(k, m);
  const kxm = cross(k, m);
  const A = m[1] - k[1] * km;
  const B = kxm[1];
  const C = k[1] * km;
  const rho = Math.hypot(A, B);
  const alpha = Math.atan2(B, A);
  const delta = Math.acos(Math.max(-1, Math.min(1, (L[1] - C) / Math.max(rho, 1e-9))));
  const candidates = [alpha + delta, alpha - delta];
  const dsy = (a: number) => -A * Math.sin(a) + B * Math.cos(a); // d s_y / d a (clock runs forward)
  const a = candidates.find((c) => dsy(c) > 0 === rising) ?? candidates[0];
  const newHours = (a / (2 * Math.PI)) * 24 + 12;
  const baseHours = totalHours * p.def.spinRate + p.def.spinPhase;
  p.clockShift = (((newHours - baseHours) % 24) + 24) % 24;

  // Azimuth: turn Space B about the vertical so the sun keeps its bearing.
  const sNew = sunLocal(p, totalHours);
  const dPsi = Math.atan2(sNew[0], sNew[2]) - Math.atan2(L[0], L[2]);

  // Re-anchor: the voyager's geography point becomes the pole.
  const [gx, gz] = renderToGeo(p, eyeB[0], eyeB[2]);
  p.anchor = { cx: gx, cz: gz, psi: p.anchor.psi + dPsi };

  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), dPsi);
  return { eyeB: [0, eyeB[1], 0], orientation: turn.multiply(orientation.clone()), changed: true };
}
