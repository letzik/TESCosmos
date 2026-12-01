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
uniform float uSurface; // 0: baked living geography, 1: dead moon (sphere map unrolled through Phi)
uniform sampler2D uMoonTex;
uniform vec3 uMoonTint;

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
  vec2 pRender = uCenter + r * vec2(cos(a), sin(a)); // render coordinates
  vec2 p = renderToGeo(pRender);                       // geography coordinates
  float h;
  if (uSurface > 0.5) {
    vec3 c = textureLod(uMoonTex, equirectUV(planeToNu(p)), MOON_RELIEF_LOD).rgb * uMoonTint;
    h = moonHeightOf(c);
  } else {
    h = sampleHeight(p);
  }
  vec3 b = vec3(pRender.x, uSurface > 0.5 ? h : max(h, 0.0), pRender.y);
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
uniform float uClip;    // 1: clip to the horizon aperture (Space A view), 0: none (Space B)
#define BODY_COUNT 12
uniform vec4 uBodyPR[BODY_COUNT]; // body centres + radii in the active plane's frame (shared with cosmos.glsl)
uniform float uSurface;
uniform sampler2D uMoonTex;
uniform vec3 uMoonTint;
uniform float uDecaySeed;
uniform vec3 uWaterShallow;
uniform vec3 uWaterDeep;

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
  if (uClip > 0.5) {
    vec3 dir = normalize(vRender);
    if (!insideAperture(dir)) discard;
    // A body between the eye and the planet (Nirn, a moon...) hides it.
    float tFrag = length(vRender);
    for (int i = 0; i < BODY_COUNT; i++) {
      vec3 c = uBodyPR[i].xyz + uSphereC; // relative to the eye (uSphereC = -eye)
      float r = uBodyPR[i].w;
      float b = dot(c, dir);
      vec3 cr = cross(c, dir);
      if (b > 0.0 && dot(cr, cr) < r * r && b - sqrt(r * r - dot(cr, cr)) < tFrag) discard;
    }
  }

  vec3 L = normalize(vLightB);
  vec3 V = normalize(vViewB);
  bool moon = uSurface > 0.5;
  bool water = !moon && vH < 0.0;

  vec3 n;
  vec3 albedo;
  if (moon) {
    // Dead moon: its sphere map unrolled through Phi; decayed skin is a hole into the Void.
    vec3 nu = planeToNu(vPlane);
    if (!moonAlive(nu, uDecaySeed)) discard;
    float e = 6.0;
    float hl = moonHeightOf(textureLod(uMoonTex, equirectUV(planeToNu(vPlane - vec2(e, 0.0))), MOON_RELIEF_LOD).rgb * uMoonTint);
    float hr = moonHeightOf(textureLod(uMoonTex, equirectUV(planeToNu(vPlane + vec2(e, 0.0))), MOON_RELIEF_LOD).rgb * uMoonTint);
    float hd = moonHeightOf(textureLod(uMoonTex, equirectUV(planeToNu(vPlane - vec2(0.0, e))), MOON_RELIEF_LOD).rgb * uMoonTint);
    float hu = moonHeightOf(textureLod(uMoonTex, equirectUV(planeToNu(vPlane + vec2(0.0, e))), MOON_RELIEF_LOD).rgb * uMoonTint);
    n = normalize(vec3(hl - hr, 2.0 * e, hd - hu));
    albedo = texture(uMoonTex, equirectUV(nu)).rgb * uMoonTint;
    albedo = pow(max(albedo, vec3(1e-4)), vec3(2.2));
    albedo *= 0.85 + 0.3 * vnoise3(vec3(vPlane * 0.08, 2.0));
  } else if (water) {
    vec2 rip = vec2(vnoise3(vec3(vPlane * 0.08, 1.3)) - 0.5, vnoise3(vec3(vPlane * 0.08, 7.1)) - 0.5);
    n = normalize(vec3(rip.x * 0.08, 1.0, rip.y * 0.08));
    float depth = smoothstep(0.0, 110.0, -vH);
    albedo = mix(uWaterShallow, uWaterDeep, depth);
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

  n = normalize(geoDirToRender(n)); // normals were built in geography axes
  float y0 = max(vH, 0.0);
  vec3 Ts = uAir > 0.5 ? sunTransmittance(y0, L.y) : vec3(smoothstep(-0.02, 0.03, L.y));
  vec3 skyAmbient = (vec3(0.10, 0.16, 0.28) * smoothstep(-0.15, 0.2, L.y) * uAir + vec3(0.004, 0.006, 0.012));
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

  // Aerial perspective: air between the surface and the eye (Space B) or the sky plane (Space A).
  float column;
  if (uEyeY >= uSkyH) {
    column = airColumn(y0, max(V.y, 0.0));
  } else {
    float yTop = uEyeY;
    float dy = yTop - y0;
    column = abs(dy) < 1.0 ? vDist * exp(-y0 / HS) : vDist * HS * (exp(-y0 / HS) - exp(-yTop / HS)) / dy;
  }
  vec3 T = exp(-BETA_R * column);
  // Light the haze along the view path (4 samples within a capped distance), like the sky pass
  // does, instead of at the surface point: far Space B terrain can lie past the terminator. The
  // averaging fades in with depth below the sky, so the crossing stays seamless.
  float deep = smoothstep(0.0, 15.0, uSkyH - uEyeY);
  float reach = min(vDist, 2500.0);
  vec3 dirR = normalize(vRender);
  vec3 sunHaze = vec3(0.0);
  vec3 ambHaze = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec3 bh = uBEye + dirR * reach * (0.125 + 0.25 * float(i));
    vec3 Lh = lightB(bh);
    sunHaze += sunTransmittance(max(bh.y, 0.0), Lh.y) * rayleighPhase(dot(-dirR, Lh)) * 0.25;
    ambHaze += (vec3(0.10, 0.16, 0.28) * smoothstep(-0.15, 0.2, Lh.y) + vec3(0.004, 0.006, 0.012)) * 0.25;
  }
  sunHaze = mix(Ts * rayleighPhase(dot(V, L)), sunHaze, deep);
  ambHaze = mix(skyAmbient, ambHaze, deep);
  vec3 inscatter = (1.0 - T) * (SUN_COLOR * sunHaze * scatterGain(9.0) + ambHaze * 0.35);
  if (uAir > 0.5) col = col * T + inscatter;

  fragColor = linearToOutputTexel(vec4(acesTonemap(col), 1.0));
}
