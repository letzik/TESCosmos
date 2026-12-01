// Space A cosmos, shared by the Space A background (cosmicLens.glsl) and the Space B zenith
// portal (skyPortal.glsl). sky(ro, d) traces a straight Space A ray from absolute A position ro.

uniform mat3 uCamRot;
uniform float uTanHalfFov;
uniform float uAspect;
uniform float uPixelAngle;
uniform vec3 uNirnPos;     // absolute Space A centres
uniform float uNirnR;
uniform vec3 uMasserPos;
uniform float uMasserR;
uniform vec3 uSecundaPos;
uniform float uSecundaR;

const vec3 GALAXY_N = vec3(0.29, 0.87, -0.40);

vec3 cameraRay(vec2 ndc) {
  vec3 v = normalize(vec3(ndc.x * uTanHalfFov * uAspect, ndc.y * uTanHalfFov, -1.0));
  return normalize(uCamRot * v);
}

vec3 starLayer(vec3 d, float scale, float keep, float seed) {
  vec3 p = d * scale;
  vec3 cell = floor(p);
  float h = hash13(cell + seed);
  if (h > keep) return vec3(0.0);
  vec3 j = 0.2 + 0.6 * hash33(cell + seed * 1.71);
  float dist = length(fract(p) - j);
  float rad = max(uPixelAngle * scale * 0.9, 0.02);
  float mag = powSafe(h / keep, 6.0) * 6.0 + 0.25;
  vec3 tint = mix(vec3(1.0, 0.75, 0.55), vec3(0.65, 0.8, 1.0), hash13(cell * 1.3 + seed));
  return tint * mag * smoothstep(rad, 0.0, dist);
}

// Ray-sphere against a body whose centre is c relative to the ray origin.
vec4 body(vec3 rd, vec3 c, float r, int kind) {
  float b = dot(c, rd);
  vec3 cr = cross(c, rd);
  float perp2 = dot(cr, cr);
  if (b <= 0.0 || perp2 > r * r) return vec4(0.0, 0.0, 0.0, -1.0);
  float t = b - sqrt(r * r - perp2);
  vec3 n = normalize(rd * t - c);
  float nl = max(dot(n, uSunA), 0.0);
  vec3 surf;
  vec3 q = n * 3.0;
  if (kind == 0) {
    float land = smoothstep(0.5, 0.56, fbm3(q + 2.0));
    vec3 ground = mix(vec3(0.12, 0.28, 0.1), vec3(0.4, 0.34, 0.22), fbm3(q * 2.0));
    surf = mix(vec3(0.02, 0.08, 0.22), ground, land);
    float cloud = smoothstep(0.52, 0.8, fbm3(n * 5.0 + 9.0));
    surf = mix(surf, vec3(0.9), cloud * 0.8);
  } else if (kind == 1) {
    surf = mix(vec3(0.45, 0.16, 0.08), vec3(0.75, 0.4, 0.22), fbm3(q * 1.5 + 4.0));
  } else {
    surf = mix(vec3(0.45, 0.46, 0.5), vec3(0.8, 0.8, 0.82), fbm3(q * 1.7 - 3.0));
  }
  vec3 col = surf * (nl * SUN_COLOR + 0.002);
  if (kind == 0) col += vec3(0.25, 0.45, 1.0) * powSafe(1.0 - max(dot(n, -rd), 0.0), 3.0) * nl * 0.8;
  return vec4(col, t);
}

vec3 sky(vec3 ro, vec3 d) {
  vec3 col = vec3(0.0);
  float band = exp(-powSafe(abs(dot(d, GALAXY_N)), 2.0) * 7.0);
  float neb = fbm3(d * 2.2 + 4.0);
  vec3 nebTint = mix(vec3(0.32, 0.08, 0.45), vec3(0.04, 0.3, 0.42), fbm3(d * 3.5 - 1.0));
  col += nebTint * powSafe(neb, 3.0) * (0.04 + 0.35 * band);
  col += starLayer(d, 60.0, 0.05, 1.0) + starLayer(d, 140.0, 0.025 + 0.05 * band, 7.0) * 0.8 + starLayer(d, 300.0, 0.012 + 0.06 * band, 13.0) * 0.5;

  float cs = dot(d, uSunA);
  col += SUN_COLOR * (smoothstep(0.99996, 0.99998, cs) * 40.0 + powSafe(max(cs, 0.0), 1800.0) * 2.0 + powSafe(max(cs, 0.0), 60.0) * 0.03);

  vec4 hit = vec4(0.0, 0.0, 0.0, 1e30);
  vec4 h0 = body(d, uNirnPos - ro, uNirnR, 0);
  if (h0.w > 0.0 && h0.w < hit.w) hit = h0;
  vec4 h1 = body(d, uMasserPos - ro, uMasserR, 1);
  if (h1.w > 0.0 && h1.w < hit.w) hit = h1;
  vec4 h2 = body(d, uSecundaPos - ro, uSecundaR, 2);
  if (h2.w > 0.0 && h2.w < hit.w) hit = h2;
  if (hit.w < 1e29) col = hit.rgb;
  return col;
}
