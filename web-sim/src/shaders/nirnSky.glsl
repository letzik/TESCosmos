// Nirn's sky (Milestone 13): the cosmos seen through Nirn's spherical atmosphere, from space or
// from the ground. The surface itself is drawn on top by nirnTerrain.glsl.

//#VERTEX
out vec2 vNdc;
void main() {
  vNdc = position.xy;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}

//#FRAGMENT
in vec2 vNdc;
out highp vec4 fragColor;

void main() {
  vec3 d = cameraRay(vNdc);
  vec2 atmo = sphereHit(uEyeN, d, uNirnAtmoTop);
  vec2 ground = sphereHit(uEyeN, d, 1000.0);
  bool hitsGround = ground.x > 0.0;
  vec3 T = vec3(1.0);
  vec3 ins = vec3(0.0);
  if (atmo.y > 0.0) {
    float t0 = max(atmo.x, 0.0);
    float t1 = hitsGround ? ground.x : atmo.y;
    ins = nirnAtmosphere(uEyeN, d, t0, t1, 14, T);
  }
  vec3 col = ins;
  // Daylight drowns the stars, as on a plane's sky; the cosmos is traced once.
  if (!hitsGround) col += sky(uEyeN, d, exp(-dot(ins, vec3(0.2126, 0.7152, 0.0722)) * 150.0)) * T;
  fragColor = linearToOutputTexel(vec4(acesTonemap(col), 1.0));
}
