// Shared GLSL ES 3.00 helpers. Mirrors math/cosmology.ts (Phi) and math/unfold.ts (G_u).
// Rendering is camera-relative: "render space" = Space A axes with the eye at the origin.
// Lighting is evaluated B-intrinsically (B normals, transported light and view vectors), so it is
// identical for every unfolding factor u: only geometry morphs.

uniform float uR;        // horizon radius R_H
uniform float uYOff;     // y of Q_B = H_sky + 2 R_H S
uniform float uSkyH;     // H_sky
uniform vec3 uBEye;      // Phi(eye)
uniform vec3 uBeta;      // SCT parameter (1 - u) beta0
uniform mat3 uRotA;      // rotation part of dPhi^-1 at b_e
uniform mat3 uRotB;      // rotation part of dPhi at eye (= uRotA^-1)
uniform float uLambdaA;  // scale of dPhi^-1 at b_e
uniform float uLambdaB;  // scale of dPhi at eye
uniform vec3 uSunA;      // unit sun direction in Space A
uniform vec3 uSphereC;   // horizon-sphere centre relative to the eye (= -eye)
uniform float uEyeY;     // eye height in Space B (>= uSkyH while flying in Space A)
uniform float uAir;      // 1: the active plane has an atmosphere; 0: airless (dead moons)
uniform vec3 uGroundC;   // sea-level sphere (Phi^-1 of y_B = 0), canonical local units
uniform float uGroundR;
uniform vec3 uAnchor;    // perception anchor (M11): geography = (x, z) + Rot(-psi) render; z = psi

const float AUR_PI = 3.14159265358979;
// Rayleigh-only atmosphere in Space B units (sky plane at uSkyH).
const vec3 BETA_R = vec3(5.8e-3, 13.5e-3, 33.1e-3) * 0.3;
const float HS = 48.0;
const vec3 SUN_COLOR = vec3(1.0, 0.95, 0.88) * 1.7;

float powSafe(float x, float y) { return pow(max(x, 1e-4), y); }

vec3 reflectAbout(vec3 a, vec3 n) { return a - 2.0 * dot(a, n) * n; }

// Special conformal transform SCT_beta(x).
vec3 sct(vec3 beta, vec3 x) {
  float xx = dot(x, x);
  float den = 1.0 - 2.0 * dot(beta, x) + dot(beta, beta) * xx;
  return (x - beta * xx) / den;
}

// G_u(b) - eye.
vec3 bToRender(vec3 b) { return uLambdaA * (uRotA * sct(uBeta, b - uBEye)); }

// G_u^-1(eye + p).
vec3 renderToB(vec3 p) { return uBEye + sct(-uBeta, uLambdaB * (uRotB * p)); }

// Inverse rotation of dG_u at local offset x = b - b_e, applied to a render-space vector.
vec3 renderDirToB(vec3 x, vec3 a) {
  vec3 xh = normalize(x);
  vec3 x2h = normalize(x - uBeta * dot(x, x));
  return reflectAbout(reflectAbout(uRotB * a, x2h), xh);
}

// Sun direction transported into Space B at point b: rotation part of dPhi at Phi^-1(b).
vec3 lightB(vec3 b) {
  vec3 w = normalize(vec3(b.x, uYOff - b.y, b.z));
  vec3 r = reflectAbout(uSunA, w);
  return vec3(r.x, -r.y, r.z);
}

float rayleighPhase(float mu) { return 0.0596831 * (1.0 + mu * mu); }

// In-scatter gain: the orbital value at and above the sky plane, rising to a daylight-sky value
// deeper in Space B. Equal on both sides of the crossing, so the switch stays seamless.
float scatterGain(float deep) { return mix(3.0, deep, smoothstep(0.0, 60.0, uSkyH - uEyeY)); }

// Sun transmittance down to height y for a sun at local elevation cosine muS.
vec3 sunTransmittance(float y, float muS) {
  float column = HS * exp(-max(y, 0.0) / HS) / max(muS + 0.03, 0.02);
  return exp(-BETA_R * column) * smoothstep(-0.04, 0.05, muS);
}

