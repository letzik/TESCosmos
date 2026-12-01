// Full-screen Space B sky from below the sky plane: an ordinary sky, as on Nirn. Following
// Kirkbride's "Cosmology", the day sky is Magnus's cloak (here: Rayleigh scattering of the sun)
// and the night sky is the Void with the stars as holes into Aetherius.
//
// The dome shows Space A's cosmos as seen from Phi^-1(eye) along the Jacobian-transported
// direction: the u = 1 (affine) view. It is exactly what an observer just above the horizon in
// Space A sees, so the crossing stays seamless, and the sun disk sits where the light comes from.
// There is deliberately no zenith portal (see BRIEF.md §2.2 rule 4, revised).

//#VERTEX
out vec2 vNdc;
void main() {
  vNdc = position.xy;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}

//#FRAGMENT
uniform vec3 uDomeAEye;    // Phi^-1(eye_B), absolute Space A position
uniform mat3 uDomeRot;     // rotation part of dPhi^-1 at eye_B (B directions -> A directions)

in vec2 vNdc;
out highp vec4 fragColor;

void main() {
  vec3 d = cameraRay(vNdc);
  if (uAir < 0.5) {
    // Airless (a dead moon): the Void and its stars by day and by night, the sun a hard disk.
    fragColor = linearToOutputTexel(vec4(acesTonemap(sky(uDomeAEye, normalize(uDomeRot * d), 1.0)), 1.0));
    return;
  }

  // Atmosphere from the eye to the sky plane. Near-horizontal paths are capped: beyond a few
  // thousand units the plane runs into its night side (the globe's far side).
  float tTop = d.y > 1e-4 ? (uSkyH - uEyeY) / d.y : 2500.0;
  tTop = min(max(tTop, 0.0), 2500.0);
  const int N = 24;
  vec3 tau = vec3(0.0);
  vec3 ins = vec3(0.0);
  float dt = tTop / float(N);
  for (int i = 0; i < N; i++) {
    vec3 b = uBEye + d * ((float(i) + 0.5) * dt);
    float dens = exp(-max(b.y, 0.0) / HS);
    vec3 L = lightB(b);
    vec3 dTau = BETA_R * dens * dt;
    ins += exp(-tau - 0.5 * dTau) * dTau * sunTransmittance(b.y, L.y) * rayleighPhase(dot(d, L)) * SUN_COLOR * scatterGain(70.0);
    tau += dTau;
  }

  // Daylight drowns the stars and the nebula; the sun and the moons stay visible.
  float skyLum = dot(ins, vec3(0.2126, 0.7152, 0.0722));
  float starGain = exp(-skyLum * 150.0);
  vec3 cosmos = sky(uDomeAEye, normalize(uDomeRot * d), starGain);

  vec3 col = cosmos * exp(-tau) + ins;
  fragColor = linearToOutputTexel(vec4(acesTonemap(col), 1.0));
}
