/** Lights in the tunnel that reach the wall at the same time; the last one is the ship. */
export const FLESH_LIGHTS = 9;

/**
 * Living tissue. The wall is a tube whose rings swell in slow waves; valves are thick discs of
 * muscle around the free opening. `flow` holds metres along the tunnel, turn from 0 to 1, base
 * radius and layer: 0 is the inside, 1 the skin on the outside.
 */
export const FLESH_VERTEX = `
precision highp float;
precision highp sampler3D;
attribute vec3 position;
attribute vec3 normal;
attribute vec4 flow;
attribute vec3 tangentWay;
uniform mat4 world;
uniform mat4 viewProjection;
uniform sampler3D volume;
uniform float time;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vWay;
varying vec4 vFlow;
varying float vLift;

/** Metres the wall stands back from its base radius. Never far inside it. */
float lift(float along, float turn, float layer) {
  float a = turn * 6.2831853;
  // Gristle rings every 26 m, uneven around the tunnel.
  float ring = pow(0.5 + 0.5 * cos(along * 0.2416 + 0.7 * sin(a * 2.0 + along * 0.03)), 5.0);
  vec3 q = vec3(cos(a) * 0.32, sin(a) * 0.32, along / 210.0);
  float folds = textureLod(volume, q, 0.0).r - 0.5;
  float small = textureLod(volume, q * 3.1 + 0.3, 0.0).g;
  float wave = sin(along * 0.035 - time * 0.9) * 0.9 + sin(time * 1.7 + along * 0.012) * 0.5;
  float inner = 8.0 - ring * 6.0 + folds * 13.0 - small * 3.0 + wave * 1.4;
  // The skin is seen from afar: broad humps and the rings, no small detail.
  float humps = textureLod(volume, q * 0.31 + 0.6, 0.0).r - 0.5;
  // Boils and folds of hide, a tenth of the size of the humps.
  float boils = textureLod(volume, q * 1.7 + 0.13, 0.0).a;
  float outer = ring * 6.0 + humps * 46.0 + folds * 9.0 + smoothstep(0.1, 0.8, boils) * 6.5;
  // The lips between inside and skin are drawn together in deep creases.
  float lip = 4.0 * layer * (1.0 - layer);
  float crease = abs(sin(a * 21.0 + folds * 9.0)) * 0.7 + abs(sin(a * 9.0 - folds * 6.0)) * 0.5;
  return mix(inner, outer, layer) + lip * (crease * 5.0 - 4.0);
}

void main() {
  vec3 out_ = normal * mix(1.0, 1.0, flow.w);
  vec3 across = cross(tangentWay, normal);
  float here = lift(flow.x, flow.y, flow.w);
  // Slopes along the tunnel and around it give the normal of the moved wall.
  float along = (lift(flow.x + 1.5, flow.y, flow.w) - here) / 1.5;
  float step_ = 0.004;
  float around = (lift(flow.x, flow.y + step_, flow.w) - here) / (step_ * 6.2831853 * flow.z);
  vec3 p = position + out_ * here;
  vec3 n = normalize(out_ - tangentWay * along - across * around);
  if (flow.w < 0.5) n = -n;
  vWorld = (world * vec4(p, 1.0)).xyz;
  vNormal = mat3(world) * n;
  vWay = mat3(world) * tangentWay;
  vFlow = flow;
  vLift = here;
  gl_Position = viewProjection * vec4(vWorld, 1.0);
}`;

