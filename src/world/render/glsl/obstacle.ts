import { NOISE_GLSL } from './noise';
import { TRIPLANAR_GLSL } from './triplanar';

/** Point lights that explosions can switch on to light up nearby rocks. */
export const FLASH_COUNT = 4;

export const OBSTACLE_VERTEX = `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 shade;
/** centre and radius */
attribute vec4 place;
/** rotation as a quaternion */
attribute vec4 turn;
/** random number, turning speed, share of sun light, unused */
attribute vec4 look;
uniform mat4 viewProjection;
uniform float time;
varying vec3 vWorld;
varying vec3 vLocal;
varying vec3 vNormal;
varying vec2 vShade;
varying vec4 vTurn;
varying vec4 vLook;
varying float vRadius;
vec3 rotate(vec3 v, vec4 q) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  // A slow tumble about an axis of its own, on top of the fixed pose.
  vec3 axis = normalize(turn.zxy + vec3(0.13, 0.31, 0.07));
  float angle = time * look.y;
  vec4 spin = vec4(axis * sin(angle * 0.5), cos(angle * 0.5));
  vec4 q = vec4(turn.w * spin.xyz + spin.w * turn.xyz + cross(turn.xyz, spin.xyz),
    turn.w * spin.w - dot(turn.xyz, spin.xyz));
  vWorld = place.xyz + rotate(position, q) * place.w;
  vLocal = position;
  vNormal = normal;
  vShade = shade;
  vTurn = q;
  vLook = look;
  vRadius = place.w;
  gl_Position = viewProjection * vec4(vWorld, 1.0);
}`;

