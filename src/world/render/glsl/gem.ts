import { PRISM } from '../shapes/crystalShapes';

/** From the axis to the middle of a side, for a corner at distance 1. */
const FLAT = Math.sqrt(3) / 2;

/**
 * Light in a transparent crystal. Each crystal is a six-sided prism with a pointed end, and the
 * vertices say which one a facet belongs to. So the shader can follow a ray through the real shape:
 * it bends as it enters, runs on to the far facets, is thrown back or leaves there, and is coloured
 * by the way it went. That is what tells glass from painted plastic: the far facets show through the
 * near ones, and every one of them holds another piece of the sky.
 *
 * `GEM_BOUNCES` is the number of facets that a ray may meet inside.
 *
 * Lengths in here are shares of the radius of the crystal, with its axis along z.
 */
export const GEM_GLSL = `
flat varying vec4 vCutBase;
flat varying vec4 vCutAxis;
flat varying vec4 vCutTip;
const float IOR = 1.55;
/** Normals and distances: six sides, six facets of the tip, the foot. */
vec4 facets[13];
void cutGem(float len) {
  float shoulder = max(len - ${PRISM.tip.toFixed(3)}, len * ${PRISM.shortestTip.toFixed(3)});
  float rise = len - shoulder;
  vec2 lean = vCutTip.yz;
  float taper = ${((1 - PRISM.foot) * FLAT).toFixed(4)} / shoulder;
  float shrink = inversesqrt(1.0 + taper * taper);
  vec2 away = vec2(cos(vCutTip.x + 0.5235988), sin(vCutTip.x + 0.5235988));
  for (int i = 0; i < 6; i++) {
    vec3 middle = vec3(away * ${FLAT.toFixed(7)}, shoulder);
    vec3 side = vec3(away, -taper) * shrink;
    vec3 tip = normalize(vec3(away * rise, ${FLAT.toFixed(7)} - dot(away, lean)));
    facets[i] = vec4(side, dot(side, middle));
    facets[i + 6] = vec4(tip, dot(tip, middle));
    // On to the next side, a sixth of a turn further.
    away = vec2(0.5 * away.x - ${FLAT.toFixed(7)} * away.y, ${FLAT.toFixed(7)} * away.x + 0.5 * away.y);
  }
  facets[12] = vec4(0.0, 0.0, -1.0, 0.0);
}
/** Way from a point inside to the facet that a ray leaves through, and its normal. */
float wayOut(vec3 from, vec3 along, out vec3 normal) {
  float nearest = 1e4;
  normal = vec3(0.0, 0.0, 1.0);
  for (int i = 0; i < 13; i++) {
    float rate = dot(facets[i].xyz, along);
    if (rate < 1e-4) continue;
    float t = (facets[i].w - dot(facets[i].xyz, from)) / rate;
    if (t < nearest) { nearest = t; normal = facets[i].xyz; }
  }
  return max(nearest, 0.0);
}
/** How far a point on the surface is from the nearest edge between two facets. */
float rimAt(vec3 p) {
  float first = -1e4;
  float second = -1e4;
  for (int i = 0; i < 12; i++) {
    float gap = dot(facets[i].xyz, p) - facets[i].w;
    if (gap > first) { second = first; first = gap; }
    else if (gap > second) second = gap;
  }
  return -second;
}
/** Smooth unevenness without a table or a hash: it is needed many times per pixel. */
vec3 ripple(vec3 p) { return sin(p.yzx * 2.3 + 1.7 * sin(p.zxy * 1.31)) * 0.42; }
/** Height in the detail map, blurred a little: clouds and cracks are cut out of it. */
float grain(vec2 at) { return textureLod(detailMap, at, 1.0).z; }
/** What a ray sees that has left the crystal: the sky, and the star with its glare. */
vec3 surroundings(vec3 d, float lit, float level) {
  // Glass bends blue more than red: the star has coloured edges.
  vec3 c = max(vec3(dot(d, toSun)) + vec3(-0.014, 0.0, 0.014), 0.0);
  vec3 c2 = c * c;
  vec3 c8 = c2 * c2 * c2 * c2;
  vec3 star = c8 * c8 * c8 * c8 * 1.3 + c8 * 0.5 + c2 * 0.13;
  // Light of the nebula and of the crystals all around, uneven, so that no two facets are alike.
  float upper = 0.5 + 0.5 * dot(d, vec3(0.36, 0.86, -0.36));
  float band = 0.5 + 0.5 * sin(dot(d, vec3(4.1, -2.3, 3.2)));
  vec3 dusk = tintColor * (0.03 + 0.34 * upper * upper * upper + 0.13 * band * band);
  return textureLod(skyLight, d, level).rgb * 1.8 + dusk + sunColor * lit * star;
}
vec3 gemLight(vec3 v, vec3 normal, float lit, vec3 burst) {
  vec3 axis = vCutAxis.xyz;
  vec3 u = normalize(cross(abs(axis.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0), axis));
  vec3 w = cross(axis, u);
  // Columns turn the frame of the crystal into the one of the cluster.
  mat3 frame = mat3(u, w, axis);
  float size = vCutAxis.w;
  float len = vCutBase.w / size;
  cutGem(len);
  vec4 back = vec4(-vTurn.xyz, vTurn.w);
  vec3 p = ((vLocal - vCutBase.xyz) * frame) / size;
  vec3 eyeWay = rotate(-v, back) * frame;
  vec3 n = rotate(normal, back) * frame;
  float seed = vLook.x * 61.0 + vShade.y * 97.0;
  float along = clamp(p.z / len, 0.0, 1.0);

  // Growth lines run around the sides. They break up what a facet mirrors.
  float isSide = smoothstep(0.35, 0.1, abs(n.z));
  float steps = grain(vec2(p.z * 0.09 + seed, dot(n.xy, vec2(0.31, 0.77)) + p.x * 0.004)) - 0.5;
  // No facet is a perfect plane: that alone would look like a computer model of a crystal.
  vec3 skin = normalize(n + vec3(0.0, 0.0, steps * 0.11 * isSide) + ripple(p * 1.2 + seed) * 0.05);

  // Where two facets meet the edge is worn and catches the light, crisp at any distance.
  float pixel = fwidth(p.x) + fwidth(p.y) + fwidth(p.z);
  float edge = pixel > 0.12 ? 0.0 : smoothstep(0.007 + pixel, 0.001, rimAt(p)) * min(0.03 / max(pixel, 1e-4), 1.0);

  vec3 sigma = -log(clamp(mix(glowColor, tintColor, 0.5) * vec3(1.18, 0.72, 1.0), 0.04, 0.95));
  // Cloudy where it grew from the stone, clear at the tip.
  float milk = pow(1.0 - along, 2.5);
  sigma *= 0.46 + 0.8 * milk + 0.25 * vShade.y;

  float facing = max(dot(skin, -eyeWay), 0.0);
  float mirrorShare = 0.046 + 0.954 * pow(1.0 - facing, 5.0);
  vec3 ray = refract(eyeWay, skin, 1.0 / IOR);
  vec3 from = p;
  vec3 left = vec3(1.0 - mirrorShare);
  vec3 light = vec3(0.0);
  vec3 veils = vec3(0.0);
  // Small on the screen one facet is as good as three.
  int bounces = pixel > 0.075 ? 1 : pixel > 0.03 ? min(GEM_BOUNCES, 2) : GEM_BOUNCES;
  for (int i = 0; i < bounces; i++) {
    vec3 wall;
    float t = wayOut(from, ray, wall);
    if (i == 0 && pixel < 0.1) {
      // Healed cracks and clouds hang inside, and move against the surface as one flies past.
      for (int k = 0; k < 2; k++) {
        vec3 q = from + ray * t * (0.3 + 0.42 * float(k));
        float a = grain(q.xy * 0.13 + seed);
        float b = grain(q.yz * 0.11 - seed);
        float fine = grain(q.zx * 0.37 + seed);
        float cloud = smoothstep(0.75, 1.35, a + b * 0.7 + (fine - 0.5) * 0.5 + milk * 0.6);
        // Thin cracks shimmer in all colours, as oil does on water.
        vec3 shimmer = 0.6 + 0.4 * cos(vec3(0.0, 2.1, 4.2) + fine * 7.0 + dot(ray, vec3(5.0, 3.0, 4.0)));
        float crack = smoothstep(0.045, 0.0, abs(a - b)) * smoothstep(0.45, 0.7, fine);
        veils += exp(-sigma * t * 0.5) * (shimmer * crack * 0.55 + cloud * 0.32);
      }
    }
    left *= exp(-sigma * t);
    from += ray * t;
    // The far edges show through as bright lines, and the far facets are uneven as well.
    if (pixel < 0.06) light += left * smoothstep(0.05, 0.0, rimAt(from)) * tintColor * (0.12 + 0.05 * sunColor * lit);
    wall = normalize(wall + 0.075 * ripple(from * 1.9 - seed));
    vec3 out2 = refract(ray, -wall, IOR);
    float leaves = 0.0;
    if (dot(out2, out2) > 0.01) {
      leaves = 1.0 - (0.046 + 0.954 * pow(1.0 - max(dot(out2, wall), 0.0), 5.0));
      vec3 seen = rotate(frame * out2, vTurn);
      // Whatever looks back into the cluster meets its other crystals and not the sky.
      vec3 place = vCutBase.xyz + frame * (from * size);
      float inward = smoothstep(-0.1, 0.7, dot(frame * out2, -normalize(place)));
      vec3 others = glowColor * (0.05 + 0.1 * lit) + tintColor * 0.025;
      light += left * leaves * mix(surroundings(seen, lit, 0.5 + float(i)), others, inward);
    }
    left *= 1.0 - leaves;
    ray = reflect(ray, -wall);
  }
  light += left * glowColor * 0.14;

  vec3 outside = rotate(frame * skin, vTurn);
  float sunny = dot(outside, toSun);
  float open = 0.3 + 0.7 * along;
  vec3 haze2 = mix(tintColor, glowColor, 0.45);
  light += veils * haze2 * (sunColor * lit * (0.05 + 0.1 * max(sunny + 0.4, 0.0)) + 0.05) * open;
  light += burst * haze2 * (0.25 + 0.5 * milk);

  // The skin: a hard mirror, brightest at a flat angle.
  vec3 bounce = reflect(-v, outside);
  light += surroundings(bounce, 0.0, 0.7) * mirrorShare * open * 1.3;
  float flash = gloss(outside, v, toSun, 0.13) * smoothstep(-0.05, 0.1, dot(normal, toSun));
  light += sunColor * lit * min(flash * 0.12, 0.62) * open;
  light += edge * tintColor * (0.04 + sunColor * lit * (0.05 + 0.1 * max(sunny + 0.5, 0.0))) * open;

  // A little light of its own, from the root: these crystals sing.
  light += glowColor * milk * 0.16 * (0.85 + 0.15 * sin(time * 0.6 + vLook.x * 30.0));
  return light;
}
`;
