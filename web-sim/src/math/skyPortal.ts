// Reverse sky aperture (BRIEF.md §2.2 rule 4): how Space A's cosmos is seen from inside Space B.
//
// Mirror of the G_u unfolding: a Möbius family placing Space A into the Space B view,
//
//   H_u(a) = eye_B + dPhi(a_e) · SCT_{(1-u) γ0}(a - a_e),   a_e = Phi^-1(eye_B),
//   γ0 = (Q_A - a_e) / |Q_A - a_e|²   (Q_A = antipode = the point Phi sends to infinity)
//
//   u = 0 -> H_0 = Phi exactly: all of distant Mundus is compressed into a small ball around
//            Q_B, which the observer sees as a geometrically exact circular zenith portal.
//   u = 1 -> affine: the plain Space A pinhole view from a_e, i.e. exactly what an observer just
//            above the horizon in Space A sees, so the B -> A crossing is seamless.
//
// The portal's rim is the H_u-image of the A-sphere Σ_D = {|a - Q_A| = D}. Möbius maps send
// spheres to generalized spheres, so the rim is k|p|² + m·p + c = 0 in render space (camera at
// the origin) and the shader intersects it with each ray analytically. Beyond the rim, rays are
// traced straight through Space A (stars, sun, Nirn, Masser, Secunda) with true parallax.

import type { Cosmology } from './cosmology';
import { sct } from './unfold';
import { type Vec3, dot, scale, sub } from './vec';
import type { Mat3 } from './unfold';

export interface PortalParams {
  /** Radius D of the A-sphere (around Q_A) whose exterior is shown through the portal. */
  readonly portalDistance: number;
  /** e-folding depth below the sky plane of u_B(depth) = exp(-depth / D). */
  readonly unfoldDepth: number;
}

export const DEFAULT_PORTAL: PortalParams = { portalDistance: 9000, unfoldDepth: 25 };

/** Generalized sphere k|x|² + m·x + c = 0. */
export interface GSphere {
  readonly k: number;
  readonly m: Vec3;
  readonly c: number;
}

export interface PortalState {
  readonly eyeB: Vec3;
  /** Depth below the sky plane (> 0 inside Space B). */
  readonly depth: number;
  readonly u: number;
  /** Phi^-1(eye_B). */
  readonly aEye: Vec3;
  /** dPhi^-1(eye_B) = lambdaA · rotA. */
  readonly lambdaA: number;
  readonly rotA: Mat3;
  readonly gamma: Vec3;
  /** Portal rim in render space, normalised; farSign · f(p) > 0 beyond the rim. */
  readonly rim: GSphere;
  readonly farSign: 1 | -1;
}

const mul = (m: Mat3, a: Vec3): Vec3 => [
  m[0] * a[0] + m[1] * a[1] + m[2] * a[2],
  m[3] * a[0] + m[4] * a[1] + m[5] * a[2],
  m[6] * a[0] + m[7] * a[1] + m[8] * a[2],
];
const mulT = (m: Mat3, a: Vec3): Vec3 => [
  m[0] * a[0] + m[3] * a[1] + m[6] * a[2],
  m[1] * a[0] + m[4] * a[1] + m[7] * a[2],
  m[2] * a[0] + m[5] * a[1] + m[8] * a[2],
];

/** Image of a generalized sphere under inversion x -> x/|x|²: swap k and c. */
const invert = (s: GSphere): GSphere => ({ k: s.c, m: s.m, c: s.k });

/** Image under translation x -> x - g. */
function translate(s: GSphere, g: Vec3): GSphere {
  return {
    k: s.k,
    m: [s.m[0] + 2 * s.k * g[0], s.m[1] + 2 * s.k * g[1], s.m[2] + 2 * s.k * g[2]],
    c: s.k * dot(g, g) + dot(s.m, g) + s.c,
  };
}

function rotationMatrix(rotate: (a: Vec3) => Vec3): Mat3 {
  const c0 = rotate([1, 0, 0]);
  const c1 = rotate([0, 1, 0]);
  const c2 = rotate([0, 0, 1]);
  return [c0[0], c1[0], c2[0], c0[1], c1[1], c2[1], c0[2], c1[2], c2[2]];
}

export class SkyPortal {
  readonly params: PortalParams;
  private readonly cosmo: Cosmology;

  constructor(cosmo: Cosmology, params: PortalParams = DEFAULT_PORTAL) {
    this.cosmo = cosmo;
    this.params = params;
  }

  u(depth: number): number {
    return depth <= 0 ? 1 : Math.exp(-depth / this.params.unfoldDepth);
  }

  state(eyeB: Vec3, uOverride?: number): PortalState {
    const c = this.cosmo;
    const depth = c.skyHeight - eyeB[1];
    const u = uOverride ?? this.u(depth);
    const aEye = c.toA(eyeB);
    const J = c.jacobianToA(eyeB);
    const rotA = rotationMatrix(J.rotate);
    const toQ = sub(c.antipode, aEye);
    const gamma = scale(toQ, (1 - u) / dot(toQ, toQ));

    // Σ_D in x = a - a_e coordinates: |x + c0|² = D², c0 = a_e - Q_A.
    const c0 = sub(aEye, c.antipode);
    const D = this.params.portalDistance;
    let s: GSphere = { k: 1, m: scale(c0, 2), c: dot(c0, c0) - D * D };
    // Points x with SCT_-γ(x) ∈ Σ form SCT_γ(Σ) = inv(inv(Σ) - γ).
    s = invert(translate(invert(s), gamma));
    // x = lambdaA · rotA · p.
    const L = J.lambda;
    s = { k: s.k * L * L, m: scale(mulT(rotA, s.m), L), c: s.c };
    const n = Math.max(Math.abs(s.k), Math.abs(s.m[0]), Math.abs(s.m[1]), Math.abs(s.m[2]), Math.abs(s.c));
    const rim: GSphere = { k: s.k / n, m: scale(s.m, 1 / n), c: s.c / n };
    return { eyeB, depth, u, aEye, lambdaA: L, rotA, gamma, rim, farSign: rim.c > 0 ? -1 : 1 };
  }

  /** H_u^-1(eye_B + p): the Space A point behind render-space offset p. */
  toA(s: PortalState, p: Vec3): Vec3 {
    const x = sct(scale(s.gamma, -1), scale(mul(s.rotA, p), s.lambdaA));
    return [s.aEye[0] + x[0], s.aEye[1] + x[1], s.aEye[2] + x[2]];
  }

  /** H_u(a) - eye_B. */
  toRender(s: PortalState, a: Vec3): Vec3 {
    return scale(mulT(s.rotA, sct(s.gamma, sub(a, s.aEye))), 1 / s.lambdaA);
  }

  rimValue(s: PortalState, p: Vec3): number {
    return s.rim.k * dot(p, p) + dot(s.rim.m, p) + s.rim.c;
  }
}