// Air column from height y0 up to the sky plane along local direction cosine mu (> 0).
float airColumn(float y0, float mu) {
  return HS * (exp(-max(y0, 0.0) / HS) - exp(-uSkyH / HS)) / max(mu, 0.03);
}

vec3 acesTonemap(vec3 c) {
  return clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
}

// True when the eye ray along unit dir passes through the horizon sphere (the portal aperture).
bool insideAperture(vec3 dir) {
  float bc = dot(uSphereC, dir);
  vec3 cr = cross(uSphereC, dir);
  return bc > 0.0 && dot(cr, cr) < uR * uR;
}

// Cheap hash / value noise (visual only; not part of the geography contract).
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}
float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash13(i), n100 = hash13(i + vec3(1, 0, 0)), n010 = hash13(i + vec3(0, 1, 0)), n110 = hash13(i + vec3(1, 1, 0));
  float n001 = hash13(i + vec3(0, 0, 1)), n101 = hash13(i + vec3(1, 0, 1)), n011 = hash13(i + vec3(0, 1, 1)), n111 = hash13(i + vec3(1, 1, 1));
  return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y), mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
}
float fbm3(vec3 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += a * vnoise3(p);
    p = p * 2.03 + vec3(1.7, -3.1, 2.3);
    a *= 0.5;
  }
  return s;
}

// ---- Planes (Milestone 10) -------------------------------------------------------------

vec2 equirectUV(vec3 d) {
  return vec2(atan(d.z, d.x) / (2.0 * AUR_PI) + 0.5, acos(clamp(d.y, -1.0, 1.0)) / AUR_PI);
}

// Sea-level direction nu (from uGroundC) of a Space B plane point: Phi^-1(x, 0, z).
vec3 planeToNu(vec2 p) {
  vec3 w = vec3(p.x, uYOff, p.y);
  vec3 g = vec3(0.0, -uR, 0.0) + (4.0 * uR * uR) * w / dot(w, w);
  return normalize(g - uGroundC);
}

// A dead moon's skin (Kirkbride, "Cosmology"): a ragged cap (about a quarter) has decayed, and decayed
// patches are holes through which the stars show. Shared by the body shader and the terrain so the
// holes seen from afar are the holes one walks around. The hemisphere axis keeps the landing
// region (the plane's origin, nu ~ +y) intact.
bool moonAlive(vec3 nu, float seed) {
  float skin = dot(nu, vec3(0.6, 0.8, 0.0)) + 0.45 + (fbm3(nu * 4.0 + seed) - 0.5) * 0.7;
  float decay = smoothstep(0.45, 0.62, fbm3(nu * 7.0 + seed * 3.0));
  return smoothstep(-0.05, 0.08, skin) * (1.0 - decay * 0.85) >= 0.5;
}

float moonHeightOf(vec3 c) {
  return (dot(c, vec3(0.2126, 0.7152, 0.0722)) - 0.45) * 40.0;
}
// Relief comes from a blurred level of the sphere map (mip 3 of 2048 = 256 px), like the CPU copy.
const float MOON_RELIEF_LOD = 3.0;

// Render (Space B) xz -> geography xz under the perception anchor (Milestone 11).
vec2 renderToGeo(vec2 b) {
  float c = cos(uAnchor.z), s = sin(uAnchor.z);
  return uAnchor.xy + vec2(b.x * c - b.y * s, b.x * s + b.y * c);
}
// Geography-frame vector -> render frame (rotation by psi about +y).
vec3 geoDirToRender(vec3 n) {
  float c = cos(uAnchor.z), s = sin(uAnchor.z);
  return vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c);
}

// Sea-level direction on a plane's body -> the geography direction under its anchor: the body view
// of a re-anchored dead moon must show the same void holes as its Phi globe.
vec3 groundNuToGeoNu(vec3 nu, vec3 anchor) {
  vec3 v = uGroundC + uGroundR * nu - vec3(0.0, -uR, 0.0);
  vec3 w = (4.0 * uR * uR) * v / max(dot(v, v), 1e-6);
  float c = cos(anchor.z), s = sin(anchor.z);
  vec2 p = anchor.xy + vec2(w.x * c - w.z * s, w.x * s + w.z * c);
  return planeToNu(p);
}
