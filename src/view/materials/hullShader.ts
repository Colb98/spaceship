/**
 * GLSL of the hull material, injected into Babylon's PBR shader by `HullMaterial`.
 * Surface codes and vertex colours are described in docs/models.md; the codes are assigned in
 * art/scripts/shipkit.py.
 */

export const HULL_VERTEX_DEFINITIONS = /* glsl */ `
attribute vec4 hullMask;
#ifdef INSTANCES
attribute vec4 hullState;
#else
const vec4 hullState = vec4(0., 0., 1., 1.);
#endif
varying vec4 vHullMask;
varying vec4 vHullState;
varying vec3 vHullPosition;
`;

export const HULL_VERTEX_POSITION = /* glsl */ `
vHullMask = hullMask;
vHullState = hullState;
vHullPosition = position;
{
  // Heavy damage bends the structure a little. A smooth field, so plates stay together.
  float bend = hullState.x * hullState.x * 0.075 * hullLook.w;
  vec3 q = position * (1.35 / hullLook.w) + hullState.y * 17.;
  positionUpdated += bend * vec3(
    sin(q.y * 1.7 + q.z * 1.1), sin(q.x * 1.3 + q.z * 1.9 + 1.7), sin(q.x * 1.6 - q.y * 1.4 + 4.1));
}
`;

export const HULL_FRAGMENT_DEFINITIONS = /* glsl */ `
varying vec4 vHullMask;
varying vec4 vHullState;
varying vec3 vHullPosition;
uniform sampler2D hullPanelsNormal;
uniform sampler2D hullPanelsMask;
uniform sampler2D hullMachineryNormal;
uniform sampler2D hullAlienNormal;
uniform sampler2D hullDetail;
uniform sampler2D hullDecals;

// Written in main, read inside Babylon's own blocks.
float hullMetallic = 0.;
float hullRoughness = 1.;
float hullCoat = 0.;
float hullOcclusion = 1.;
vec3 hullCoatNormal = vec3(0., 1., 0.);
vec3 hullEmission = vec3(0.);

float hullHash(vec3 p) {
  p = fract(p * vec3(.1031, .1030, .0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float hullValueNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(
    mix(mix(hullHash(i), hullHash(i + vec3(1., 0., 0.)), f.x),
        mix(hullHash(i + vec3(0., 1., 0.)), hullHash(i + vec3(1., 1., 0.)), f.x), f.y),
    mix(mix(hullHash(i + vec3(0., 0., 1.)), hullHash(i + vec3(1., 0., 1.)), f.x),
        mix(hullHash(i + vec3(0., 1., 1.)), hullHash(i + vec3(1., 1., 1.)), f.x), f.y), f.z);
}
float hullFractal(vec3 p) {
  return hullValueNoise(p) * .55 + hullValueNoise(p * 2.13 + 5.2) * .29 + hullValueNoise(p * 4.41 + 9.7) * .16;
}

// Tangent frame from derivatives. Solved with the determinant, so it does not depend on the
// handedness of the axes or on the direction of screen y.
mat3 hullTangentFrame(vec3 n, vec3 p, vec2 uv) {
  vec3 dp1 = dFdx(p), dp2 = dFdy(p);
  vec2 d1 = dFdx(uv), d2 = dFdy(uv);
  float det = d1.x * d2.y - d2.x * d1.y;
  float s = det < 0. ? -1. : 1.;
  vec3 t = (dp1 * d2.y - dp2 * d1.y) * s;
  vec3 b = (dp2 * d1.x - dp1 * d2.x) * s;
  t -= n * dot(n, t);
  b -= n * dot(n, b);
  return mat3(t / max(length(t), 1e-12), b / max(length(b), 1e-12), n);
}
`;

