// Space A (Mundus) <-> Space B (planetary plane) mapping. See BRIEF.md §2.1 (revision).
//
// Phi is a sphere inversion centred on the antipode Q of the horizon sphere, followed by a
// mirror in y so the composite is orientation-preserving. Consequences used everywhere:
//   * horizon sphere |p| = R_H  <->  sky plane y_B = H_sky (stereographic on the sphere)
//   * sphere interior           <->  half-space below the sky (Q is the point at infinity)
//   * A at infinity             <->  the zenith point Q_B = (0, H_sky + 2 R_H S, 0)
//   * J = lambda * Rot with Rot in SO(3) everywhere -> camera frames transport exactly.
//
// Space A frame: planet centre at the origin, pole P = (0, R_H, 0) faces Space B's origin.

import { type Vec3, dot, scale } from './vec';

export interface CosmologyParams {
  /** Horizon radius R_H of the Aurbis sphere in Space A units. */
  readonly horizonRadius: number;
  /** Scale S of the map at the pole (B units per A unit). */
  readonly scale: number;
  /** Height of the sky plane (image of the horizon sphere) in Space B. */
  readonly skyHeight: number;
}

export const DEFAULT_COSMOLOGY: CosmologyParams = {
  horizonRadius: 1000,
  scale: 1,
  skyHeight: 160,
};

/** Linear part of a conformal map: J = lambda * rot, with rot a proper rotation. */
export interface ConformalJacobian {
  readonly lambda: number;
  /** Applies rot (unit-length preserving) to a vector. */
  readonly rotate: (a: Vec3) => Vec3;
}

export interface Frame {
  readonly forward: Vec3;
  readonly up: Vec3;
  readonly right: Vec3;
}

/** Reflection of a about the plane orthogonal to unit vector n: (I - 2 n n^T) a. */
function reflect(a: Vec3, n: Vec3): Vec3 {
  const k = 2 * dot(a, n);
  return [a[0] - k * n[0], a[1] - k * n[1], a[2] - k * n[2]];
}

export class Cosmology {
  readonly R: number;
  readonly S: number;
  readonly skyHeight: number;
  /** Inversion power K = 4 R^2 S. */
  readonly K: number;
  /** Antipode of the pole in Space A: the centre of inversion. */
  readonly antipode: Vec3;
  /** Height of Q_B (where all of distant Space A is compressed) above Space B's ground. */
  readonly zenithHeight: number;
  /** Equivalent dolly-zoom constant of the original brief: k_dolly = 1 / (2 R_H). */
  readonly kDolly: number;

  private readonly yOffset: number;

  constructor(params: CosmologyParams = DEFAULT_COSMOLOGY) {
    if (!(params.horizonRadius > 0) || !(params.scale > 0)) {
      throw new Error('horizonRadius and scale must be positive');
    }
    this.R = params.horizonRadius;
    this.S = params.scale;
    this.skyHeight = params.skyHeight;
    this.K = 4 * this.R * this.R * this.S;
    this.antipode = [0, -this.R, 0];
    this.yOffset = this.skyHeight + 2 * this.R * this.S;
    this.zenithHeight = this.yOffset;
    this.kDolly = 1 / (2 * this.R);
  }

  /** Signed distance to the horizon sphere, d = |p_A| - R_H (negative inside = Space B side). */
  horizonDistance(pA: Vec3): number {
    return Math.hypot(pA[0], pA[1], pA[2]) - this.R;
  }

  /** Phi: Space A -> Space B. Returns non-finite values only at the antipode Q. */
  toB(pA: Vec3): Vec3 {
    const vx = pA[0];
    const vy = pA[1] + this.R;
    const vz = pA[2];
    const s = this.K / (vx * vx + vy * vy + vz * vz);
    return [s * vx, this.yOffset - s * vy, s * vz];
  }

  /** Phi^-1: Space B -> Space A. Returns non-finite values only at Q_B (A's infinity). */
  toA(pB: Vec3): Vec3 {
    const wx = pB[0];
    const wy = this.yOffset - pB[1];
    const wz = pB[2];
    const s = this.K / (wx * wx + wy * wy + wz * wz);
    return [s * wx, s * wy - this.R, s * wz];
  }

  /** dPhi at pA: lambda = K/|v|^2, rot = Mirror_y o Reflect_v. */
  jacobianToB(pA: Vec3): ConformalJacobian {
    const v: Vec3 = [pA[0], pA[1] + this.R, pA[2]];
    const n2 = dot(v, v);
    const inv = 1 / Math.sqrt(n2);
    const n: Vec3 = [v[0] * inv, v[1] * inv, v[2] * inv];
    return {
      lambda: this.K / n2,
      rotate: (a) => {
        const r = reflect(a, n);
        return [r[0], -r[1], r[2]];
      },
    };
  }

  /** dPhi^-1 at pB: lambda = K/|w|^2, rot = Reflect_w o Mirror_y. Inverse of jacobianToB. */
  jacobianToA(pB: Vec3): ConformalJacobian {
    const w: Vec3 = [pB[0], this.yOffset - pB[1], pB[2]];
    const n2 = dot(w, w);
    const inv = 1 / Math.sqrt(n2);
    const n: Vec3 = [w[0] * inv, w[1] * inv, w[2] * inv];
    return {
      lambda: this.K / n2,
      rotate: (a) => reflect([a[0], -a[1], a[2]], n),
    };
  }

  /** Transports a camera frame across Phi at pA (pure rotation, stays orthonormal). */
  frameToB(pA: Vec3, f: Frame): Frame {
    const J = this.jacobianToB(pA);
    return { forward: J.rotate(f.forward), up: J.rotate(f.up), right: J.rotate(f.right) };
  }

  frameToA(pB: Vec3, f: Frame): Frame {
    const J = this.jacobianToA(pB);
    return { forward: J.rotate(f.forward), up: J.rotate(f.up), right: J.rotate(f.right) };
  }

  /** Transports a velocity (tangent vector): v_B = J v_A. */
  velocityToB(pA: Vec3, v: Vec3): Vec3 {
    const J = this.jacobianToB(pA);
    return scale(J.rotate(v), J.lambda);
  }

  velocityToA(pB: Vec3, v: Vec3): Vec3 {
    const J = this.jacobianToA(pB);
    return scale(J.rotate(v), J.lambda);
  }

  /**
   * Height above the sky plane of a point at distance d above the pole, along the polar axis:
   * Delta y(d) = S d / (1 + d / (2 R_H)). This is the brief's dolly-zoom curve with
   * k_dolly = 1/(2 R_H), now also valid inside (d > -2 R_H), where it diverges to the plane's depth.
   */
  axialDepth(d: number): number {
    return (this.S * d) / (1 + d * this.kDolly);
  }

  /** Plane distance from Space B's origin of a horizon point at polar angle theta (stereographic). */
  horizonPlaneRadius(theta: number): number {
    return 2 * this.S * this.R * Math.tan(theta / 2);
  }

  /** Point on the horizon sphere that maps to plane coordinates (x, z). */
  horizonPointFromPlane(x: number, z: number): Vec3 {
    return this.toA([x, this.skyHeight, z]);
  }
}