/** The same surface code for a valve: `position` holds share of the reach, turn and side. */
export const VALVE_VERTEX = `
precision highp float;
precision highp sampler3D;
attribute vec3 position;
uniform mat4 world;
uniform mat4 viewProjection;
uniform sampler3D volume;
uniform float time;
uniform vec3 center;
uniform vec3 side;
uniform vec3 up;
uniform vec3 way;
/** free radius, tunnel radius, openness, metres along the tunnel */
uniform vec4 valve;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vWay;
varying vec4 vFlow;
varying float vLift;

vec3 surface(float share, float turn, float face) {
  // Eight lobes that lap over each other; closing twists them like an iris.
  float closed = 1.0 - valve.z;
  float a = turn * 6.2831853 + closed * (1.0 - share) * 0.9;
  float lobe = sqrt(abs(sin(turn * 25.13274)));
  float free = valve.x - (lobe - 0.75) * min(5.0, valve.x * 0.5);
  float root = valve.y + 14.0;
  float r = mix(free, root, share);
  // Thick at the root, round at the lip.
  float body = sqrt(max(1.0 - pow(1.0 - share, 4.0), 0.0));
  float thick = mix(3.4, 12.0, share) * body * (0.42 + 0.8 * lobe);
  float bulge = closed * 9.0 * (1.0 - share) * (1.0 - share);
  float folds = (textureLod(volume, vec3(cos(a) * 0.7, sin(a) * 0.7, share * 0.6 + face * 0.2), 0.0).r - 0.5) * 5.0 * share;
  vec3 out_ = side * cos(a) + up * sin(a);
  return center + out_ * r + way * (face * (thick + folds) + bulge);
}

void main() {
  float share = position.x;
  float turn = position.y;
  float face = position.z;
  vec3 p = surface(share, turn, face);
  float e = 0.01;
  vec3 du = surface(min(share + e, 1.0), turn, face) - surface(max(share - e, 0.0), turn, face);
  vec3 dv = surface(share, turn + e, face) - surface(share, turn - e, face);
  vec3 n = normalize(cross(du, dv) + way * face * 1e-4);
  if (dot(n, way) * face < 0.0) n = -n;
  vWorld = (world * vec4(p, 1.0)).xyz;
  vNormal = mat3(world) * n;
  vWay = mat3(world) * way;
  vFlow = vec4(valve.w + share * 12.0, turn, valve.y, 2.0);
  // Pale at the lip, dark and wet in the grooves between the lobes.
  float groove = 1.0 - sqrt(abs(sin(turn * 25.13274)));
  vLift = mix(3.0 - 4.0 * smoothstep(0.5, 0.0, share), 14.0, smoothstep(0.3, 0.75, groove));
  gl_Position = viewProjection * vec4(vWorld, 1.0);
}`;

