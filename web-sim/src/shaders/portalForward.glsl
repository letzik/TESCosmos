// Terrain seen through the portal: Space B surface displaced through the unfolding map G_u.
// Split into VERTEX / FRAGMENT by the loader (see terrain/portalTerrain.ts).

//#VERTEX
#include <common>
#include <logdepthbuf_pars_vertex>

uniform sampler2D uHeightTex;
uniform float uExtent;
uniform vec2 uCenter;   // grid centre in plane coordinates (sub-eye footprint)
uniform float uS0;      // first ring spacing
uniform float uQ;       // ring growth ratio
uniform float uNA;      // angular segments

in vec2 aGrid;          // (ring index, angular index)

out vec3 vRender;
out vec2 vPlane;
out float vH;
out vec3 vViewB;
out vec3 vLightB;
out float vDist;

float sampleHeight(vec2 p) {
  vec2 uv = (p + uExtent) / (2.0 * uExtent);
  return textureLod(uHeightTex, clamp(uv, 0.0, 1.0), 0.0).r;
}

void main() {
  float k = aGrid.x;
  float r = k < 0.5 ? 0.0 : uS0 * (powSafe(uQ, k) - 1.0) / (uQ - 1.0);
  float a = aGrid.y * (2.0 * AUR_PI / uNA);
  vec2 p = uCenter + r * vec2(cos(a), sin(a));
  float h = sampleHeight(p);
  vec3 b = vec3(p.x, max(h, 0.0), p.y);
  vec3 x = b - uBEye;
  vec3 pr = uLambdaA * (uRotA * sct(uBeta, x));

  vRender = pr;
  vPlane = p;
  vH = h;
  vViewB = renderDirToB(x, normalize(-pr));
  vLightB = lightB(b);
  vDist = length(x);

  gl_Position = projectionMatrix * viewMatrix * vec4(pr, 1.0);
  #include <logdepthbuf_vertex>
}

//#FRAGMENT
#include <logdepthbuf_pars_fragment>

uniform sampler2D uHeightTex;
uniform sampler2D uColorTex;
uniform float uExtent;
uniform float uTexel;   // plane units per texel

in vec3 vRender;
in vec2 vPlane;
in float vH;
in vec3 vViewB;
in vec3 vLightB;
in float vDist;

out highp vec4 fragColor;

float heightAt(vec2 p) {
  vec2 uv = (p + uExtent) / (2.0 * uExtent);
  return texture(uHeightTex, clamp(uv, 0.0, 1.0)).r;
}

void main() {
  #include <logdepthbuf_fragment>
  if (!insideAperture(normalize(vRender))) discard;

  vec3 L = normalize(vLightB);
  vec3 V = normalize(vViewB);
  bool water = vH < 0.0;

  vec3 n;
  vec3 albedo;
  if (water) {
    vec2 rip = vec2(vnoise3(vec3(vPlane * 0.08, 1.3)) - 0.5, vnoise3(vec3(vPlane * 0.08, 7.1)) - 0.5);
    n = normalize(vec3(rip.x * 0.08, 1.0, rip.y * 0.08));
    float depth = smoothstep(0.0, 110.0, -vH);
    albedo = mix(vec3(0.03, 0.16, 0.24), vec3(0.008, 0.03, 0.08), depth);
  } else {
    float e = uTexel;
    float hl = heightAt(vPlane - vec2(e, 0.0));
    float hr = heightAt(vPlane + vec2(e, 0.0));
    float hd = heightAt(vPlane - vec2(0.0, e));
    float hu = heightAt(vPlane + vec2(0.0, e));
    n = normalize(vec3(hl - hr, 2.0 * e, hd - hu));
    // Procedural close-range detail below the bake resolution (visual only).
    float near = 1.0 - smoothstep(30.0, 400.0, vDist);
    vec2 g1 = vec2(vnoise3(vec3(vPlane * 0.45, 3.0)) - vnoise3(vec3(vPlane * 0.45 + vec2(0.7, 0.0), 3.0)),
                   vnoise3(vec3(vPlane * 0.45, 3.0)) - vnoise3(vec3(vPlane * 0.45 + vec2(0.0, 0.7), 3.0)));
    vec2 g2 = vec2(vnoise3(vec3(vPlane * 1.7, 5.0)) - vnoise3(vec3(vPlane * 1.7 + vec2(0.6, 0.0), 5.0)),
                   vnoise3(vec3(vPlane * 1.7, 5.0)) - vnoise3(vec3(vPlane * 1.7 + vec2(0.0, 0.6), 5.0)));
    n = normalize(n + near * vec3(g1.x * 0.5 + g2.x * 0.25, 0.0, g1.y * 0.5 + g2.y * 0.25));
    vec2 uv = (vPlane + uExtent) / (2.0 * uExtent);
    albedo = texture(uColorTex, clamp(uv, 0.0, 1.0)).rgb;
    albedo = pow(max(albedo, vec3(1e-4)), vec3(2.2)); // sRGB-authored palette -> linear
    albedo *= 0.85 + 0.3 * vnoise3(vec3(vPlane * 0.05, 0.0));
    albedo *= mix(1.0, 0.8 + 0.4 * vnoise3(vec3(vPlane * 0.6, 9.0)) * vnoise3(vec3(vPlane * 2.3, 4.0)) * 1.6, near);
  }

  float y0 = max(vH, 0.0);
  vec3 Ts = sunTransmittance(y0, L.y);
  vec3 skyAmbient = vec3(0.10, 0.16, 0.28) * smoothstep(-0.15, 0.2, L.y) + vec3(0.004, 0.006, 0.012);
  float ndl = max(dot(n, L), 0.0);
  vec3 col = albedo * (ndl * SUN_COLOR * Ts + skyAmbient * (0.55 + 0.45 * n.y));

  if (water) {
    float ndv = max(dot(n, V), 0.0);
    float fres = 0.02 + 0.98 * powSafe(1.0 - ndv, 5.0);
    vec3 Hh = normalize(L + V);
    float spec = powSafe(max(dot(n, Hh), 0.0), 380.0) * 60.0 + powSafe(max(dot(n, Hh), 0.0), 40.0) * 0.6;
    col = mix(col, skyAmbient * 1.6, fres);
    col += spec * fres * SUN_COLOR * Ts * step(0.0, dot(n, L));
  }

  // Aerial perspective: air column between the surface and the sky plane along the view.
  float mu = max(V.y, 0.0);
  vec3 T = exp(-BETA_R * airColumn(y0, mu));
  float phase = rayleighPhase(dot(V, L));
  vec3 inscatter = (1.0 - T) * (SUN_COLOR * Ts * phase * 3.0 + skyAmbient * 0.35);
  col = col * T + inscatter;

  fragColor = linearToOutputTexel(vec4(acesTonemap(col), 1.0));
}
