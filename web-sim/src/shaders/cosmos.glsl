// Space A cosmos, shared by the Space A background (cosmicLens.glsl) and the Space B sky dome
// (skyDome.glsl). sky(ro, d, starGain) traces a straight ray from ro (Julianos-local Space A).
//
// Lore (Kirkbride, "Cosmology"): the stars are holes on the inside surface of space, all
// equidistant from Nirn, so they are sampled where the ray meets the firmament sphere around
// Nirn, not by bare direction. The firmament turns with Julianos's day (uSkyRot), together with
// Magnus. Planets are the gods' planes, seen as spheres; Masser and Secunda are dead moons whose
// decayed patches are holes. The Serpent is made of unstars.

uniform mat3 uCamRot;
uniform float uTanHalfFov;
uniform float uAspect;
uniform float uPixelAngle;
uniform mat3 uSkyRot;        // Julianos-local -> Mundus frame
uniform float uFirmamentR;
uniform sampler2D uStarTex;  // constellation stars, equirectangular, by firmament direction
uniform float uStarTexGain;

#define BODY_COUNT 12
uniform vec4 uBodyPR[BODY_COUNT];   // xyz: centre in the active plane's local frame, w: radius
uniform vec4 uBodyC1[BODY_COUNT];   // rgb: base colour, a: style (0 Nirn, 1 dead moon, 2 planet, 3 living plane)
uniform mat3 uBodyRot[BODY_COUNT];  // active-local -> body-local rotation (planes)
uniform vec4 uBodyX[BODY_COUNT];    // planes: x = albedo layer, y = atmosphere, z = decay seed
uniform vec3 uBodyAnchor[BODY_COUNT]; // planes: perception anchor (cx, cz, psi)
uniform highp sampler2DArray uAlbedo;
uniform vec3 uBodyC2[BODY_COUNT];   // secondary colour
uniform vec3 uBodySun[BODY_COUNT];  // unit direction from the body to Magnus (local)
uniform vec3 uSerpent[7];           // unstar directions (Mundus frame)
uniform sampler2D uNirnAlbedo;      // Nirn's equirectangular colour map (M13)
#ifndef AUR_TOWERS
#define AUR_TOWERS
uniform vec3 uTowerDir[8];   // Nirn-local unit directions of the Towers
uniform float uTowerGlow[8]; // 0..1: how close each Tower's plane stands to its zenith
// Glow of the Towers whose plane stands overhead (their spoke "lit"), seen at Nirn-local dir.
vec3 towerGlow(vec3 dir, float angPix) {
  vec3 g = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float a = acos(clamp(dot(dir, uTowerDir[i]), -1.0, 1.0));
    float w = max(0.004, angPix * 1.5);
    g += vec3(1.0, 0.82, 0.5) * (0.15 + 2.5 * uTowerGlow[i]) * exp(-(a * a) / (w * w));
  }
  return g;
}
#endif

// Firmament seen from the sky origin (the eye in Space A / M, Phi^-1(eye) in Space B), set on the
// CPU in float64: uSkyOriginM (Mundus frame) and uSkyQ = R_F^2 - |origin|^2 (> 0 inside).
uniform vec3 uSkyOriginM;
uniform float uSkyQ;
uniform float uWallVis;             // 0..1: how close the inside surface of space is
uniform float uTime;
#define HOLE_COUNT 16
uniform vec4 uHole[HOLE_COUNT];     // xyz: tear centre relative to the origin (Mundus frame), w: radius
uniform vec4 uHoleCol[HOLE_COUNT];  // rgb: Aetherius light colour, a: intensity (0: the Black Star)

const vec3 GALAXY_N = vec3(0.29, 0.87, -0.40);

vec3 cameraRay(vec2 ndc) {
  vec3 v = normalize(vec3(ndc.x * uTanHalfFov * uAspect, ndc.y * uTanHalfFov, -1.0));
  return normalize(uCamRot * v);
}

// k = (distance to the firmament along the ray) / R_F: 1 seen from near Nirn, -> 0 at the wall.
// Background stars are tiny tears: they stay points instead of magnifying as the wall nears.
vec3 starLayer(vec3 d, float scale, float keep, float seed, float k) {
  vec3 p = d * scale;
  vec3 cell = floor(p);
  float h = hash13(cell + seed);
  if (h > keep) return vec3(0.0);
  vec3 j = 0.2 + 0.6 * hash33(cell + seed * 1.71);
  float dist = length(fract(p) - j);
  float rad = uPixelAngle * k * scale * 0.9 + 0.02 * min(k, 1.0);
  float mag = powSafe(h / keep, 6.0) * 6.0 + 0.25;
  vec3 tint = mix(vec3(1.0, 0.75, 0.55), vec3(0.65, 0.8, 1.0), hash13(cell * 1.3 + seed));
  return tint * mag * smoothstep(rad, 0.0, dist);
}

