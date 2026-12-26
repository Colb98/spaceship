import { FRACTAL_PERIOD, NOISE_PERIOD } from './hullNoise';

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
// How much this part wants to be shot: 1 open and golden, -1 covered and dull, 0 neither.
varying float vHullLure;
`;

export const HULL_VERTEX_POSITION = /* glsl */ `
vHullMask = hullMask;
vHullState = hullState;
// The random seed is the fraction, see \`ModelPart.setLure\`.
vHullState.y = fract(hullState.y);
{
  float steps = floor(hullState.y);
  vHullLure = (steps < 15.5 ? steps : 15. - steps) / 15.;
}
vHullPosition = position;
{
  // Heavy damage bends the structure a little. A smooth field, so plates stay together.
  float bend = hullState.x * hullState.x * 0.075 * hullLook.w;
  vec3 q = position * (1.35 / hullLook.w) + vHullState.y * 17.;
  positionUpdated += bend * vec3(
    sin(q.y * 1.7 + q.z * 1.1), sin(q.x * 1.3 + q.z * 1.9 + 1.7), sin(q.x * 1.6 - q.y * 1.4 + 4.1));
}
`;

export const HULL_FRAGMENT_DEFINITIONS = /* glsl */ `
varying vec4 vHullMask;
varying vec4 vHullState;
varying vec3 vHullPosition;
varying float vHullLure;
// The one colour for what can be shot, as in the marks and in the HUD.
const vec3 HULL_GOLD = vec3(1., .56, .13);
uniform sampler2D hullPanelsNormal;
uniform sampler2D hullPanelsMask;
uniform sampler2D hullMachineryNormal;
uniform sampler2D hullAlienNormal;
uniform sampler2D hullDetail;
uniform sampler2D hullDecals;
uniform highp sampler3D hullNoise;

// Written in main, read inside Babylon's own blocks.
float hullMetallic = 0.;
float hullRoughness = 1.;
float hullCoat = 0.;
float hullOcclusion = 1.;
vec3 hullCoatNormal = vec3(0., 1., 0.);
vec3 hullEmission = vec3(0.);
float hullCloakSeam = 0.;

