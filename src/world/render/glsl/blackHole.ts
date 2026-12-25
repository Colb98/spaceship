/**
 * Light bent by a black hole, followed step by step, through an accretion disc of three thin
 * layers. Lengths are in horizon radii. Needs NOISE_GLSL.
 */
export const BLACK_HOLE_GLSL = `
uniform vec3 holeCenter;
uniform float holeRadius;
/** Disc frame: x and z span the disc, y is its normal. */
uniform vec3 discX;
uniform vec3 discY;
uniform vec3 discZ;
uniform vec2 discRadii;
uniform vec3 discHot;
uniform vec3 discCool;
uniform float discTime;
uniform sampler2D discMap;
/** Angular size of a pixel. */
uniform float discPixel;

const float HOLE_REACH = 17.0;

/** Streaks of hot gas on circular orbits. The inner ones overtake the outer ones. */
float discStreaks(float r, float angle, float layer, float level) {
  float speed = 1.15 * pow(r, -1.5);
  float total = 0.0;
  // Orbits shear the pattern without end, so two copies take turns and start afresh.
  for (int i = 0; i < 2; i++) {
    float phase = fract(discTime / 46.0 + float(i) * 0.5);
    float turn = (angle + (phase - 0.5) * 46.0 * speed) / 6.2831853;
    vec2 at = vec2(r * 0.115 + layer * 0.37 + float(i) * 0.53, turn);
    float n = textureLod(discMap, at, level).z * 0.62
      + textureLod(discMap, at * vec2(4.0, 3.0) + 0.21, level + 1.8).z * 0.38;
    total += n * (1.0 - abs(phase * 2.0 - 1.0));
  }
  return clamp((total - 0.5) * 2.9 + 0.5, 0.0, 1.6);
}

/** Adds what a ray sees where it crosses the disc. a is what still gets through. */
void crossDisc(vec3 at, vec3 dir, float layer, float path, inout vec3 light, inout float through) {
  float r = length(at.xz);
  if (r < discRadii.x || r > discRadii.y) return;
  vec2 around = at.xz / r;
  // Texel size against the footprint of the pixel on the slanted disc.
  float level = max(log2(path * discPixel / 0.0085 / sqrt(max(abs(dir.y), 0.03))), 0.0);
  float n = discStreaks(r, atan(around.y, around.x), layer, level);
  float s = (r - discRadii.x) / (discRadii.y - discRadii.x);
  float body = smoothstep(0.0, 0.035, s) * pow(1.0 - s, 1.25);
  float thick = body * smoothstep(0.22, 1.05, n + 0.32 * (1.0 - s));
  float opacity = 1.0 - exp(-thick * 2.3 / (0.22 + abs(dir.y)));

  // The side that comes towards the eye is brighter and bluer.
  float beta = sqrt(0.5 / max(r - 1.0, 0.6)) * 0.72;
  vec3 orbit = vec3(-around.y, 0.0, around.x);
  float g = sqrt(1.0 - beta * beta) / (1.0 + beta * dot(orbit, dir));
  g *= sqrt(max(1.0 - 1.0 / r, 0.0)) * 1.12;
  float heat = pow(discRadii.x / r, 1.1) * g;
  vec3 tone = mix(discCool, discHot, smoothstep(0.12, 0.8, heat));
  tone = mix(tone, vec3(0.9, 0.95, 1.0), smoothstep(0.95, 1.6, heat) * 0.7);
  float power = 4.6 * pow(heat, 1.55) * g * (0.16 + n * n * n * 1.15);
  light += through * opacity * tone * power;
  through *= 1.0 - opacity * 0.93;
}

/**
 * Follows the ray from the eye. Returns the light of the disc, and what is left of the sky
 * behind in w; the ray becomes the direction in which that sky is seen.
 */
vec4 lookAtHole(vec3 eye, inout vec3 ray) {
  vec3 o = (eye - holeCenter) / holeRadius;
  float along = dot(o, ray);
  vec3 closest = o - ray * along;
  float miss2 = dot(closest, closest);
  if (miss2 > HOLE_REACH * HOLE_REACH) return vec4(0.0, 0.0, 0.0, 1.0);
  float enter = -along - sqrt(HOLE_REACH * HOLE_REACH - miss2);
  if (-along + sqrt(HOLE_REACH * HOLE_REACH - miss2) < 0.0) return vec4(0.0, 0.0, 0.0, 1.0);
  vec3 p = o + ray * max(enter, 0.0);
  mat3 toDisc = mat3(
    discX.x, discY.x, discZ.x, discX.y, discY.y, discZ.y, discX.z, discY.z, discZ.z);
  p = toDisc * p;
  vec3 v = toDisc * ray;
  vec3 v0 = v;
  vec3 spin = cross(p, v);
  float h2 = dot(spin, spin);
  vec3 light = vec3(0.0);
  float through = 1.0;
  float glow = 0.0;
  float path = max(enter, 0.0);
  for (int i = 0; i < 130; i++) {
    float r = length(p);
    if (r < 1.02) { through = 0.0; break; }
    if (r > HOLE_REACH + 0.5 && dot(p, v) > 0.0) break;
    float dt = clamp(0.1 * (r - 0.8), 0.035, 1.1);
    vec3 before = p;
    vec3 heading = v;
    float r2 = r * r;
    v -= 1.5 * h2 * p / (r2 * r2 * r) * dt;
    p += v * dt;
    path += dt;
    // Layers in the order the ray meets them, because the first one covers the others.
    float way = p.y < before.y ? -1.0 : 1.0;
    for (int k = -1; k <= 1; k++) {
      float layer = float(k) * way;
      float slope = layer * 0.016;
      float a = before.y - slope * length(before.xz);
      float b = p.y - slope * length(p.xz);
      if (a * b < 0.0) {
        // Everything is taken at the crossing itself, or the steps of the march would show.
        float share = a / (a - b);
        crossDisc(mix(before, p, share), normalize(mix(heading, v, share)), layer,
          path - dt * (1.0 - share), light, through);
      }
    }
    // Light caught on circular paths draws the thin ring around the shadow.
    glow += dt * exp(-abs(r - 1.5) * 9.0);
    if (through < 0.01) break;
  }
  light += through * (discHot * glow * 0.28);
  // The bend fades out at the edge of the region, or its border would show.
  float edge = smoothstep(HOLE_REACH * 0.62, HOLE_REACH, sqrt(miss2));
  v = normalize(mix(normalize(v), v0, edge));
  ray = v * toDisc;
  return vec4(light, through);
}
`;