export const OBSTACLE_FRAGMENT = `
precision highp float;
precision highp int;
${NOISE_GLSL}
${TRIPLANAR_GLSL}
uniform vec3 eye;
uniform vec3 toSun;
uniform vec3 sunColor;
uniform vec3 toSecondSun;
uniform vec3 secondSunColor;
uniform samplerCube skyLight;
uniform sampler2D detailMap;
uniform vec3 baseColor;
uniform vec3 tintColor;
uniform vec3 glowColor;
/** color, 1 / distance */
uniform vec4 haze;
uniform vec4 flashes[${String(FLASH_COUNT)}];
uniform vec3 flashColors[${String(FLASH_COUNT)}];
uniform float time;
/** Front of a wave of fire along waveWay, thickness, strength. */
uniform vec4 wave;
uniform vec4 waveWay;
varying vec3 vWorld;
varying vec3 vLocal;
varying vec3 vNormal;
varying vec2 vShade;
varying vec4 vTurn;
varying vec4 vLook;
varying float vRadius;

vec3 rotate(vec3 v, vec4 q) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }

float gloss(vec3 n, vec3 v, vec3 l, float roughness) {
  vec3 h = normalize(l + v);
  float a2 = roughness * roughness * roughness * roughness;
  float nh = max(dot(n, h), 0.0);
  float nl = max(dot(n, l), 0.0);
  float q = nh * nh * (a2 - 1.0) + 1.0;
  float vh = max(dot(v, h), 0.1);
  return a2 / (3.14159 * q * q) * nl / (4.0 * vh * vh * (roughness + 0.5));
}

struct Surface {
  vec3 albedo;
  float roughness;
  /** Reflectance at right angles. */
  float shine;
  float metal;
  vec3 slope;
  vec3 emission;
  float open;
  /** Light that comes through from behind. */
  float clear;
};

void main() {
  vec3 toEye = eye - vWorld;
  float far = length(toEye);
  vec3 v = toEye / far;
  vec3 local = normalize(vNormal);
  float seed = vLook.x;
  vec3 weights = triplanarWeights(local);
  vec3 shift = vec3(seed * 17.0, seed * 31.0, seed * 47.0);
  // Texture size follows the size of the piece, but never gets coarser than a boulder field.
  float metres = vRadius;
  Surface s;
  s.metal = 0.0;
  s.clear = 0.0;
  s.emission = vec3(0.0);
  s.open = vShade.x;

#ifdef WRECK
  float plate = 1.0 / clamp(metres * 0.62, 7.0, 34.0);
  vec4 wide = triplanar(detailMap, vLocal * metres * plate + shift, weights);
  vec4 fine = triplanar(detailMap, vLocal.yzx * metres * plate * 4.3 + shift, weights.yzx);
  float kind = vShade.y;
  float isHull = smoothstep(0.2, 0.1, kind);
  float isHot = smoothstep(0.85, 0.95, kind);
  s.slope = wide.xyz * mix(0.35, 1.15, isHull) + fine.yzx * 0.3;
  float wear = noise(vLocal * 3.1 + shift) * 0.7 + noise(vLocal * 9.0 - shift) * 0.4 + (wide.w - 0.5) * 1.1;
  float rust = smoothstep(0.02, 0.42, noise(vLocal * 2.2 + shift.yzx) + wear * 0.55);
  float soot = smoothstep(-0.05, 0.5, noise(vLocal * 1.5 - shift.zxy) + 0.18);
  vec3 paint = mix(baseColor, baseColor * vec3(1.9, 1.75, 1.5), step(0.62, fract(seed * 7.7)) * 0.6);
  // Faded squadron stripes on some pieces.
  float stripe = smoothstep(0.012, 0.0, abs(fract(vLocal.y * 1.4 + seed) - 0.5) - 0.07) * step(0.6, fract(seed * 13.1));
  paint = mix(paint, tintColor * 1.1, stripe * isHull * 0.8);
  vec3 bare = vec3(0.32, 0.31, 0.3);
  float scratch = smoothstep(0.62, 0.78, wide.w + fine.w * 0.3 + wear * 0.12);
  s.albedo = mix(mix(bare * 0.45, paint, isHull), bare, scratch * 0.7);
  s.albedo = mix(s.albedo, tintColor * (0.45 + fine.w), rust * 0.8);
  s.albedo *= mix(1.0, 0.2, soot * mix(1.0, 0.55, isHull));
  s.albedo *= 0.45 + wide.w * 1.05;
  s.metal = mix(0.75, 0.25, rust) * (1.0 - isHull * 0.45) + scratch * 0.3;
  s.roughness = clamp(0.5 + rust * 0.4 + soot * 0.2 - scratch * 0.1, 0.36, 1.0);
  s.shine = 0.05;
  s.open *= clamp(0.55 + wide.w * 0.8, 0.0, 1.0);
  // Edges cut by the last shots still smoulder on a few pieces.
  float ember = isHot * smoothstep(0.55, 0.9, fract(seed * 5.3)) * smoothstep(0.0, 0.4, noise(vLocal * 6.0 + shift) + 0.15);
  s.emission = glowColor * ember * (0.8 + 0.4 * sin(time * 1.7 + seed * 40.0)) * 1.8;

#elif defined(CRYSTAL)
  float isRoot = step(vShade.y, -0.5);
  float tone = max(vShade.y, 0.0);
  float along = vShade.x;
  vec4 wide = triplanar(detailMap, vLocal * metres / clamp(metres * 1.1, 9.0, 60.0) + shift, weights);
  s.slope = wide.xyz * mix(0.05, 0.9, isRoot);
  vec3 stone = baseColor * 0.22 * (0.4 + wide.w);
  s.albedo = mix(mix(baseColor * 0.12, tintColor * 0.17, along * 0.6 + tone * 0.4), stone, isRoot);
  s.roughness = mix(0.14 + 0.1 * wide.w, 0.9, isRoot);
  s.shine = mix(0.085, 0.03, isRoot);
  s.open = mix(0.35 + 0.65 * along, vShade.x, isRoot);
  s.clear = 1.0 - isRoot;
  // Light collects at the foot of each crystal and in flaws inside it.
  float flaw = smoothstep(0.28, 0.62, noise(vLocal * vec3(5.0, 5.0, 5.0) + shift) + noise(vLocal * 13.0) * 0.5);
  float core = pow(1.0 - along, 2.2) * 0.9 + flaw * 0.35;
  s.emission = glowColor * core * (1.0 - isRoot) * (0.35 + 0.5 * tone)
    * (0.8 + 0.2 * sin(time * 0.6 + seed * 30.0));

#elif defined(ICE)
  float coarse = 1.0 / clamp(metres * 1.5, 14.0, 190.0);
  vec4 wide = triplanar(detailMap, vLocal * metres * coarse + shift, weights);
  vec4 fine = triplanar(detailMap, vLocal.yzx * metres * coarse * 5.7 + shift, weights.yzx);
  float edge = vShade.y - 0.5;
  // Old fractures run right through the block and show as deep blue sheets.
  float sheet = smoothstep(0.05, 0.0, abs(noise(vLocal * 1.7 + shift) + 0.18 * noise(vLocal * 6.0 - shift)));
  s.slope = wide.xyz * 0.6 + fine.yzx * 0.35;
  float snow = smoothstep(0.42, 0.7, wide.w * 0.6 + noise(vLocal * 2.3 + shift) * 0.55 + 0.22 + edge * 0.5);
  float deep = max(smoothstep(0.62, 0.3, wide.w + edge * 0.6), sheet * 0.85);
  snow *= 1.0 - sheet * 0.7;
  vec3 blue = mix(baseColor * 0.75, tintColor, deep);
  s.albedo = mix(blue, baseColor * 1.35, snow);
  s.albedo = mix(s.albedo, vec3(0.16, 0.14, 0.12), smoothstep(0.25, 0.55, noise(vLocal * 1.7 - shift)) * 0.35);
  s.roughness = mix(0.16 + fine.w * 0.2, 0.75, snow);
  s.shine = 0.04;
  s.clear = (1.0 - snow) * 0.7;
  s.open *= (0.55 + 0.5 * wide.w) * (0.75 + 0.5 * noise(vLocal * 1.3 - shift));

#else
  float coarse = 1.0 / clamp(metres * 1.35, 13.0, 110.0);
  vec4 wide = triplanar(detailMap, vLocal * metres * coarse + shift, weights);
  vec4 fine = triplanar(detailMap, vLocal.yzx * metres * coarse * 5.3 + shift, weights.yzx);
  float edge = vShade.y - 0.5;
  s.slope = wide.xyz * 1.15 + fine.yzx * 0.75;
  float patches = noise(vLocal * 1.6 + shift) + 0.5 * noise(vLocal * 4.1 - shift);
  float grain = wide.w * 0.62 + fine.w * 0.38;
  s.albedo = baseColor * (0.35 + grain * 1.25);
  s.albedo = mix(s.albedo, tintColor * (0.5 + grain), smoothstep(0.0, 0.5, patches) * 0.75);
  // Fresh rock shows on broken edges, dust lies in the hollows.
  s.albedo *= 1.0 + clamp(edge * 1.5, -0.45, 0.8);
  s.albedo *= 0.8 + 0.4 * fract(seed * 9.7);
  s.roughness = 0.9;
  s.shine = 0.03;
  s.open *= clamp(0.45 + grain * 1.1, 0.0, 1.0);
#ifdef GLOWING
  // Heat in the cracks of some of the rocks.
  float hot = smoothstep(0.35, 0.8, fract(seed * 3.9)) ;
  float veins = smoothstep(0.1, 0.0, abs(noise(vLocal * 2.1 + shift) + 0.35 * noise(vLocal * 6.3 + shift)));
  float crack = veins * smoothstep(0.62, 0.36, grain + edge * 0.4);
  s.emission = glowColor * crack * hot * (0.75 + 0.35 * noise(vec3(vLocal.xy * 3.0, time * 0.3 + seed * 9.0))) * 2.4;
#endif
#ifdef GROWTH
  // A living crust: fleshy patches with glowing pores.
  float skin = smoothstep(-0.05, 0.28, noise(vLocal * 1.9 - shift) + 0.3 * noise(vLocal * 5.0 + shift));
  vec4 pore = cells(vLocal * clamp(metres * 0.28, 4.0, 11.0) + shift);
  float bulb = smoothstep(0.42, 0.12, pore.x);
  s.albedo = mix(s.albedo, tintColor * (0.45 + 0.8 * smoothstep(0.0, 0.3, pore.y - pore.x)), skin * 0.85);
  s.roughness = mix(s.roughness, 0.42, skin);
  s.slope += (vLocal * 0.0 + (pore.z - 0.5) * 0.3) * skin;
  s.emission = glowColor * bulb * skin * step(0.66, pore.z) * (0.55 + 0.45 * sin(time * 1.1 + pore.w * 40.0)) * 1.7;
#endif
#endif

  vec3 slope = s.slope - local * dot(s.slope, local);
  vec3 n = normalize(rotate(normalize(local - slope * 0.72), vTurn));
  vec3 smoothN = normalize(rotate(local, vTurn));

  float lit = vLook.z;
  vec3 diffuse = vec3(0.0);
  vec3 shine = vec3(0.0);
  vec3 f0 = mix(vec3(s.shine), s.albedo, s.metal);
  float cosine = dot(n, toSun);
  // Ground that the large shape turns away stays dark, whatever its grain does.
  float faces = smoothstep(-0.12, 0.16, dot(smoothN, toSun));
  float direct = max(cosine, 0.0) * faces;
  // Light wanders through clear ice and glass and leaves on the dark side.
  float wrapped = max((cosine + 0.55) / 1.55, 0.0);
  float through = pow(max(dot(-v, toSun), 0.0), 3.0);
  diffuse += sunColor * lit * mix(direct, wrapped * 0.6, s.clear * 0.55) * mix(0.55, 1.0, s.open);
  diffuse += sunColor * lit * s.clear * through * 0.4;
  shine += sunColor * lit * gloss(n, v, toSun, s.roughness) * faces;
#ifdef SECOND_SUN
  float second = max(dot(n, toSecondSun), 0.0) * smoothstep(-0.12, 0.16, dot(smoothN, toSecondSun));
  diffuse += secondSunColor * second * mix(0.55, 1.0, s.open);
  shine += secondSunColor * gloss(n, v, toSecondSun, s.roughness);
#endif
  for (int i = 0; i < ${String(FLASH_COUNT)}; i++) {
    if (flashes[i].w <= 0.0) continue;
    vec3 toLight = flashes[i].xyz - vWorld;
    float d2 = dot(toLight, toLight);
    float reach = flashes[i].w;
    float fall = max(1.0 - d2 / (reach * reach), 0.0);
    vec3 l = toLight / sqrt(max(d2, 1e-3));
    diffuse += flashColors[i] * fall * fall / (1.0 + d2 / (reach * reach * 0.02)) * max(dot(n, l), 0.0);
  }

  if (wave.z > 0.0) {
    // The wall of fire lights the side it comes from: brighter as it nears, full when it is here.
    float x = (wave.x - dot(vWorld, waveWay.xyz)) / wave.y;
    float glare = x < 0.0 ? 0.55 * exp(x * 0.7) : exp(-max(x - 0.7, 0.0) * 1.1);
    float face = max(dot(n, -waveWay.xyz), 0.0) * smoothstep(-0.2, 0.25, dot(smoothN, -waveWay.xyz));
    diffuse += vec3(1.0, 0.4, 0.11) * glare * wave.z * (face * 9.0 + 0.12);
  }

  float facing = max(dot(n, v), 0.0);
  // Dust on the surface catches the star behind a piece and draws its outline.
  float dust = pow(1.0 - max(dot(smoothN, v), 0.0), 3.0) * max(dot(-v, toSun), 0.0);
  diffuse += sunColor * lit * dust * 0.55;
  float rim = pow(1.0 - facing, 5.0);
  vec3 ambient = textureLod(skyLight, n, 6.0).rgb;
  vec3 mirror = textureLod(skyLight, reflect(-v, n), s.roughness * 7.0).rgb;
  vec3 f = f0 + (max(vec3(1.0 - s.roughness), f0) - f0) * rim;
  vec3 color = s.albedo * (1.0 - s.metal * 0.8) * (diffuse + ambient * s.open * 2.2);
  color += min(shine * f0 * 6.0, vec3(14.0)) + mirror * f * s.open * 1.4;
#ifdef CRYSTAL
  // Two layers of sky seen through the facets, bent and coloured by the glass.
  if (s.clear > 0.5) {
    vec3 bent = refract(-v, n, 0.64);
    vec3 inner = reflect(bent, normalize(n.yzx + 0.35 * hash3(ivec3(floor(n * 6.0)))));
    vec3 behind = textureLod(skyLight, bent, 1.5).rgb * 0.6 + textureLod(skyLight, inner, 2.5).rgb * 0.8;
    vec3 stain = pow(mix(baseColor, tintColor, 0.1 + 0.6 * vShade.x * vShade.x), vec3(1.35));
    color += behind * stain * (1.0 - rim) * 1.8;
    // Facets behind this one throw the star back at the eye, each at its own angle.
    vec3 k = hash3(ivec3(floor(n * 5.0 + 0.5)) + ivec3(vShade.y * 64.0));
    vec3 far1 = normalize(n + (k - 0.5) * 1.5);
    vec3 far2 = normalize(n.zxy + (k.yzx - 0.5) * 1.8);
    float fire = pow(max(dot(reflect(bent, far1), toSun), 0.0), 5.0) + pow(max(dot(reflect(bent, far2), toSun), 0.0), 14.0) * 1.6;
    float depthLine = 0.55 + 0.45 * noise(vec3(dot(vLocal, n.yzx) * 14.0, dot(vLocal, n.zxy) * 5.0, vShade.y * 30.0));
    color += sunColor * lit * stain * fire * 0.42 * depthLine;
    color += sunColor * lit * stain * through * 0.3;
  }
#endif
  color += s.emission;

  // Distant pieces sink into the colour of the sky behind them.
  float veil = 1.0 - exp(-far * haze.w);
  vec3 behindIt = mix(haze.rgb, min(textureLod(skyLight, -v, 4.0).rgb, 0.45), 0.6);
  color = mix(color, behindIt, veil);
  gl_FragColor = vec4(color, 1.0);
}`;
