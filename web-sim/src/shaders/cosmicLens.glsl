// Full-screen Space A background: the cosmos (cosmos.glsl) with exterior gravitational lensing
// OUTSIDE the horizon disk (no photon-ring outline, by design choice), and the atmosphere shell (ray-marched through G_u^-1)
// INSIDE it. The portal terrain is drawn on top.

//#VERTEX
out vec2 vNdc;
void main() {
  vNdc = position.xy;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}

//#FRAGMENT
uniform vec3 uEyeA;        // absolute eye position in Space A
uniform vec3 uPlanetDir;   // unit direction to the planet centre
uniform float uCosPlanet;  // cos of the horizon disk's angular radius
uniform float uPlanetAng;  // angular radius theta_p
uniform float uLensG;      // deflection strength g: alpha = g theta_p^2 / theta
uniform float uSlip;       // Slipstream "conceptual abrasion" (0 = none)

in vec2 vNdc;
out highp vec4 fragColor;

void main() {
  vec3 d = cameraRay(vNdc);
  // Slipstream: where the truths of different realms coexist, the view itself wavers.
  if (uSlip > 0.0) {
    vec3 w = vec3(fbm3(d * 5.0 + uTime * 0.3), fbm3(d * 5.0 - uTime * 0.27 + 7.0), fbm3(d * 5.0 + uTime * 0.21 + 3.0)) - 0.5;
    d = normalize(d + w * 0.03 * uSlip);
  }

  float cd = dot(d, uPlanetDir);
  bool inDisk = cd > uCosPlanet;
  // A body in front of the planet (e.g. Nirn between us and Julianos) hides the disk, its
  // atmosphere and its lensing: draw the plain sky there.
  float tBody = nearestBodyT(uEyeA, d);
  float tPlanet = max(dot(uSphereC, d), 0.0) - uR;
  if (tBody < tPlanet) {
    fragColor = linearToOutputTexel(vec4(acesTonemap(sky(uEyeA, d, 1.0)), 1.0));
    return;
  }
  float theta = acos(clamp(cd, -1.0, 1.0));

  vec3 src = d;
  if (!inDisk && uLensG > 0.0) {
    // Point-lens equation beta = theta - g theta_p^2 / theta, rotated in the (planet, ray) plane.
    float beta = theta - uLensG * uPlanetAng * uPlanetAng / max(theta, 1e-5);
    vec3 t = d - uPlanetDir * cd;
    float tl = length(t);
    if (tl > 1e-6) src = uPlanetDir * cos(beta) + (t / tl) * sin(beta);
  }
  vec3 col = sky(uEyeA, src, 1.0);

  if (inDisk && uAir > 0.5) {
    // Atmosphere shell: march the chord through the horizon sphere in Space B coordinates.
    float bc = dot(uSphereC, d);
    vec3 cr = cross(uSphereC, d);
    float halfChord = sqrt(max(uR * uR - dot(cr, cr), 0.0));
    float t0 = max(bc - halfChord, 0.0);
    float t1 = bc + halfChord;
    const int N = 28;
    vec3 tau = vec3(0.0);
    vec3 ins = vec3(0.0);
    vec3 bPrev = renderToB(d * t0);
    for (int i = 1; i <= N; i++) {
      float f = float(i) / float(N);
      float t = mix(t0, t1, f * f);
      vec3 b = renderToB(d * t);
      float ds = length(b - bPrev);
      bPrev = b;
      if (b.y < 0.0) break;
      float dens = b.y < uSkyH ? exp(-b.y / HS) : 0.0;
      vec3 L = lightB(b);
      vec3 Vb = renderDirToB(b - uBEye, -d);
      vec3 dTau = BETA_R * dens * ds;
      ins += exp(-tau - 0.5 * dTau) * dTau * sunTransmittance(b.y, L.y) * rayleighPhase(dot(Vb, L)) * SUN_COLOR * 3.0;
      tau += dTau;
    }
    col = col * exp(-tau) + ins;
  }

  if (uSlip > 0.0) {
    float veil = powSafe(fbm3(vec3(d * 3.0 + uTime * 0.1)), 3.0);
    col = mix(col, col.gbr, 0.35 * uSlip) + vec3(0.35, 0.15, 0.55) * veil * uSlip * 0.5;
  }
  fragColor = linearToOutputTexel(vec4(acesTonemap(col), 1.0));
}