// Ray-sphere against body i (centre c relative to the ray origin). Returns (colour, t); t < 0: miss.
vec4 body(vec3 rd, vec3 c, float r, int i) {
  float b = dot(c, rd);
  vec3 cr = cross(c, rd);
  float perp2 = dot(cr, cr);
  if (b <= 0.0 || perp2 > r * r) return vec4(0.0, 0.0, 0.0, -1.0);
  float t = b - sqrt(r * r - perp2);
  vec3 n = normalize(rd * t - c);
  float style = uBodyC1[i].a;
  vec3 col1 = uBodyC1[i].rgb;
  vec3 col2 = uBodyC2[i];
  vec3 L = uBodySun[i];
  float nl = max(dot(n, L), 0.0);
  float seed = float(i) * 3.7;

  if (style < 0.5) {
    // Nirn (M13): its baked map in its own turning frame, the Towers glowing when aligned.
    vec3 nl0 = normalize(uBodyRot[i] * n);
    vec3 surf = pow(max(texture(uNirnAlbedo, equirectUV(nl0)).rgb, vec3(1e-4)), vec3(2.2));
    vec3 col = surf * (nl * SUN_COLOR + 0.002);
    col += vec3(0.25, 0.45, 1.0) * powSafe(1.0 - max(dot(n, -rd), 0.0), 3.0) * nl * 0.8;
    col += towerGlow(nl0, uPixelAngle * t / r) * 0.5;
    return vec4(col, t);
  }
  if (style > 0.5 && style < 1.5 || style > 2.5) {
    // A plane seen as a body: its sea-level sphere, painted from its orbital albedo in its own
    // turning frame. Dead moons (style 1) have holes where the skin has died.
    vec3 nu = normalize(uBodyRot[i] * n);
    if (style < 1.5 && !moonAlive(groundNuToGeoNu(nu, uBodyAnchor[i]), uBodyX[i].z)) return vec4(0.0, 0.0, 0.0, -1.0);
    vec3 alb = texture(uAlbedo, vec3(equirectUV(nu), uBodyX[i].x)).rgb;
    alb = pow(max(alb, vec3(1e-4)), vec3(2.2));
    vec3 col = alb * (nl * SUN_COLOR + 0.004);
    if (uBodyX[i].y > 0.5) col += vec3(0.25, 0.45, 1.0) * powSafe(1.0 - max(dot(n, -rd), 0.0), 3.0) * nl * 0.5;
    return vec4(col, t);
  }
  // A god's plane seen as a planet: banded, sunlit, with a faint divine glow.
  float band = 0.5 + 0.5 * sin(n.y * 9.0 + (fbm3(n * 3.0 + seed) - 0.5) * 6.0);
  vec3 surf = mix(col1, col2, band * 0.7);
  vec3 col = surf * (nl * SUN_COLOR + 0.004) + surf * 0.025;
  col += surf * powSafe(1.0 - max(dot(n, -rd), 0.0), 4.0) * 0.12;
  return vec4(col, t);
}

// Distance to the nearest body along a ray from ro (1e30 if none): for occlusion tests.
float nearestBodyT(vec3 ro, vec3 d) {
  float best = 1e30;
  for (int i = 0; i < BODY_COUNT; i++) {
    vec3 c = uBodyPR[i].xyz - ro;
    float r = uBodyPR[i].w;
    float b = dot(c, d);
    vec3 cr = cross(c, d);
    float p2 = dot(cr, cr);
    if (b > 0.0 && p2 < r * r) best = min(best, b - sqrt(r * r - p2));
  }
  return best;
}

