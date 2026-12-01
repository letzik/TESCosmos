// Curvature unfolding (BRIEF.md §2.2 rule 3, revised): a one-parameter family of Möbius maps
//
//   G_u(b) = eye + J_e^-1 · SCT_{(1-u) β0}(b - b_e),      b_e = Phi(eye),  J_e = dPhi(eye)
//
// where SCT_β(x) = (x - β|x|²) / (1 - 2β·x + |β|²|x|²) is the special conformal transform
// (fixes 0, derivative I) and β0 = (Q_B - b_e) / |Q_B - b_e|² is the unique choice that makes
// G_0 = Phi^-1 exactly (both are Möbius maps with the same 1-jet at b_e and the same pole Q_B).
//
//   u = 0  -> G_0 = Phi^-1: the exact globe.
//   u = 1  -> G_1 = affine similarity: exactly the Space B pinhole view from Phi(eye).
//   every u: conformal, same value and derivative at the eye (near-field never moves), and a
//            plane through b_e maps to a sphere of radius R_0 / (1 - u): the brief's
//            R_eff(u) = R_H / max(1 - u, ε) law, with no ε needed.
//
// Rendering is camera-relative: toRender() returns G_u(b) - eye.

import type { Cosmology } from './cosmology';
import { type Vec3, dot, length, normalize, scale, sub } from './vec';

/** SCT_β(x). */
export function sct(beta: Vec3, x: Vec3): Vec3 {
  const xx = dot(x, x);
  const den = 1 - 2 * dot(beta, x) + dot(beta, beta) * xx;
  return [(x[0] - beta[0] * xx) / den, (x[1] - beta[1] * xx) / den, (x[2] - beta[2] * xx) / den];
}

export interface UnfoldParams {
  /** e-folding distance of u(d) = exp(-d / D): how early the unfolding starts. */
  readonly unfoldDistance: number;
}

export const DEFAULT_UNFOLD: UnfoldParams = { unfoldDistance: 450 };

/** Row-major 3x3 matrix. */
export type Mat3 = readonly [number, number, number, number, number, number, number, number, number];

export interface UnfoldState {
  readonly eye: Vec3;
  readonly d: number;
  readonly u: number;
  /** Phi(eye). */
  readonly bEye: Vec3;
  /** Current SCT parameter (1 - u) β0. */
  readonly beta: Vec3;
  /** dPhi(eye) = lambdaB * rotB;  dPhi^-1(b_e) = lambdaA * rotA, lambdaA = 1 / lambdaB. */
  readonly lambdaB: number;
  readonly lambdaA: number;
  readonly rotB: Mat3;
  readonly rotA: Mat3;
  /** Plane footprint (x, z) of the sub-eye point Phi(R ê): centre of the terrain grid. */
  readonly footprint: readonly [number, number];
  /** Effective curvature radius R_H / (1 - u). */
  readonly rEff: number;
}

const mul = (m: Mat3, a: Vec3): Vec3 => [
  m[0] * a[0] + m[1] * a[1] + m[2] * a[2],
  m[3] * a[0] + m[4] * a[1] + m[5] * a[2],
  m[6] * a[0] + m[7] * a[1] + m[8] * a[2],
];

function matrixOf(rotate: (a: Vec3) => Vec3): Mat3 {
  const c0 = rotate([1, 0, 0]);
  const c1 = rotate([0, 1, 0]);
  const c2 = rotate([0, 0, 1]);
  return [c0[0], c1[0], c2[0], c0[1], c1[1], c2[1], c0[2], c1[2], c2[2]];
}

export class Unfolding {
  readonly params: UnfoldParams;
  private readonly cosmo: Cosmology;

  constructor(cosmo: Cosmology, params: UnfoldParams = DEFAULT_UNFOLD) {
    this.cosmo = cosmo;
    this.params = params;
  }

  /** u(d): 1 at the horizon, smoothly -> 0 far away. */
  u(d: number): number {
    return d <= 0 ? 1 : Math.exp(-d / this.params.unfoldDistance);
  }

  state(eye: Vec3, uOverride?: number): UnfoldState {
    const c = this.cosmo;
    const d = c.horizonDistance(eye);
    const u = uOverride ?? this.u(d);
    const bEye = c.toB(eye);
    const toPole = sub([0, c.zenithHeight, 0], bEye);
    const beta0 = scale(toPole, 1 / dot(toPole, toPole));
    const JB = c.jacobianToB(eye);
    const JA = c.jacobianToA(bEye);
    const sub_ = c.toB(scale(normalize(eye), c.R));
    return {
      eye,
      d,
      u,
      bEye,
      beta: scale(beta0, 1 - u),
      lambdaB: JB.lambda,
      lambdaA: JA.lambda,
      rotB: matrixOf(JB.rotate),
      rotA: matrixOf(JA.rotate),
      footprint: [sub_[0], sub_[2]],
      rEff: u >= 1 ? Infinity : c.R / (1 - u),
    };
  }

  /** G_u(b) - eye. */
  toRender(s: UnfoldState, b: Vec3): Vec3 {
    return scale(mul(s.rotA, sct(s.beta, sub(b, s.bEye))), s.lambdaA);
  }

  /** G_u^-1(eye + p). SCT_β^-1 = SCT_-β. */
  fromRender(s: UnfoldState, p: Vec3): Vec3 {
    const x = sct(scale(s.beta, -1), scale(mul(s.rotB, p), s.lambdaB));
    return [x[0] + s.bEye[0], x[1] + s.bEye[1], x[2] + s.bEye[2]];
  }

  /**
   * Lensing strength g = g0 (1 - u)^2 / (1 + (d / D_lens)^2): it fades out towards the horizon (so
   * the crossing is clean) and with distance (barely noticeable from orbit, gone further out).
   */
  static lensStrength(u: number, g0: number, d = 0, lensDistance = 2500): number {
    const far = d / lensDistance;
    return (g0 * (1 - u) * (1 - u)) / (1 + far * far);
  }
}

export { length as vecLength };
