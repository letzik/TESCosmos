// Space A cosmos, shared by the Space A background (cosmicLens.glsl) and the Space B sky dome
// (skyDome.glsl). sky(ro, d, starGain) traces a straight Space A ray from absolute A position ro.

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
uniform float uMoonSpin;   // radians; the moons' decaying 'skin' turns with it (lunar phases)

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

// Ray-sphere against a body whose centre is c relative to the ray origin. Returns (colour, t);
// t < 0 means no hit. Nirn is a sunlit planet. Masser and Secunda follow Kirkbride's
// "Cosmology": dead moons whose decayed patches are holes you see stars through, not shadows;
// their crescents come from that decay turning with the moon's spin, not from sunlight.
vec4 body(vec3 rd, vec3 c, float r, int kind) {
  float b = dot(c, rd);
  vec3 cr = cross(c, rd);
  float perp2 = dot(cr, cr);
  if (b <= 0.0 || perp2 > r * r) return vec4(0.0, 0.0, 0.0, -1.0);
  float t = b - sqrt(r * r - perp2);
  vec3 n = normalize(rd * t - c);
  if (kind == 0) {
    float nl = max(dot(n, uSunA), 0.0);
    vec3 q = n * 3.0;
    float land = smoothstep(0.5, 0.56, fbm3(q + 2.0));
    vec3 ground = mix(vec3(0.12, 0.28, 0.1), vec3(0.4, 0.34, 0.22), fbm3(q * 2.0));
    vec3 surf = mix(vec3(0.02, 0.08, 0.22), ground, land);
    float cloud = smoothstep(0.52, 0.8, fbm3(n * 5.0 + 9.0));
    surf = mix(surf, vec3(0.9), cloud * 0.8);
    vec3 col = surf * (nl * SUN_COLOR + 0.002);
    col += vec3(0.25, 0.45, 1.0) * powSafe(1.0 - max(dot(n, -rd), 0.0), 3.0) * nl * 0.8;
    return vec4(col, t);
  }
  // Moon: spin the decay pattern about the moon's local axis.
  float a = uMoonSpin * (kind == 1 ? 1.0 : 1.37) + (kind == 1 ? 0.0 : 2.1);
  float ca = cos(a), sa = sin(a);
  vec3 m = vec3(ca * n.x + sa * n.z, n.y, -sa * n.x + ca * n.z);
  // A turning "lit" hemisphere of intact skin gives the crescents; noise rags its edge.
  float skin = dot(m, vec3(1.0, 0.0, 0.0)) + (fbm3(m * 4.0 + float(kind) * 5.0) - 0.5) * 0.7;
  float decay = smoothstep(0.45, 0.62, fbm3(m * 7.0 + float(kind) * 11.0));
  float alive = smoothstep(-0.05, 0.08, skin) * (1.0 - decay * 0.85);
  if (alive < 0.5) return vec4(0.0, 0.0, 0.0, -1.0); // a hole: the stars show through
  vec3 tint = kind == 1 ? vec3(1.0, 0.72, 0.6) : vec3(0.92, 0.94, 1.0);
  vec3 col = tint * (0.55 + 0.45 * fbm3(m * 3.0 - 1.0)) * 1.1;
  return vec4(col, t);
}

// starGain dims stars and nebula (daylight); the sun and the bodies are unaffected.
vec3 sky(vec3 ro, vec3 d, float starGain) {
  vec3 col = vec3(0.0);
  float band = exp(-powSafe(abs(dot(d, GALAXY_N)), 2.0) * 7.0);
  float neb = fbm3(d * 2.2 + 4.0);
  vec3 nebTint = mix(vec3(0.32, 0.08, 0.45), vec3(0.04, 0.3, 0.42), fbm3(d * 3.5 - 1.0));
  col += nebTint * powSafe(neb, 3.0) * (0.04 + 0.35 * band) * starGain;
  col += starGain * (starLayer(d, 60.0, 0.05, 1.0) + starLayer(d, 140.0, 0.025 + 0.05 * band, 7.0) * 0.8 + starLayer(d, 300.0, 0.012 + 0.06 * band, 13.0) * 0.5);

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