/** With LIMB defined the skin has suckers, see LimbView. */
export const FLESH_FRAGMENT = `
precision highp float;
precision highp int;
precision highp sampler3D;
uniform sampler3D volume;
uniform samplerCube skyLight;
uniform vec3 eye;
uniform float time;
uniform vec3 toSun;
uniform vec3 sunColor;
/** Colour of the haze and how much of it lies in one metre. */
uniform vec4 haze;
uniform vec3 glowColor;
/** Share of light that comes in from outside at both ends, the length of the tunnel, and how far
 * the eye is inside, from 0 to 1. */
uniform vec3 ends;
uniform vec4 lights[${String(FLESH_LIGHTS)}];
uniform vec4 lightColors[${String(FLESH_LIGHTS)}];
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vWay;
varying vec4 vFlow;
varying float vLift;

/**
 * Distance in metres to the line on which a noise value crosses its middle. The slope comes from
 * the neighbouring pixels, so a line is as wide where the noise is flat as where it is steep.
 */
float lineDistance(float value, float metresPerPixel) {
  float slope = length(vec2(dFdx(value), dFdy(value))) / metresPerPixel;
  return abs(value - 0.5) / max(slope, 0.004);
}

void main() {
  vec3 toEye = eye - vWorld;
  float far = length(toEye);
  vec3 v = toEye / far;
  vec3 n = normalize(vNormal);
  float layer = vFlow.w;
  float isSkin = layer > 0.5 && layer < 1.5 ? 1.0 : 0.0;

  // Pores, wrinkles and fibres at three sizes; the finest only close by.
  vec3 p = vWorld;
  float size = mix(1.0, 3.2, isSkin);
  vec4 wide = texture(volume, p / (86.0 * size));
  vec4 middle = texture(volume, p / (27.0 * size) + wide.rgb * 0.16);
  vec4 fine = texture(volume, p / (7.0 * size));
  float near = smoothstep(260.0, 60.0, far);
  float e = 0.035;
  vec3 q = p / (27.0 * size) + wide.rgb * 0.16;
  float h0 = dot(middle.rg, vec2(0.6));
  vec3 slope = vec3(
    dot(texture(volume, q + vec3(e, 0.0, 0.0)).rg, vec2(0.6)) - h0,
    dot(texture(volume, q + vec3(0.0, e, 0.0)).rg, vec2(0.6)) - h0,
    dot(texture(volume, q + vec3(0.0, 0.0, e)).rg, vec2(0.6)) - h0) / e;
  vec3 grit = (fine.rgb - 0.5) * near;
  slope = slope * 0.34 + grit * 0.9;
  // Hide is a pavement of warts at two sizes, with bare flesh in the joints.
  float wart = 0.0;
  float pebble = 0.0;
  if (isSkin > 0.5) {
    vec3 a = p / 74.0 + wide.rgb * 0.1;
    vec3 b = p / 21.0 + middle.rgb * 0.05;
    vec2 d = vec2(0.012, 0.0);
    wart = texture(volume, a).a;
    vec3 warts = vec3(texture(volume, a + d.xyy).a, texture(volume, a + d.yxy).a, texture(volume, a + d.yyx).a) - wart;
    float close = smoothstep(900.0, 250.0, far);
    if (close > 0.0) {
      pebble = texture(volume, b).a * close;
      vec3 pebbles = vec3(texture(volume, b + d.xyy).a, texture(volume, b + d.yxy).a, texture(volume, b + d.yyx).a) * close - pebble;
      warts += pebbles * 0.62;
    }
    slope = slope * 0.55 - warts * 16.0;
  }
  n = normalize(n - (slope - n * dot(slope, n)) * mix(0.75, 0.55, isSkin));

  // Dark plum muscle, paler gristle on the crests, a film of green slime in the hollows.
  float crest = smoothstep(5.5, -1.5, vLift);
  float hollow = smoothstep(6.0, 14.0, vLift);
  vec3 muscle = mix(vec3(0.13, 0.026, 0.05), vec3(0.4, 0.105, 0.13), smoothstep(0.25, 0.75, middle.r + (fine.r - 0.5) * 0.3));
  vec3 gristle = mix(vec3(0.38, 0.23, 0.2), vec3(0.5, 0.36, 0.27), middle.b);
  vec3 albedo = mix(muscle, gristle, crest * 0.7 * smoothstep(0.3, 0.6, wide.r + 0.12));
  albedo = mix(albedo, vec3(0.045, 0.085, 0.035), hollow * 0.6 * smoothstep(0.35, 0.65, wide.b));
  albedo *= 0.6 + middle.r * 0.8;
  // Wet bark: raw flesh in the joints, moss in broad patches, bone and lichen on what stands out.
  float raised = clamp(wart * 0.85 + pebble * 0.45 + (middle.r - 0.5) * 0.5, 0.0, 1.0);
  vec3 hide = mix(vec3(0.085, 0.018, 0.02), vec3(0.098, 0.05, 0.036), smoothstep(0.04, 0.34, raised));
  hide = mix(hide, vec3(0.05, 0.056, 0.032), smoothstep(0.4, 0.72, wide.r) * 0.6);
  hide = mix(hide, vec3(0.2, 0.15, 0.115), smoothstep(0.55, 1.0, raised) * (0.2 + 0.8 * smoothstep(0.4, 0.7, wide.b)));
  hide *= 0.55 + 0.9 * middle.r;
#ifdef LIMB
  // Rims of suckers are pale, their cups dark.
  hide = mix(hide, vec3(0.34, 0.2, 0.15), smoothstep(5.0, 0.0, vLift));
  hide *= 1.0 - 0.7 * hollow;
#endif
  albedo = mix(albedo, hide * (1.0 + 0.2 * cos(vFlow.x * 0.2416)), isSkin);
  float wet = mix(0.34, 0.5 + 0.2 * smoothstep(0.1, 0.5, wart + pebble * 0.5), isSkin) - hollow * 0.12 + fine.g * 0.12;

  // Veins: a warped net with a beat of light that runs along the tunnel.
  float metres = max(length(vec2(length(dFdx(p)), length(dFdy(p)))) * 0.7, 1e-4);
  // In the space of the tunnel, so veins run along it and hold still however the place is turned.
  float turn = vFlow.y * 6.2831853;
  vec3 tube = vec3(cos(turn) * vFlow.z, sin(turn) * vFlow.z, vFlow.x * 0.42);
  vec3 bent = middle.rgb * 0.012;
  float trunkAway = lineDistance(texture(volume, tube / (330.0 * size) + bent + 0.5).r, metres);
  float twigAway = lineDistance(texture(volume, tube / (150.0 * size) + bent + 0.2).r, metres);
  float trunkWidth = 0.95 * size;
  float twigWidth = 0.32 * size;
  // Lines thinner than a pixel fade instead of flickering.
  float trunk = smoothstep(trunkWidth + metres, trunkWidth * 0.3, trunkAway) * min(trunkWidth * 2.0 / metres, 1.0);
  float twig = smoothstep(twigWidth + metres, twigWidth * 0.3, twigAway) * 0.42 * smoothstep(0.42, 0.62, wide.g + wide.b * 0.4) * min(twigWidth * 2.0 / metres, 1.0);
  float halo = exp(-trunkAway / (3.6 * size)) + 0.35 * exp(-twigAway / (1.8 * size));
  float beat = pow(0.5 + 0.5 * sin(vFlow.x * 0.021 - time * 2.1), 7.0);
  float second = pow(0.5 + 0.5 * sin(vFlow.x * 0.021 - time * 2.1 - 0.75), 9.0);
  float pulse = 0.24 + 1.25 * beat + 0.7 * second;
  float veins = max(trunk, twig) * (1.0 - 0.6 * crest) * (1.0 - isSkin * 0.45);

  // Light goes a little way into the flesh and comes out again red.
  vec3 light = vec3(0.0);
  vec3 shine = vec3(0.0);
  for (int i = 0; i < ${String(FLESH_LIGHTS)}; i++) {
    float reach = lights[i].w;
    if (reach <= 0.0) continue;
    vec3 way = lights[i].xyz - vWorld;
    float d2 = dot(way, way);
    float fall = max(1.0 - d2 / (reach * reach), 0.0);
    if (fall <= 0.0) continue;
    fall *= fall / (1.0 + d2 * 0.0042);
    vec3 l = way / sqrt(max(d2, 0.01));
    float c = dot(n, l);
    vec3 soft = vec3(max((c + 0.45) / 1.45, 0.0), max((c + 0.18) / 1.18, 0.0), max((c + 0.12) / 1.12, 0.0));
    light += lightColors[i].rgb * fall * soft;
    vec3 h = normalize(l + v);
    float a2 = wet * wet * wet * wet;
    float nh = max(dot(n, h), 0.0);
    float g = nh * nh * (a2 - 1.0) + 1.0;
    shine += lightColors[i].rgb * fall * max(c, 0.0) * min(a2 / (3.14159 * g * g), 30.0);
  }
  float inside = isSkin > 0.5 ? 0.0 : 1.0;
  float ending = min(vFlow.x, ends.y - vFlow.x);
  float outside = max(isSkin, exp(-max(ending, 0.0) / 75.0) * ends.x);
  float sun = max(dot(n, toSun), 0.0) * mix(isSkin, 0.35 * outside, inside);
  light += sunColor * sun;
  light += textureLod(skyLight, n, 6.0).rgb * outside * 1.6;
  // Light that wandered through the body itself: warm, and the same everywhere.
  // From outside, eyes used to the open sky see the throat sink into the dark.
  light += vec3(0.17, 0.13, 0.12) * inside * mix(exp(-max(ending, 0.0) / 26.0), 1.0, ends.z);
  float occlusion = mix(1.0, 0.45, hollow * inside) * (0.55 + 0.65 * middle.r);
  occlusion *= mix(1.0, 0.35 + 0.75 * smoothstep(0.0, 0.4, wart * 0.8 + pebble * 0.5), isSkin);
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.5);

  vec3 color = albedo * light * occlusion;
  color += shine * 0.045 * occlusion;
  color += vec3(0.32, 0.06, 0.09) * rim * dot(light, vec3(0.33)) * 0.35 * inside;
  color += mix(glowColor, vec3(0.8, 1.0, 0.7), 0.25 * trunk * beat) * veins * pulse * mix(0.95, 0.5, isSkin);
  // The flesh around a vein glows with it.
  color += (glowColor * 0.6 + vec3(0.25, 0.1, 0.12)) * halo * pulse * 0.13 * (0.4 + middle.r) * mix(1.0, 0.5, isSkin);

  float thick = 1.0 - exp(-far * haze.w * inside);
  color = mix(color, haze.rgb + glowColor * 0.05 * beat, thick);
  gl_FragColor = vec4(color, 1.0);
}`;

