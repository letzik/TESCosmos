// Nirn (Milestone 13): helpers shared by the Nirn terrain and sky. Nirn is a finite sphere of
// sea-level radius 1000 in its own turning local frame; no Phi. Rendering is camera-relative:
// uEyeN is the eye in Nirn-local coordinates.

uniform vec3 uEyeN;
uniform sampler2D uNirnHeight;
uniform sampler2D uNirnColor;
uniform float uNirnAtmoTop;
uniform float uNirnHs;

const vec3 NIRN_BETA = vec3(5.8e-3, 13.5e-3, 33.1e-3) * 0.45;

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

// The Towers' needles are too slender for the 1024x512 bake, so they are added analytically,
// with the same profile as nirnSample on the CPU: h += height * exp(-30 d^2), d the chord in degrees.
uniform float uTowerNeedle[8]; // needle height per Tower (0 for sunken Orichalc)
const float TOWER_K = 30.0 * (180.0 / AUR_PI) * (180.0 / AUR_PI);

float nirnHeight(vec3 dir) {
  float h = textureLod(uNirnHeight, equirectUV(dir), 0.0).r;
  for (int i = 0; i < 8; i++) {
    vec3 c = dir - uTowerDir[i];
    h += uTowerNeedle[i] * exp(-TOWER_K * dot(c, c));
  }
  return h;
}

// Ray (origin o, unit d) against a sphere of radius r at the origin: (near, far), or (-1, -1).
vec2 sphereHit(vec3 o, vec3 d, float r) {
  float b = dot(o, d);
  float c = dot(o, o) - r * r;
  float disc = b * b - c;
  if (disc < 0.0) return vec2(-1.0);
  float s = sqrt(disc);
  return vec2(-b - s, -b + s);
}

// Single-scattering Rayleigh between t0 and t1 along o + t d; returns in-scatter, writes T.
vec3 nirnAtmosphere(vec3 o, vec3 d, float t0, float t1, int N, out vec3 T) {
  vec3 tau = vec3(0.0);
  vec3 ins = vec3(0.0);
  float dt = max(t1 - t0, 0.0) / float(N);
  float mu = dot(d, uSunA);
  for (int i = 0; i < N; i++) {
    vec3 p = o + d * (t0 + (float(i) + 0.5) * dt);
    float r = length(p);
    float h = max(r - 1000.0, 0.0);
    float dens = exp(-h / uNirnHs);
    vec3 up = p / r;
    float muS = dot(up, uSunA);
    float sunCol = uNirnHs * exp(-h / uNirnHs) / max(muS + 0.15, 0.03);
    vec3 Ts = exp(-NIRN_BETA * sunCol) * smoothstep(-0.12, 0.05, muS);
    vec3 dTau = NIRN_BETA * dens * dt;
    ins += exp(-tau - 0.5 * dTau) * dTau * Ts * rayleighPhase(mu) * SUN_COLOR * 8.0;
    tau += dTau;
  }
  T = exp(-tau);
  return ins;
}