float hullHash(vec3 p) {
  p = fract(p * vec3(.1031, .1030, .0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float hullValueNoise(vec3 p) {
  return textureLod(hullNoise, p / ${NOISE_PERIOD.toFixed(1)}, 0.).r;
}
float hullFractal(vec3 p) {
  return textureLod(hullNoise, p / ${FRACTAL_PERIOD.toFixed(1)}, 0.).g;
}

// Large machines stretch the textures over many metres. Close to them the same textures return at
// a finer scale, turned so that nobody sees the repetition. The share fades out where a pixel
// covers so much of a tile that nothing but noise would be left of its pattern.
float hullFineShare(vec2 dx, vec2 dy) {
  return 1. - smoothstep(.012, .045, sqrt(max(dot(dx, dx), dot(dy, dy))));
}
const mat2 HULL_FINE_TURN = mat2(.809, .588, -.588, .809);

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
  // A negative engine level means cloaked: the hull dissolves into flakes with a bright seam.
  float cloak = clamp(-vHullState.w, 0., .985);
  if (cloak > .001) {
    float flake = fract(sin(dot(floor(vHullPosition * 3.), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
    float veil = mix(flake, dither, .45) - cloak;
    if (veil < 0.) discard;
    hullCloakSeam = smoothstep(.09, 0., veil) * (1. - cloak * .75);
  }
  float damage = vHullState.x;

  vec2 uv = vMainUV1 * hullLook.z;
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  vec4 detail = textureGrad(hullDetail, uv * .78, dx * .78, dy * .78);
  vec3 position = vHullPosition / hullLook.w;
  // Finer copies for machines whose textures are stretched, see hullFineShare.
  float fineSteps = clamp((hullLook.w - 1.6) / 2.4, 0., 1.);
  vec2 fineUv = HULL_FINE_TURN * uv, fineDx = HULL_FINE_TURN * dx, fineDy = HULL_FINE_TURN * dy;
  if (fineSteps > 0.) {
    float share = hullFineShare(fineDx * 4.3, fineDy * 4.3) * fineSteps;
    if (share > .004) {
      vec4 finer = textureGrad(hullDetail, fineUv * 4.3, fineDx * 4.3, fineDy * 4.3);
      detail = mix(detail, clamp(detail + (finer - .5) * .9, 0., 1.), share);
    }
  }

  vec3 base = vec3(.02);
  float metal = 0., rough = .5, coat = 0., cavity = 1., wearAmount = 1., grimeAmount = 1.;
  vec3 tangentNormal = vec3(0., 0., 1.);
  float glow = 0.;

  // A part that lies open shines in gold and beats, one that is still covered hardly shines.
  float lure = clamp(vHullLure, 0., 1.);
  float dull = clamp(-vHullLure, 0., 1.);
  float lureBeat = .78 + .22 * sin(hullLook2.x * 4.6);
  float stripLevel = mix(vHullState.z, max(vHullState.z, 1.) * lureBeat, lure);
  vec4 strip = mix(hullStrip, vec4(HULL_GOLD, max(hullStrip.a, 7.)), lure);

  if (isLight) {
    // Switched off, a strip is dark glass.
    rough = .22;
    vec3 light = code < .5 ? strip.rgb * strip.a * stripLevel
      : code < 1.5 ? mix(hullEngine.rgb, HULL_GOLD, lure * .85) * hullEngine.a * max(vHullState.w, 0.)
      : code < 2.5 ? mix(hullLamp.rgb, HULL_GOLD, lure) * hullLamp.a
      : code < 3.5 ? hullSignal.rgb * hullSignal.a : vec3(0.);
    light *= 1. - .74 * dull;
    // Signal lamps flash, each ship and station in its own rhythm.
    if (code == 3.) light *= .06 + .94 * smoothstep(.55, .8, sin(hullLook2.x * 3.4 + vHullState.y * 40.));
    // The hottest gas burns out to white.
    if (code == 1.) light = mix(light * .55, vec3(dot(light, vec3(.45))) + light * .75, vHullMask.a * vHullMask.a);
    glow = vHullMask.a;
    if (code == 4.) {
      // Heart: living plasma in a dark membrane, brighter with every beat.
      float t = hullLook2.x;
      float beat = pow(.5 + .5 * sin(t * 2.6), 6.) + .55 * pow(.5 + .5 * sin(t * 2.6 - .9), 10.);
      vec3 q = position * 1.7;
      float swirl = hullFractal(q + vec3(0., t * .22, t * .13));
      float thread = 1. - abs(2. * hullFractal(q * 1.3 + swirl * 2.4 + vec3(t * .16, 0., 7.)) - 1.);
      float fire = smoothstep(.70, 1., thread);
      float facing = clamp(dot(normalW, viewDirectionW), 0., 1.);
      light = strip.rgb * strip.a * stripLevel * (.04 + .12 * swirl * swirl + fire * (.34 + .55 * beat)) * (.35 + .65 * facing)
        + mix(vec3(1., .72, .9), vec3(1., .8, .45), lure) * strip.a * stripLevel * fire * fire * (.05 + .28 * beat);
      // Behind its cover the fire is banked: a few threads, and no beat that calls for a shot.
      light = mix(light, strip.rgb * strip.a * stripLevel * (.015 + .05 * swirl * swirl) * facing, dull);
      // A dying heart loses its fire in patches and ends as a burnt husk.
      light *= mix(1., smoothstep(.35, .75, swirl + .25 * beat) * .5, smoothstep(.3, .7, damage))
        * (1. - .97 * smoothstep(.7, 1., damage));
      tangentNormal.xy = vec2(swirl - .5, thread - .5) * .8;
    } else if (damage > .25 && code != 1.) {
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
    if (code == 9. || code == 10. || code == 14.) {
      // Alien shell: overlapping plates with a colour that shifts with the angle.
      vec4 plates = textureGrad(hullAlienNormal, uv * .3, dx * .3, dy * .3);
      // Capital ships show their form in the armour plates, so the grain steps back.
      tangentNormal.xy = (plates.xy * 2. - 1.) * mix(.62, .34, clamp((hullLook.w - 1.) / 5., 0., 1.));
      tangentNormal.z = sqrt(max(1. - dot(tangentNormal.xy, tangentNormal.xy), .05));
      cavity = plates.b;
      // Skin between the wrinkles: the same pattern, small, and once more for the nearest look.
      if (fineSteps > 0.) {
        for (int i = 0; i < 2; i++) {
          float size = i == 0 ? 1.55 : 7.3;
          float share = hullFineShare(fineDx * size, fineDy * size) * fineSteps;
          if (share < .004) break;
          vec4 skin = textureGrad(hullAlienNormal, fineUv * size + float(i) * .37, fineDx * size, fineDy * size);
          tangentNormal.xy += (skin.xy * 2. - 1.) * (i == 0 ? .42 : .30) * share;
          cavity *= mix(1., .45 + .55 * skin.b, share * (i == 0 ? .75 : .5));
        }
      }
      float grain = detail.g - .5;
      if (code == 9.) {
        base = hullShell.rgb * (.55 + .9 * plateTone) * mix(.25, 1., cavity);
        metal = .8;
        rough = .27 + .26 * detail.b + grain * .12;
        coat = .5;
      } else if (code == 14.) {
        // Horn: ribs, claws and teeth, paler than the shell and worn smooth.
        cavity = mix(1., cavity, .45);
        tangentNormal.xy *= .55;
        base = vec3(.175, .150, .185) * (.55 + .8 * plateTone) * mix(.5, 1., cavity) * (.7 + .6 * detail.g);
        metal = .12;
        rough = .40 + .22 * detail.b + grain * .1;
        coat = .35;
      } else {
        base = hullShell.rgb * vec3(1.25, .55, .75) * mix(.12, .75, cavity);
        metal = .1;
        rough = .46 + grain * .2;
        coat = .8;
      }
      // Something alive glows in the deepest seams, slowly, a few of them at a time.
      float awake = smoothstep(.52, .74, hullValueNoise(position * .9 + 3.));
      float vein = smoothstep(.27, .12, cavity) * awake * step(code, 13.) * (.75 + .25 * sin(hullLook2.x * 1.7 + position.z * 2.));
      hullEmission = strip.rgb * strip.a * stripLevel * vein * .22 * hullShell.a;
      // Baked light of the glowing parts around, see _bake_spill in art/scripts/shipkit.py.
      vec3 skin = code == 9. ? vec3(.17, .15, .22) : code == 14. ? vec3(.34, .31, .33) : vec3(.36, .20, .26);
      hullEmission += strip.rgb * strip.a * stripLevel * edge * edge * skin * (.35 + .65 * cavity) * (1. - .7 * lure)
        * (.12 + .88 * bakedOcclusion)
        * (.75 + .5 * detail.b);
      wearAmount = 0.;
      grimeAmount = 0.;
    } else if (code == 3.) {
      vec4 parts = textureGrad(hullMachineryNormal, uv * .39, dx * .39, dy * .39);
      tangentNormal.xy = parts.xy * 2. - 1.;
      cavity = parts.b;
      if (fineSteps > 0.) {
        float share = hullFineShare(fineDx * 1.7, fineDy * 1.7) * fineSteps;
        if (share > .004) {
          vec2 at = uv.yx * 1.7 + .31;
          vec4 small = textureGrad(hullMachineryNormal, at, dx.yx * 1.7, dy.yx * 1.7);
          tangentNormal.xy += (small.yx * 2. - 1.) * .55 * share;
          cavity *= mix(1., small.b, share * .7);
        }
      }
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
      if (fineSteps > 0. && lines > 0.) {
        // Each large plate is made of smaller ones, with seams and rivets of their own.
        float share = hullFineShare(dx * .61, dy * .61) * fineSteps * lines;
        if (share > .004) {
          vec2 at = uv.yx * .61 + .17;
          vec4 small = textureGrad(hullPanelsNormal, at, dx.yx * .61, dy.yx * .61);
          vec4 tint = textureGrad(hullPanelsMask, at, dx.yx * .61, dy.yx * .61);
          tangentNormal.xy += (small.yx * 2. - 1.) * .6 * share;
          cavity *= mix(1., small.b, share * .65);
          mask = mix(mask, mix(mask, tint, .4), share);
        }
      }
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
    float zone = hullValueNoise(seeded * .31 + 2.3);
    float streaks = hullFractal(vec3(seeded.xy * 6.5, seeded.z * .55));

    // Gouges: long scratches down to the metal, first sign of a hit.
    vec3 along = vec3(seeded.x * 9. + seeded.z * 1.1, seeded.y * 9. - seeded.z * .8, seeded.z * .75);
    float bare = smoothstep(.80 - damage * .10, .84 - damage * .10, hullValueNoise(along * 1.6))
      * smoothstep(.42, .60, zone + damage * .12);

    // Hits: one per cell of a grid, each with its own moment to appear. A round burn with a
    // ring of blistered paint, and soot that the air stream drags away from the nose.
    const vec3 CELL = vec3(1.05, .5, 2.2);
    vec3 q = seeded / CELL;
    vec3 first = floor(q - vec3(.5, 1., .2));
    float hole = 10.;
#ifdef HULL_WEATHERED
    // Old wrecks fill the whole screen: broad patches of soot instead of single hits.
    burn = smoothstep(.56, .70, broad + (streaks - .5) * .3 + damage * .12) * .85;
    bare = max(bare, smoothstep(.10, .02, abs(broad - .54)) * step(.5, fine) * .8);
#else
    for (int i = 0; i < 12; i++) {
      vec3 cell = first + vec3(float(i & 1), float(i / 4), float((i >> 1) & 1));
      float moment = hullHash(cell + 23.1) * .42 + (.64 - zone) * 1.15 - .16;
      float grown = clamp((damage - moment) / .22, 0., 1.);
      if (grown <= 0.) continue;
      vec3 pick = vec3(hullHash(cell + 1.7), hullHash(cell + 5.3), hullHash(cell + 11.9));
      vec3 v = seeded - (cell + .15 + pick * .7) * CELL;
      float size = mix(.17, .46, pick.y * pick.y) * (.55 + .45 * grown) * (.85 + .4 * damage);
      float d = length(v) * (1. + (fine - .5) * .9);
      float aft = max(-v.z, 0.) + max(v.z, 0.) * 5.;
      float reach = min(size * (5. + 6. * pick.x), 1.9) * (.4 + .6 * grown);
      float width = min(size * (.9 + .8 * aft / reach), .42);
      float trail = (1. - smoothstep(width * .3, width * 1.2, length(v.xy))) * (1. - smoothstep(reach * .1, reach, aft));
      burn = max(burn, 1. - smoothstep(size * .7, size * 1.35, d));
      burn = max(burn, trail * smoothstep(.28, .62, streaks + trail * .18) * .9);
      bare = max(bare, (1. - smoothstep(.10, .26, abs(d / size - 1.3))) * step(.42, broad) * grown * .8);
      hole = min(hole, (d - size * .72 * smoothstep(.40, .75, damage) * step(.25, pick.z)) / size);
    }
#endif
    // At the end whole plates burn away.
    float depth = hullFractal(seeded * 1.1 + 11.) * .8 + fine * .2;
    float gone = mix(.95, .60, smoothstep(.70, 1., damage));
    hole = min(hole, (gone - depth) * 5.);
    burn = max(burn, smoothstep(.55, .1, hole) * step(.4, damage));

    bare = clamp(bare * (1. - burn * .8), 0., 1.);
    base = mix(base, vec3(.42, .40, .37), bare);
    metal = mix(metal, 1., bare);
    rough = mix(rough, .42, bare);
    // Smoke film, drawn out along the ship where the hits gather.
    float film = smoothstep(.36, .70, zone + (streaks - .5) * .9 + damage * .16) * min(damage * 1.6, 1.);
    base *= 1. - film * .72;
    coat *= 1. - film * .7;
    base = mix(base, vec3(.012, .011, .010) + base * .06, burn * .94);
    metal = mix(metal, .15, burn);
    rough = mix(rough, .86, burn);
    coat *= (1. - burn) * (1. - bare);
    tangentNormal.xy += (vec2(fine, hullValueNoise(seeded * 9.1)) - .5) * burn * .9;

    // Holes go through the plates. The machinery behind them stays and glows.
    if (damage > .40) {
      // Only parts of an edge are still hot, the rest has cooled.
      float hot = smoothstep(.40, .62, hullValueNoise(seeded * 2.7 + 3.));
      if (code == 3.) {
        float ember = smoothstep(.05, -.5, hole) * smoothstep(.95, .3, cavity) * hot;
        hullEmission += vec3(1., .16, .02) * ember * 1.5 * (.6 + .4 * sin(hullLook2.x * 5. + broad * 40.));
      } else {
        if (hole < (isDecal ? .12 : 0.)) discard;
        float rim = smoothstep(.13, 0., hole);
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

  if (!isLight) {
    surfaceAlbedo = base;
    // Its outline catches the same light, so that parts without a lamp of their own stand out.
    float rimLight = pow(1. - clamp(dot(normalW, viewDirectionW), 0., 1.), 3.);
    hullEmission += HULL_GOLD * lure * lureBeat * (.02 + .6 * rimLight) * (1. - burn);
  }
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
// Share of a pixel that a line of half width w at distance d covers. Lines thinner than a
// pixel get fainter, not wider, so a web of them never closes to white.
float glassLine(float d, float w, float pixel) {
  float edge = max(pixel, 1e-4) * .75;
  return smoothstep(w + edge, max(w - edge, 0.), d) * min(1., 2. * w / max(pixel, 1e-4));
}
// Splinters: x is the distance to the nearest border between cells, yz the id of the cell.
vec3 glassCells(vec2 x) {
  vec2 n = floor(x), f = fract(x);
  float first = 8., second = 8.;
  vec2 id = n;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 r = g + glassHash(n + g) - f;
    float d = dot(r, r);
    if (d < first) { second = first; first = d; id = n + g; } else if (d < second) second = d;
  }
  return vec3(sqrt(second) - sqrt(first), id);
}
`;

export const GLASS_FRAGMENT_SURFACE = /* glsl */ `
{
  float damage = vHullState.x;
  if (damage > .02) {
    // Metres along the canopy and around it.
    vec2 p = vec2(vHullPosition.z, atan(vHullPosition.x, vHullPosition.y + .55) * .8);
    float pixel = max(length(dFdx(p)), length(dFdy(p)));
    // atan jumps under the canopy, where no glass is.
    pixel = min(pixel, .2);
    float white = 0.;
    for (int i = 0; i < 4; i++) {
      float share = clamp(damage * 3.7 - float(i) * .95, 0., 1.);
      if (share <= 0.) break;
      float k = float(i) * 3.1 + vHullState.y * 13.;
      vec2 at = (glassHash(vec2(k, k + 1.7)) - .5) * vec2(2.2, 1.3);
      vec2 v = p - at;
      float r = length(v);
      // A few long cracks that run out from the hit, kinked on the way.
      float kink = (glassHash(vec2(floor(r * 7.), k)).x - .5) * .22 + (glassHash(vec2(floor(r * 19.), k)).x - .5) * .07;
      float turn = atan(v.y, v.x) + kink;
      float spokes = 7.;
      float s = turn / 6.28318 * spokes;
      float spoke = mod(floor(s + .5), spokes);
      float reach = (.25 + .75 * share) * (.35 + .75 * glassHash(vec2(spoke, k + 5.)).x);
      float away = abs(s - floor(s + .5)) * 6.28318 / spokes * r;
      float taper = 1. - smoothstep(reach * .5, reach, r);
      white = max(white, glassLine(away, .013 * taper + .002, pixel) * step(.001, taper));
      // Short arcs between them, close to the hit.
      float sector = mod(floor(s), spokes);
      for (int j = 0; j < 2; j++) {
        vec2 dice = glassHash(vec2(sector + float(j) * 9., k + 8.));
        float arc = reach * (.18 + .30 * float(j) + .2 * dice.x);
        white = max(white, glassLine(abs(r - arc), .007, pixel) * step(.45, dice.y) * share);
      }
      white = max(white, smoothstep(.055, .02, r) * share);
    }
    // Close to the end the panes craze over, and pieces fall out.
    float craze = smoothstep(.62, 1., damage);
    if (craze > 0.) {
      vec3 cell = glassCells(p * 5.5);
      float fallen = glassHash(cell.yz + 3.3).x + (glassHash(floor(cell.yz * .34)).y - .5) * .7;
      if (fallen < craze * .52 - .1) discard;
      white = max(white, glassLine(cell.x / 5.5 * .7, .006, pixel) * craze);
    }
    surfaceAlbedo = mix(surfaceAlbedo, vec3(.62, .70, .75), white);
    alpha = mix(alpha, .95, white);
    glassRoughness = white * .55;
    normalW = normalize(normalW + (vec3(glassHash(floor(p * 7.)), .5) - .5) * .16 * smoothstep(.3, 1., damage));
  }
}
`;