export const LANTERN_VERTEX = `
precision highp float;
precision highp sampler3D;
attribute vec3 position;
/** centre and size */
attribute vec4 place;
/** direction away from the wall, phase */
attribute vec4 look;
uniform mat4 world;
uniform mat4 viewProjection;
uniform float time;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLocal;
varying float vBeat;
void main() {
  float beat = 0.5 + 0.5 * sin(time * 1.9 + look.w);
  vec3 n = normalize(position);
  // A sac that hangs from the wall: narrow at the root, heavy at the end.
  vec3 out_ = look.xyz;
  vec3 side = normalize(cross(abs(out_.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), out_));
  vec3 up = cross(out_, side);
  float waist = 0.3 + 0.76 * smoothstep(-0.75, 0.35, n.z);
  // The stalk is long enough to reach the wall in its deepest folds.
  float stalk = n.z < 0.0 ? 4.2 : 1.35;
  vec3 q = vec3(n.xy * waist, n.z * stalk + 0.65) * (0.95 + 0.07 * beat);
  vec3 turned = side * q.x + up * q.y + out_ * q.z;
  vWorld = (world * vec4(place.xyz + turned * place.w, 1.0)).xyz;
  vNormal = mat3(world) * normalize(side * n.x + up * n.y + out_ * n.z);
  vLocal = vec3(n.xy, n.z) + look.w;
  vBeat = beat;
  gl_Position = viewProjection * vec4(vWorld, 1.0);
}`;