export const HULL_FRAGMENT_SURFACE = /* glsl */ `
{
  float packed_ = floor(vHullMask.b * 255. + .5);
  float code = floor(packed_ / 16.);
  float plateTone = (packed_ - code * 16.) / 15.;
  bool isLight = vHullMask.a > .02;
  bool isDecal = !isLight && (code == 7. || code == 8. || code == 13.);
  float bakedOcclusion = mix(.16, 1., pow(vHullMask.r, .85));
  float edge = vHullMask.g;
  float damage = vHullState.x;

  vec2 uv = vMainUV1 * hullLook.z;
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  vec4 detail = textureGrad(hullDetail, uv * .78, dx * .78, dy * .78);
  vec3 position = vHullPosition / hullLook.w;

  vec3 base = vec3(.02);
  float metal = 0., rough = .5, coat = 0., cavity = 1., wearAmount = 1., grimeAmount = 1.;
  vec3 tangentNormal = vec3(0., 0., 1.);
  float glow = 0.;

  if (isLight) {
    // Switched off, a strip is dark glass.
    rough = .22;
    vec3 light = code < .5 ? hullStrip.rgb * hullStrip.a * vHullState.z
      : code < 1.5 ? hullEngine.rgb * hullEngine.a * vHullState.w
      : code < 2.5 ? hullLamp.rgb * hullLamp.a : hullSignal.rgb * hullSignal.a;
    // The hottest gas burns out to white.
    if (code == 1.) light = mix(light * .55, vec3(dot(light, vec3(.45))) + light * .75, vHullMask.a * vHullMask.a);
    glow = vHullMask.a;
    if (damage > .25 && code != 1.) {
      float part = floor(dot(position, vec3(1.7, 2.3, .9)) + vHullState.y * 9.);
      float beat = hullHash(vec3(part, floor(hullLook2.x * 14. + part * 3.7), 3.));
      float dead = step(hullHash(vec3(part, 7., 1.)), (damage - .45) * 1.35);
      glow *= mix(beat > damage * .85 ? 1. : .06, .0, dead);
    }
    hullEmission = light * glow;
    surfaceAlbedo = vec3(.015);
  } else if (isDecal) {
    // The models store decal coordinates enlarged 16 times, for precision.
    vec2 at = vMainUV1 / 16.;
    vec2 sheet = textureGrad(hullDecals, at, dFdx(at), dFdy(at)).rg;
    // Chipped lettering: the paint under it shows through.
    float chip = smoothstep(.80, .90, detail.b + damage * .35);
    if (sheet.r * (1. - chip) < .5) discard;
    base = code == 7. ? vec3(.72, .72, .69) : code == 8. ? hullMarking.rgb : hullAccent.rgb;
    rough = .48;
    coat = .35;
    wearAmount = 0.;
  } else {
    if (code == 9. || code == 10.) {
      // Alien shell: overlapping plates with a colour that shifts with the angle.
      vec4 plates = textureGrad(hullAlienNormal, uv * .3, dx * .3, dy * .3);
      tangentNormal.xy = (plates.xy * 2. - 1.) * .62;
      tangentNormal.z = sqrt(max(1. - dot(tangentNormal.xy, tangentNormal.xy), .05));
      cavity = plates.b;
      float grain = detail.g - .5;
      if (code == 9.) {
        base = hullShell.rgb * (.55 + .9 * plateTone) * mix(.25, 1., cavity);
        metal = .8;
        rough = .27 + .26 * detail.b + grain * .12;
        coat = .5;
      } else {
        base = hullShell.rgb * vec3(1.25, .55, .75) * mix(.12, .75, cavity);
        metal = .1;
        rough = .46 + grain * .2;
        coat = .8;
      }
      // Something alive glows in the deepest seams, slowly, a few of them at a time.
      float awake = smoothstep(.52, .74, hullValueNoise(position * .9 + 3.));
      float vein = smoothstep(.27, .12, cavity) * awake * (.75 + .25 * sin(hullLook2.x * 1.7 + position.z * 2.));
      hullEmission = hullStrip.rgb * hullStrip.a * vHullState.z * vein * .22 * hullShell.a;
      wearAmount = 0.;
      grimeAmount = 0.;
    } else if (code == 3.) {
      vec4 parts = textureGrad(hullMachineryNormal, uv * .39, dx * .39, dy * .39);
      tangentNormal.xy = parts.xy * 2. - 1.;
      cavity = parts.b;
      base = vec3(.21, .215, .225) * (.55 + .6 * hullHash(floor(vec3(uv * 5.1, 1.))));
      metal = .9;
      rough = .42 + .25 * detail.b;
      grimeAmount = .8;
      wearAmount = .6;
    } else {
      vec4 panel = textureGrad(hullPanelsNormal, uv * .125, dx * .125, dy * .125);
      vec4 mask = textureGrad(hullPanelsMask, uv * .125, dx * .125, dy * .125);
      float lines = code == 6. ? .35 : code == 5. || code == 11. ? 0. : 1.;
      tangentNormal.xy = (panel.xy * 2. - 1.) * lines;
      cavity = mix(1., panel.b, lines);
      float shade = 1. + (mask.r - .5) * .26 * lines + (plateTone - .5) * .26;
      float grain = detail.g - .5;
      if (code == 0.) {
        base = vec3(.52, .515, .50) * shade;
        metal = 1.;
        rough = .34 + grain * .28 + (mask.b - .5) * .16;
        wearAmount = .3;
      } else if (code == 1. || code == 2. || code == 4.) {
        vec4 paint = code == 1. ? hullPrimary : code == 2. ? hullSecondary : hullAccent;
        base = paint.rgb * shade;
        metal = paint.a;
        rough = .47 + (mask.b - .5) * .20 + grain * .10;
        coat = .8;
      } else if (code == 6.) {
        // Heat-tinted nozzle alloy: straw, purple and blue bands.
        float heat = clamp(plateTone * .8 + (detail.b - .5) * .7 + .18, 0., 1.);
        base = mix(vec3(.36, .32, .28), mix(vec3(.40, .25, .15), vec3(.20, .21, .33), smoothstep(.35, .85, heat)),
          smoothstep(.1, .5, heat));
        metal = 1.;
        rough = .36 + grain * .35;
        wearAmount = .4;
      } else if (code == 11.) {
        base = vec3(.012, .016, .022);
        rough = .05;
        coat = 1.;
        wearAmount = 0.;
        grimeAmount = 0.;
      } else if (code == 12.) {
        base = vec3(.83, .52, .20) * shade;
        metal = 1.;
        rough = .30 + .2 * detail.b;
        tangentNormal.xy += (detail.bg - .5) * .5;
        wearAmount = 0.;
      } else {
        base = vec3(.022, .023, .026);
        rough = .62 + grain * .2;
        wearAmount = .25;
      }
      // Dirt settles in gaps and corners and trails aft of them.
      float dirt = clamp(mask.g * .85 + (1. - bakedOcclusion) * .55, 0., 1.) * hullLook.y * grimeAmount * lines;
      base = mix(base, base * vec3(.36, .33, .30) + vec3(.006, .005, .004), dirt * .75);
      rough = mix(rough, .78, dirt * .6);
      coat *= 1. - dirt * .8;
    }
    base *= mix(.42, 1., cavity);
  }

  // Worn edges: paint chips off bevels in patches, so that some edges stay whole.
  if (wearAmount > 0. && !isLight) {
    float gap = smoothstep(.9, .35, cavity);
    float patches = textureGrad(hullDetail, uv * .11 + .37, dx * .11, dy * .11).b;
    float worn = smoothstep(.60, .70, edge * .34 + gap * .05 + (detail.b - .5) * .55 + (patches - .5) * .75
      + hullLook.x * .32 + .02) * smoothstep(.02, .3, edge + gap * .25);
    float scratch = smoothstep(.45, .9, detail.r) * hullLook.x * (.25 + damage);
    worn = clamp(max(worn, scratch) * wearAmount, 0., 1.);
    base = mix(base, vec3(.36, .355, .345), worn);
    metal = mix(metal, 1., worn);
    rough = mix(rough, .42 + .2 * detail.g, worn);
    coat *= 1. - worn;
  }

  float burn = 0.;
  if (damage > .004 && !isLight) {
    vec3 seeded = position + vHullState.y * vec3(31.7, 17.3, 23.9);
    float broad = hullFractal(seeded * .95);
    float fine = hullFractal(seeded * 4.3);
    // Hits gather in a few places, so that some of the ship keeps its paint.
    float zone = hullValueNoise(seeded * .47 + 2.3);
    float field = broad * .42 + fine * .22 + zone * .36;

    // Gouges: long scratches down to the metal, first sign of a hit.
    vec3 along = vec3(seeded.x * 9. + seeded.z * 1.1, seeded.y * 9. - seeded.z * .8, seeded.z * .75);
    float gouge = smoothstep(.80 - damage * .10, .84 - damage * .10, hullValueNoise(along * 1.6))
      * smoothstep(.42, .60, zone + damage * .12);
    // Soot, with a ring of blistered paint around it.
    float limit = mix(.80, .28, pow(damage, .85));
    burn = smoothstep(limit, limit + .24, field);
    float ring = smoothstep(limit - .05, limit, field) * (1. - smoothstep(limit, limit + .08, field));
    float bare = clamp(gouge * (1. - burn * .7) + ring * .75, 0., 1.);
    base = mix(base, vec3(.42, .40, .37), bare);
    metal = mix(metal, 1., bare);
    rough = mix(rough, .42, bare);
    base = mix(base, vec3(.012, .011, .010) + base * .06, burn * .94);
    metal = mix(metal, .15, burn);
    rough = mix(rough, .86, burn);
    coat *= (1. - burn) * (1. - bare);
    tangentNormal.xy += (vec2(fine, hullValueNoise(seeded * 9.1)) - .5) * burn * .9;

    // Holes burnt through the plates. The machinery behind them stays and glows.
    float depth = hullFractal(seeded * 1.45 + 11.) * .8 + fine * .2;
    float hole = mix(.86, .60, smoothstep(.42, 1., damage));
    if (damage > .42) {
      if (code == 3.) {
        float ember = smoothstep(hole, hole + .12, depth) * smoothstep(.95, .3, cavity)
          * smoothstep(.35, .6, hullValueNoise(seeded * 2.7 + 3.));
        hullEmission += vec3(1., .16, .02) * ember * 1.3 * (.6 + .4 * sin(hullLook2.x * 5. + broad * 40.));
      } else {
        if (depth > hole && !isDecal) discard;
        if (depth > hole - .02 && isDecal) discard;
        float rim = smoothstep(hole - .022, hole, depth);
        // Only parts of the edge are still hot, the rest has cooled.
        float hot = smoothstep(.40, .62, hullValueNoise(seeded * 2.7 + 3.));
        float pulse = (.75 + .25 * sin(hullLook2.x * 3.1 + broad * 50.)) * (.04 + hot);
        hullEmission += mix(vec3(.9, .07, .005), vec3(1., .42, .08), rim) * rim * rim * 7. * pulse * hullLook2.y;
      }
    }
  }

  mat3 frame = hullTangentFrame(normalW, vPositionW, uv);
  hullCoatNormal = normalize(frame * vec3(tangentNormal.xy * .75, 1.));
  normalW = normalize(frame * vec3(tangentNormal.xy, max(tangentNormal.z, .2)));

  if (code == 9. && !isLight) {
    // Beetle shell: teal seen straight on, violet towards the edges, a warm rim at the very end.
    float facing = clamp(dot(normalW, viewDirectionW), 0., 1.);
    float shift = clamp(facing + (hullValueNoise(position * .7) - .5) * .5 + (plateTone - .5) * .3, 0., 1.);
    vec3 film = mix(vec3(.26, .07, .50), vec3(.025, .13, .19), smoothstep(.25, .85, shift));
    film += vec3(.42, .16, .20) * pow(1. - facing, 4.);
    base = mix(base, film * mix(.3, 1., cavity), .6 * (1. - burn));
  }

  if (!isLight) surfaceAlbedo = base;
  hullMetallic = metal;
  hullRoughness = clamp(rough, .04, 1.);
  hullCoat = coat;
  hullOcclusion = bakedOcclusion * mix(.45, 1., cavity);
}
`;

