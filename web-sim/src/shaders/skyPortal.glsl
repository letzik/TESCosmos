// Full-screen Space B sky seen from below the sky plane: Rayleigh atmosphere along the straight
// B ray, then Space A's cosmos through the reverse aperture H_u (math/skyPortal.ts). The rim is an
// analytic generalized sphere k|p|² + m·p + c = 0; deep in Space B (u -> 0) it is a small ball
// around Q_B, i.e. a true circular zenith portal, framed by a warped atmospheric annulus.

//#VERTEX
out vec2 vNdc;
void main() {
  vNdc = position.xy;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}

//#FRAGMENT
uniform vec3 uPortalAEye;   // Phi^-1(eye_B)
uniform float uPortalLambda;
uniform mat3 uPortalRot;    // rotation part of dPhi^-1 at eye_B
uniform vec3 uPortalGamma;
uniform float uRimK;
uniform vec3 uRimM;
uniform float uRimC;
uniform float uRimFar;      // sign of the rim function beyond the rim
uniform float uPortalU;

in vec2 vNdc;
out highp vec4 fragColor;

// H_u^-1 at render offset e, and the transported direction there.
vec3 portalPointA(vec3 e, out vec3 x) {
  x = uPortalLambda * (uPortalRot * e);
  return uPortalAEye + sct(-uPortalGamma, x);
}
vec3 portalDirA(vec3 x, vec3 d) {
  vec3 xh = normalize(x);
  vec3 x2h = normalize(x + uPortalGamma * dot(x, x));
  return normalize(reflectAbout(reflectAbout(uPortalRot * d, xh), x2h));
}

// Smallest positive t where the ray enters the far side of the rim; -1 if none.
float rimEntry(vec3 d) {
  float b = dot(uRimM, d);
  if (abs(uRimK) < 1e-12) {
    float t = -uRimC / b;
    return t > 0.0 ? t : -1.0;
  }
  float disc = b * b - 4.0 * uRimK * uRimC;
  if (disc < 0.0) return -1.0;
  float sq = sqrt(disc);
  // Stable roots.
  float q = -0.5 * (b + sign(b) * sq);
  float t1 = q / uRimK;
  float t2 = uRimC / q;
  float tMin = min(t1, t2);
  float tMax = max(t1, t2);
  if (tMin > 0.0) return tMin;
  if (tMax > 0.0) return tMax;
  return -1.0;
}

void main() {
  vec3 d = cameraRay(vNdc);

  // Atmosphere from the eye to the sky plane (or a long horizontal path).
  // Long near-horizontal paths run into the plane's night side (the far side of the globe);
  // cap them so the horizon sky stays a daylit haze.
  float tTop = d.y > 1e-4 ? (uSkyH - uEyeY) / d.y : 2500.0;
  tTop = min(max(tTop, 0.0), 2500.0);
  const int N = 24;
  vec3 tau = vec3(0.0);
  vec3 ins = vec3(0.0);
  float dt = tTop / float(N);
  for (int i = 0; i < N; i++) {
    vec3 b = uBEye + d * ((float(i) + 0.5) * dt);
    float dens = exp(-max(b.y, 0.0) / HS);
    vec3 L = lightB(b);
    vec3 dTau = BETA_R * dens * dt;
    ins += exp(-tau - 0.5 * dTau) * dTau * sunTransmittance(b.y, L.y) * rayleighPhase(dot(d, L)) * SUN_COLOR * scatterGain(24.0);
    tau += dTau;
  }

  vec3 cosmos = vec3(0.0);
  if (d.y > -0.05) {
    float t = rimEntry(d);
    if (t > 0.0) {
      vec3 x;
      vec3 a = portalPointA(d * t, x);
      cosmos = sky(a, portalDirA(x, d));
    } else if (uRimFar * uRimK < 0.0) {
      // Far region is the interior of a ball: warped annulus + rim glow around the portal.
      vec3 mc = -uRimM / (2.0 * uRimK);
      float r = sqrt(max(dot(mc, mc) - uRimC / uRimK, 0.0));
      float tc = dot(mc, d);
      if (tc > 0.0) {
        float delta = length(mc - d * tc);
        float s = (delta - r) / max(r, 1e-6);
        vec3 x;
        vec3 edge = mc + normalize(d * tc - mc) * r * 1.0005;
        vec3 a = portalPointA(edge, x);
        float fade = (1.0 - smoothstep(0.0, 0.9, s)) * (1.0 - smoothstep(0.15, 0.6, uPortalU));
        cosmos = sky(a, portalDirA(x, d)) * fade * 0.55;
        cosmos += vec3(0.55, 0.72, 1.0) * exp(-s * s * 90.0) * 0.35 * (1.0 - uPortalU);
      }
    }
  }

  vec3 col = cosmos * exp(-tau) + ins;
  fragColor = linearToOutputTexel(vec4(acesTonemap(col), 1.0));
}