export const LANTERN_FRAGMENT = `
precision highp float;
precision highp sampler3D;
uniform sampler3D volume;
uniform vec3 eye;
uniform vec3 glowColor;
uniform vec4 haze;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLocal;
varying float vBeat;
void main() {
  vec3 toEye = eye - vWorld;
  float far = length(toEye);
  vec3 v = toEye / far;
  vec3 n = normalize(vNormal);
  float facing = max(dot(n, v), 0.0);
  vec4 net = texture(volume, vLocal * 0.35);
  float vein = smoothstep(0.55, 0.85, net.g);
  // A bright seed inside a cloudy skin: strongest where the skin is seen straight on.
  float seed = pow(facing, 2.6);
  vec3 color = glowColor * (0.34 + 2.3 * seed) * (0.55 + 0.6 * vBeat) * (1.0 - 0.62 * vein);
  color += mix(glowColor, vec3(1.0, 0.9, 0.7), 0.4) * pow(facing, 9.0) * 1.3 * (0.6 + 0.4 * vBeat);
  color += vec3(0.4, 0.5, 0.35) * pow(1.0 - facing, 3.0) * 0.35;
  gl_FragColor = vec4(mix(color, haze.rgb, 1.0 - exp(-far * haze.w)), 1.0);
}`;

/** Spores that float in the tunnel around the ship. */
export const SPORE_VERTEX = `
precision highp float;
attribute vec3 position;
attribute vec4 seed;
uniform mat4 viewProjection;
uniform vec3 eye;
uniform vec3 right;
uniform vec3 up;
uniform float time;
uniform float pixel;
uniform float strength;
varying vec2 vUv;
varying float vAlpha;
void main() {
  float cube = 170.0;
  vec3 drift = vec3(sin(time * 0.31 + seed.w * 40.0), sin(time * 0.23 + seed.x * 30.0), cos(time * 0.27 + seed.y * 35.0)) * 2.4;
  vec3 p = mod(seed.xyz * cube + drift - eye, cube) - cube * 0.5;
  float far = length(p);
  float base = mix(0.05, 0.2, seed.w * seed.w);
  float size = max(base, far * pixel * 1.1);
  vAlpha = strength * smoothstep(cube * 0.5, cube * 0.2, far) * smoothstep(2.0, 9.0, far) * (base * base) / (size * size)
    * (0.6 + 0.4 * sin(time * 2.0 + seed.w * 60.0));
  vUv = position.xy;
  gl_Position = viewProjection * vec4(p + eye + (right * position.x + up * position.y) * size * 2.2, 1.0);
}`;

export const SPORE_FRAGMENT = `
precision highp float;
uniform vec3 glowColor;
varying vec2 vUv;
varying float vAlpha;
void main() {
  float d = max(1.0 - length(vUv), 0.0);
  gl_FragColor = vec4(mix(glowColor, vec3(1.0), 0.25) * (d * d * 1.6 + pow(d, 8.0) * 3.0) * vAlpha, 1.0);
}`;