export const GLASS_FRAGMENT_DEFINITIONS = /* glsl */ `
varying vec4 vHullMask;
varying vec4 vHullState;
varying vec3 vHullPosition;
float glassRoughness = 0.;
vec2 glassHash(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}
// Distance to the border between the two nearest cells: a net of cracks.
float glassCracks(vec2 x) {
  vec2 n = floor(x), f = fract(x);
  float first = 8., second = 8.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 r = g + glassHash(n + g) - f;
    float d = dot(r, r);
    if (d < first) { second = first; first = d; } else if (d < second) second = d;
  }
  return sqrt(second) - sqrt(first);
}
`;

export const GLASS_FRAGMENT_SURFACE = /* glsl */ `
{
  float damage = vHullState.x;
  if (damage > .02) {
    // Impact points on the canopy; cracks run out from them and get denser near them.
    vec2 p = vec2(vHullPosition.z, atan(vHullPosition.x, vHullPosition.y + .55) * .8);
    float white = 0., pits = 0.;
    for (int i = 0; i < 3; i++) {
      float share = clamp(damage * 3.2 - float(i) * .8, 0., 1.);
      if (share <= 0.) break;
      vec2 at = (glassHash(vec2(float(i) + 1.7, vHullState.y * 13.)) - .5) * vec2(2.3, 1.1);
      vec2 d = p - at;
      float r = length(d), reach = share * 1.25;
      float angle = atan(d.y, d.x);
      vec2 web = vec2(angle * 2.4, log(r + .03) * 2.6) + float(i) * 7.;
      float line = 1. - smoothstep(.0, .035 + fwidth(web.y) * .5, glassCracks(web));
      white = max(white, line * smoothstep(reach, reach * .35, r));
      pits = max(pits, smoothstep(.09 * share, .02, r));
    }
    float frost = clamp(white + pits, 0., 1.);
    surfaceAlbedo = mix(surfaceAlbedo, vec3(.75, .82, .86), frost);
    alpha = mix(alpha, .95, frost);
    glassRoughness = frost * .6;
    normalW = normalize(normalW + (vec3(glassHash(floor(p * 7.)), .5) - .5) * .25 * smoothstep(.3, 1., damage));
  }
}
`;
