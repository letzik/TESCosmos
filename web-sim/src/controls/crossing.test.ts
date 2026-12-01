// Milestone 3 acceptance (math part): A -> B -> A crossings with zero coordinate/orientation drift,
// and a flown path that returns exactly when reversed.

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Cosmology } from '../math/cosmology';
import { type Vec3, add, distance, normalize, scale } from '../math/vec';
import { type Pose, cross, frameOf, settle } from './crossing';

const cosmo = new Cosmology();
const R = cosmo.R;

const angle = (a: THREE.Quaternion, b: THREE.Quaternion) => a.angleTo(b);

describe('horizon crossing', () => {
  it('maps a pose just outside the horizon to just below the sky plane, looking the same way', () => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.4, 0.3, 0));
    const pose: Pose = { space: 'A', eye: [0, R + 1e-3, 0], orientation: q };
    const b = cross(cosmo, pose);
    expect(b.space).toBe('B');
    expect(b.eye[1]).toBeCloseTo(cosmo.skyHeight + 1e-3 * cosmo.S, 6);
    // At the pole J is the identity, so the view direction is unchanged.
    expect(angle(b.orientation, q)).toBeLessThan(1e-9);
  });

  it('accumulates no drift over 1,000 A -> B -> A round trips anywhere on the horizon', () => {
    const q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.7, -1.1, 0.25));
    const eye0 = scale(normalize([0.6, 0.5, -0.62]), R - 1e-3);
    let pose: Pose = { space: 'A', eye: eye0, orientation: q0.clone() };
    for (let i = 0; i < 1000; i++) pose = cross(cosmo, cross(cosmo, pose));
    expect(distance(pose.eye, eye0)).toBeLessThan(1e-9);
    expect(angle(pose.orientation, q0)).toBeLessThan(1e-9);
  });

  it('a flown A -> B path returns to its start when flown back (zero coordinate drift)', () => {
    // Fly straight down through the horizon into Space B, then retrace the same B-space steps.
    let pose: Pose = { space: 'A', eye: [120, R + 40, -80], orientation: new THREE.Quaternion() };
    const start = pose;
    const stepsA: Vec3[] = [];
    const stepsB: Vec3[] = [];
    for (let i = 0; i < 400; i++) {
      const v: Vec3 = [0.05, -0.5, 0.03];
      pose = { ...pose, eye: add(pose.eye, v) };
      (pose.space === 'A' ? stepsA : stepsB).push(v);
      pose = settle(cosmo, pose);
    }
    expect(pose.space).toBe('B');
    // Every step taken in Space A was mapped into B at the crossing; retrace in reverse.
    // B part: undo the B steps in B coordinates.
    // (Steps after the crossing were applied in B coordinates.)
    const bSteps = 400 - stepsA.length;
    for (let i = 0; i < bSteps; i++) pose = { ...pose, eye: add(pose.eye, [-0.05, 0.5, -0.03]) };
    pose = settle(cosmo, pose);
    // Now just above/below the sky plane: cross back and undo the A steps in A coordinates.
    if (pose.space === 'B') pose = cross(cosmo, pose);
    for (let i = 0; i < stepsA.length; i++) pose = { ...pose, eye: add(pose.eye, [-0.05, 0.5, -0.03]) };
    expect(pose.space).toBe('A');
    expect(distance(pose.eye, start.eye)).toBeLessThan(1e-9);
    expect(angle(pose.orientation, start.orientation)).toBeLessThan(1e-9);
  });

  it('the camera forward vector maps by the Jacobian rotation', () => {
    const eye: Vec3 = scale(normalize([0.3, 0.8, 0.2]), R + 1e-4);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.9, 0.2, 0.1));
    const b = cross(cosmo, { space: 'A', eye, orientation: q });
    const expected = cosmo.jacobianToB(eye).rotate(frameOf(q).forward);
    expect(distance(frameOf(b.orientation).forward, expected)).toBeLessThan(1e-12);
  });
});
