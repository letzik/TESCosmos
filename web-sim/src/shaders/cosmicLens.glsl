// Full-screen Space A background: stars, nebula, sun, Nirn / Masser / Secunda (analytic spheres
// with true parallax), exterior gravitational lensing + photon ring OUTSIDE the horizon disk, and
// the atmosphere shell (ray-marched through G_u^-1) INSIDE it. Terrain is drawn on top.

//#VERTEX
out vec2 vNdc;
void main() {
  vNdc = position.xy;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}

//#FRAGMENT
uniform mat3 uCamRot;
uniform float uTanHalfFov;
uniform float uAspect;
uniform float uPixelAngle;
uniform vec3 uPlanetDir;   // unit direction to the planet centre
uniform float uCosPlanet;  // cos of the horizon disk's angular radius
uniform float uPlanetAng;  // angular radius theta_p
uniform float uLensG;      // deflection strength g: alpha = g theta_p^2 / theta
uniform vec3 uNirnPos;     // body centres relative to the eye
uniform float uNirnR;
uniform vec3 uMasserPos;
uniform float uMasserR;
uniform vec3 uSecundaPos;
uniform float uSecundaR;

in vec2 vNdc;
out highp vec4 fragColor;

const vec3 GALAXY_N = vec3(0.29, 0.87, -0.40);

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

vec3 sky(vec3 d) {
  vec3 col = vec3(0.0);
  float band = exp(-powSafe(abs(dot(d, GALAXY_N)), 2.0) * 7.0);
  float neb = fbm3(d * 2.2 + 4.0);
  vec3 nebTint = mix(vec3(0.32, 0.08, 0.45), vec3(0.04, 0.3, 0.42), fbm3(d * 3.5 - 1.0));
  col += nebTint * powSafe(neb, 3.0) * (0.04 + 0.35 * band);
  col += starLayer(d, 60.0, 0.05, 1.0) + starLayer(d, 140.0, 0.025 + 0.05 * band, 7.0) * 0.8 + starLayer(d, 300.0, 0.012 + 0.06 * band, 13.0) * 0.5;

  float cs = dot(d, uSunA);
  col += SUN_COLOR * (smoothstep(0.99996, 0.99998, cs) * 40.0 + powSafe(max(cs, 0.0), 1800.0) * 2.0 + powSafe(max(cs, 0.0), 60.0) * 0.03);

  vec4 hit = vec4(0.0, 0.0, 0.0, 1e30);
  vec4 h0 = body(d, uNirnPos, uNirnR, 0);
  if (h0.w > 0.0 && h0.w < hit.w) hit = h0;
  vec4 h1 = body(d, uMasserPos, uMasserR, 1);
  if (h1.w > 0.0 && h1.w < hit.w) hit = h1;
  vec4 h2 = body(d, uSecundaPos, uSecundaR, 2);
  if (h2.w > 0.0 && h2.w < hit.w) hit = h2;
  if (hit.w < 1e29) col = hit.rgb;
  return col;
}

void main() {
  vec3 v = normalize(vec3(vNdc.x * uTanHalfFov * uAspect, vNdc.y * uTanHalfFov, -1.0));
  vec3 d = normalize(uCamRot * v);

  float cd = dot(d, uPlanetDir);
  bool inDisk = cd > uCosPlanet;
  float theta = acos(clamp(cd, -1.0, 1.0));

  vec3 src = d;
  if (!inDisk && uLensG > 0.0) {
    // Point-lens equation beta = theta - g theta_p^2 / theta, rotated in the (planet, ray) plane.
    float beta = theta - uLensG * uPlanetAng * uPlanetAng / max(theta, 1e-5);
    vec3 t = d - uPlanetDir * cd;
    float tl = length(t);
    if (tl > 1e-6) src = uPlanetDir * cos(beta) + (t / tl) * sin(beta);
  }
  vec3 col = sky(src);

  if (!inDisk) {
    float thetaE = sqrt(uLensG) * uPlanetAng;
    float w = 0.006 * uPlanetAng + 1.2 * uPixelAngle;
    float ringOn = smoothstep(1.01, 1.12, thetaE / max(uPlanetAng, 1e-5));
    col += vec3(1.0, 0.86, 0.68) * exp(-powSafe(abs(theta - thetaE) / w, 2.0)) * 0.22 * ringOn;
  } else {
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

  fragColor = linearToOutputTexel(vec4(acesTonemap(col), 1.0));
}
