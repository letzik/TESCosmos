// Nirn's surface (Milestone 13): a radial grid on the sphere centred under the eye (rings by
// geodesic angle, growing geometrically out to the antipode), displaced by the baked heightmap.

//#VERTEX
#include <common>
#include <logdepthbuf_pars_vertex>

uniform vec3 uSub;     // unit direction under the eye
uniform vec3 uE1;      // tangent basis at uSub
uniform vec3 uE2;
uniform float uTheta0; // first ring spacing (radians)
uniform float uQ;
uniform float uNA;

in vec2 aGrid;
out vec3 vDir;
out vec3 vRel;
out float vH;

void main() {
  float k = aGrid.x;
  float th = k < 0.5 ? 0.0 : min(uTheta0 * (powSafe(uQ, k) - 1.0) / (uQ - 1.0), AUR_PI);
  float a = aGrid.y * (2.0 * AUR_PI / uNA);
  vec3 dir = normalize(cos(th) * uSub + sin(th) * (cos(a) * uE1 + sin(a) * uE2));
  float h = nirnHeight(dir);
  vec3 p = dir * (1000.0 + max(h, 0.0));
  vDir = dir;
  vH = h;
  vRel = p - uEyeN;
  gl_Position = projectionMatrix * viewMatrix * vec4(vRel, 1.0);
  #include <logdepthbuf_vertex>
}

//#FRAGMENT
#include <logdepthbuf_pars_fragment>
uniform float uPixelAngle;
in vec3 vDir;
in vec3 vRel;
in float vH;
out highp vec4 fragColor;

void main() {
  #include <logdepthbuf_fragment>
  vec3 dir = normalize(vDir);
  vec3 up = dir;
  // Normal from the heightmap (tangent finite differences, ~1 texel).
  vec3 tanA = normalize(cross(abs(up.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), up));
  vec3 tanB = cross(up, tanA);
  float e = 0.004;
  bool water = vH < 0.0;
  vec3 n = up;
  if (!water) {
    float hx = nirnHeight(normalize(dir + tanA * e)) - nirnHeight(normalize(dir - tanA * e));
    float hz = nirnHeight(normalize(dir + tanB * e)) - nirnHeight(normalize(dir - tanB * e));
    n = normalize(up * (2.0 * e * 1000.0) - tanA * hx - tanB * hz);
  }
  vec3 albedo = pow(max(texture(uNirnColor, equirectUV(dir)).rgb, vec3(1e-4)), vec3(2.2));
  if (!water) albedo *= 0.85 + 0.3 * vnoise3(dir * 800.0);
  vec3 L = uSunA;
  vec3 V = normalize(-vRel);
  float ndl = max(dot(n, L), 0.0);
  float muS = dot(up, L);
  vec3 Ts = exp(-NIRN_BETA * uNirnHs / max(muS + 0.15, 0.03)) * smoothstep(-0.12, 0.05, muS);
  vec3 sky = vec3(0.10, 0.16, 0.28) * smoothstep(-0.15, 0.2, muS) + vec3(0.003, 0.004, 0.008);
  vec3 col = albedo * (ndl * SUN_COLOR * Ts + sky * (0.5 + 0.5 * dot(n, up)));
  if (water) {
    vec3 Hh = normalize(L + V);
    float fres = 0.02 + 0.98 * powSafe(1.0 - max(dot(up, V), 0.0), 5.0);
    col = mix(col, sky * 1.5, fres) + powSafe(max(dot(up, Hh), 0.0), 300.0) * 40.0 * fres * SUN_COLOR * Ts;
  }
  // The Towers glow when their plane is overhead.
  col += towerGlow(dir, uPixelAngle * length(vRel) / 1000.0) * 0.6;

  // Aerial perspective: the air between the eye and the surface.
  vec3 d = normalize(vRel);
  vec2 hit = sphereHit(uEyeN, d, uNirnAtmoTop);
  float t0 = max(hit.x, 0.0);
  float t1 = length(vRel);
  vec3 T;
  vec3 ins = nirnAtmosphere(uEyeN, d, t0, max(t1, t0), 6, T);
  col = col * T + ins;
  fragColor = linearToOutputTexel(vec4(acesTonemap(col), 1.0));
}