vec3 sky(vec3 ro, vec3 d, float starGain) {
  // Where this ray meets the firmament, relative to the origin. Stable near the wall: q is exact
  // from the CPU and the root is taken without cancellation.
  vec3 dM = normalize(uSkyRot * d);
  float bq = dot(uSkyOriginM, dM);
  float tF = bq >= 0.0 ? uSkyQ / (bq + sqrt(bq * bq + uSkyQ)) : -bq + sqrt(bq * bq + uSkyQ);
  vec3 xRel = dM * tF;
  vec3 sd = normalize(uSkyOriginM + xRel);

  vec3 col = vec3(0.0);
  float band = exp(-powSafe(abs(dot(sd, GALAXY_N)), 2.0) * 7.0);
  float neb = fbm3(sd * 2.2 + 4.0);
  vec3 nebTint = mix(vec3(0.32, 0.08, 0.45), vec3(0.04, 0.3, 0.42), fbm3(sd * 3.5 - 1.0));
  float k = tF / uFirmamentR;
  vec3 stars = starLayer(sd, 60.0, 0.05, 1.0, k) + starLayer(sd, 140.0, 0.025 + 0.05 * band, 7.0, k) * 0.8 + starLayer(sd, 300.0, 0.012 + 0.06 * band, 13.0, k) * 0.5;
  // The baked named/constellation stars are sized for viewing from Mundus's interior; near the
  // wall the catalogue tears below take over with their true physical size.
  vec2 uv = vec2(atan(sd.z, sd.x) / (2.0 * AUR_PI) + 0.5, acos(clamp(sd.y, -1.0, 1.0)) / AUR_PI);
  stars += textureLod(uStarTex, uv, 0.0).rgb * uStarTexGain * smoothstep(0.1, 0.4, k);

  // The Serpent: unstars swallow the light around them, with a faint violet rim.
  float unstar = 1.0;
  vec3 rim = vec3(0.0);
  for (int i = 0; i < 7; i++) {
    float a = acos(clamp(dot(sd, uSerpent[i]), -1.0, 1.0));
    unstar *= smoothstep(0.004, 0.009, a);
    rim += vec3(0.35, 0.12, 0.5) * exp(-powSafe(abs(a - 0.0075) / 0.0025, 2.0)) * 0.25;
  }
  // Near the wall the Void's own dark skin shows faintly.
  vec3 wall = vec3(0.012, 0.004, 0.022) * (0.4 + fbm3(sd * (uFirmamentR / 900.0))) * uWallVis;
  col += (nebTint * powSafe(neb, 3.0) * (0.04 + 0.35 * band) * (1.0 - uWallVis) + stars) * unstar * starGain + rim * starGain + wall;

  // Star-holes with physical size: a point far away, a disk of Aetherius light up close, with
  // light spilling onto the wall around the tear. The Black Star is a dark tear with a violet rim.
  float wpx = max(tF * uPixelAngle, 1e-3);
  for (int i = 0; i < HOLE_COUNT; i++) {
    float r = uHole[i].w;
    if (r <= 0.0) continue;
    vec3 off = xRel - uHole[i].xyz;
    float sdist = length(off);
    float cover = 1.0 - smoothstep(r - wpx, r + wpx, sdist);
    float size = clamp(r / wpx, 0.0, 1.0);
    vec3 c = uHoleCol[i].rgb;
    float I = uHoleCol[i].a;
    if (I <= 0.0) {
      col *= 1.0 - cover * size;
      col += vec3(0.4, 0.1, 0.6) * exp(-powSafe(abs(sdist - r) / max(0.15 * r, wpx), 2.0)) * 0.6 * size;
      continue;
    }
    float sway = 0.8 + 0.4 * fbm3(off / r * 2.5 + vec3(0.0, 0.0, uTime * 0.15 + float(i)));
    // Searing at the centre, the star's own colour towards the rim.
    float q = clamp(sdist / r, 0.0, 1.0);
    vec3 light = mix(vec3(1.0, 0.97, 0.9) * I * 1.6, c * I, smoothstep(0.0, 0.85, q)) * sway;
    col = mix(col, light, cover * size);
    col += c * I * 0.015 * exp(-max(sdist - r, 0.0) / (0.35 * r)) * size * (1.0 - cover);
  }

  // Glare of Magnus (its disk is the largest tear above).
  float cs = dot(d, uSunA);
  col += SUN_COLOR * (powSafe(max(cs, 0.0), 1800.0) * 2.0 + powSafe(max(cs, 0.0), 60.0) * 0.03);

  vec4 hit = vec4(0.0, 0.0, 0.0, 1e30);
  for (int i = 0; i < BODY_COUNT; i++) {
    vec4 h = body(d, uBodyPR[i].xyz - ro, uBodyPR[i].w, i);
    if (h.w > 0.0 && h.w < hit.w) hit = h;
  }
  if (hit.w < 1e29) col = hit.rgb;
  return col;
}
