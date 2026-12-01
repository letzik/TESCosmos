// Horizon crossing A <-> B. Phi is a global conformal diffeomorphism, so the switch is a change of
// coordinates, not a teleport: the position maps through Phi / Phi^-1 and the camera frame through
// the rotation part of the Jacobian. Repeated crossings accumulate no drift (see crossing.test.ts).

import * as THREE from 'three';
import type { Cosmology, Frame } from '../math/cosmology';
import type { Vec3 } from '../math/vec';

export type SpaceId = 'A' | 'B';

export interface Pose {
  readonly space: SpaceId;
  readonly eye: Vec3;
  readonly orientation: THREE.Quaternion;
}

/** Camera convention: forward = -Z, up = +Y, right = +X in the camera's local frame. */
export function frameOf(q: THREE.Quaternion): Frame {
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  const u = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
  const r = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
  return { forward: [f.x, f.y, f.z], up: [u.x, u.y, u.z], right: [r.x, r.y, r.z] };
}

export function orientationOf(f: Frame): THREE.Quaternion {
  const m = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(...f.right),
    new THREE.Vector3(...f.up),
    new THREE.Vector3(-f.forward[0], -f.forward[1], -f.forward[2]),
  );
  return new THREE.Quaternion().setFromRotationMatrix(m).normalize();
}

/** Space a pose belongs in: A outside the horizon sphere, B below the sky plane. */
export function spaceFor(cosmo: Cosmology, pose: Pose): SpaceId {
  if (pose.space === 'A') return cosmo.horizonDistance(pose.eye) < 0 ? 'B' : 'A';
  return pose.eye[1] > cosmo.skyHeight ? 'A' : 'B';
}

export function cross(cosmo: Cosmology, pose: Pose): Pose {
  if (pose.space === 'A') {
    return {
      space: 'B',
      eye: cosmo.toB(pose.eye),
      orientation: orientationOf(cosmo.frameToB(pose.eye, frameOf(pose.orientation))),
    };
  }
  return {
    space: 'A',
    eye: cosmo.toA(pose.eye),
    orientation: orientationOf(cosmo.frameToA(pose.eye, frameOf(pose.orientation))),
  };
}

/** Applies a crossing if the pose has moved through the horizon. */
export function settle(cosmo: Cosmology, pose: Pose): Pose {
  return spaceFor(cosmo, pose) === pose.space ? pose : cross(cosmo, pose);
}
