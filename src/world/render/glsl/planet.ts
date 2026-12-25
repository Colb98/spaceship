import { ATMOSPHERE_GLSL } from './atmosphere';
import { NOISE_GLSL } from './noise';
import { TRIPLANAR_GLSL } from './triplanar';

/** Lightning strokes that can glow at once in a gas giant. */
export const BOLT_COUNT = 3;

/**
 * The grid is a disc of rings around the point below the eye. Rings are spaced evenly by the
 * angle under which the ground is seen, so triangles have about the same size on screen from
 * the foot of the ship to the horizon, at any height.
 */
export const PLANET_VERTEX = `
precision highp float;
attribute vec3 position;
uniform mat4 viewProjection;
uniform vec3 center;
uniform vec3 eye;
uniform float radius;
uniform float relief;
uniform float seaLevel;
uniform float mapSize;
uniform vec2 gridSize;
uniform vec3 localX;
uniform vec3 localY;
uniform vec3 localZ;
uniform samplerCube slopesMap;
varying vec3 vWorld;
varying float vHeight;
void main() {
  vec3 toEye = eye - center;
  float away = length(toEye);
  vec3 n = toEye / away;
  vec3 u = normalize(abs(n.y) < 0.95 ? cross(vec3(0.0, 1.0, 0.0), n) : cross(vec3(1.0, 0.0, 0.0), n));
  vec3 v = cross(n, u);
  float ratio = min(radius / away, 0.99995);
  float horizon = acos(ratio);
  float theta;
  float gap;
  if (position.x <= 1.0) {
    // Closer together towards the horizon, where every hill shows its outline.
    float beta = (position.x + 0.16 * sin(3.1415927 * position.x)) * 1.5707963;
    float dense = 1.0 + 0.5026548 * cos(3.1415927 * position.x);
    float s = ratio * sin(beta);
    theta = beta - asin(s);
    gap = (1.0 - ratio * cos(beta) / sqrt(1.0 - s * s)) * dense * 1.5707963 / gridSize.x;
  } else {
    // Mountains behind the horizon still reach above it.
    float beyond = acos(1.0 / (1.0 + relief)) + 0.03;
    float t = position.x - 1.0;
    theta = horizon + t * (0.35 + 0.65 * t) * beyond;
    gap = beyond * (0.35 + 1.3 * t) * 0.03;
  }
  float phi = position.y * 6.2831853;
  vec3 dir = n * cos(theta) + (u * cos(phi) + v * sin(phi)) * sin(theta);
  gap = max(gap, sin(theta) * 6.2831853 / gridSize.y);
  float level = max(log2(gap * mapSize / 1.5707963) - 0.5, 0.0);
  vec3 local = vec3(dot(dir, localX), dot(dir, localY), dot(dir, localZ));
  float h = max(textureLod(slopesMap, local, level).a, seaLevel);
  vHeight = h;
  vWorld = center + dir * radius * (1.0 + relief * (h - 0.5));
  gl_Position = viewProjection * vec4(vWorld, 1.0);
}`;

export const PLANET_FRAGMENT = `
precision highp float;
precision highp int;
${NOISE_GLSL}
${TRIPLANAR_GLSL}
uniform vec3 center;
uniform vec3 eye;
uniform float radius;
uniform vec3 localX;
uniform vec3 localY;
uniform vec3 localZ;
uniform samplerCube colorMap;
uniform samplerCube slopesMap;
uniform samplerCube extraMap;
uniform samplerCube skyLight;
uniform sampler2D detailMap;
#if defined(CLOUDS) || defined(GAS)
uniform sampler2D cloudMap;
#endif
#ifdef WATER
uniform sampler2D waterMap;
#endif
uniform vec3 sunAt;
uniform vec3 sunColor;
uniform vec3 secondSunAt;
uniform vec3 secondSunColor;
uniform vec3 glowColor;
uniform float glowAmount;
uniform float time;
uniform float detailScale;
#ifdef GAS
/** Direction and strength of the lightning strokes of this moment. */
uniform vec4 bolts[${String(BOLT_COUNT)}];
#endif
#ifdef CLOUDS
/** color, coverage */
uniform vec4 clouds;
uniform float cloudDrift;
#endif
#ifdef RINGS
uniform vec3 ringNormal;
uniform vec2 ringRadii;
uniform float ringOpacity;
uniform sampler2D ringMap;
#endif
#ifdef AIR
${ATMOSPHERE_GLSL}
#endif
varying vec3 vWorld;
varying float vHeight;

vec3 toLocal(vec3 v) { return vec3(dot(v, localX), dot(v, localY), dot(v, localZ)); }

float sunGloss(vec3 n, vec3 v, vec3 l, float roughness) {
  vec3 h = normalize(l + v);
  float a = roughness * roughness;
  float a2 = a * a;
  float nh = max(dot(n, h), 0.0);
  float nl = max(dot(n, l), 0.0);
  float nv = max(dot(n, v), 0.05);
  float q = nh * nh * (a2 - 1.0) + 1.0;
  float k = a * 0.5;
  float visible = 0.25 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k));
  return a2 / (3.14159 * q * q) * visible * nl;
}

#ifdef CLOUDS
vec3 drift(vec3 d) {
  float s = sin(cloudDrift);
  float c = cos(cloudDrift);
  return vec3(c * d.x + s * d.z, d.y, c * d.z - s * d.x);
}
float cloudAt(vec3 d) {
  float raw = texture(extraMap, drift(d)).a;
  return smoothstep(0.92 - clouds.a, 1.4 - clouds.a, raw);
}
/** The same cover with edges torn by the fine structure of the clouds. */
float cloudNear(vec3 d, float detail, float near) {
  float raw = texture(extraMap, drift(d)).a;
  float torn = raw + (detail - 0.5) * 0.75;
  return mix(smoothstep(0.92 - clouds.a, 1.4 - clouds.a, raw),
    smoothstep(1.02 - clouds.a, 1.34 - clouds.a, torn), near);
}
#endif

void main() {
  vec3 up = normalize(vWorld - center);
  vec3 d = toLocal(up);
  vec3 toEye = eye - vWorld;
  float far = length(toEye);
  vec3 v = toEye / far;
  vec3 toSun = normalize(sunAt - vWorld);

  float near = smoothstep(9000.0, 1500.0, far);
#ifdef GAS
  // Fine curls: the picture of the bands is bent by the slopes of the cloud tops.
  vec4 decks = vec4(0.0, 0.0, 0.0, 0.5);
  if (near > 0.0) {
    vec3 stretch = vec3(1.0, 2.4, 1.0);
    vec3 p = d * radius * stretch;
    vec3 weights = triplanarWeights(d);
    decks = triplanar(cloudMap, p / 2600.0, weights) * 0.5 + triplanar(cloudMap, p.zxy / 640.0, weights.zxy).yzxw * 0.3
      + triplanar(cloudMap, p.yzx / 150.0, weights.yzx).zxyw * 0.2;
    d = normalize(d + (decks.xyz - d * dot(decks.xyz, d)) * 0.011 * near);
  }
#endif
  vec4 painted = texture(colorMap, d);
  vec3 albedo = painted.rgb * painted.rgb;
  float roughness = painted.a;
  vec4 slopes = texture(slopesMap, d);
  vec3 gradient = (slopes.xyz - 128.0 / 255.0) * 4.0;
  vec4 extra = texture(extraMap, d);
  float liquid = extra.g;
  float open = extra.b;
  gradient *= 1.0 - liquid;

  // Ground detail the maps cannot hold, added while the camera is close enough to see it.
  float bump = 0.0;
#ifdef GAS
  gradient += decks.xyz * 0.55 * near;
  albedo *= 1.0 + (decks.w - 0.5) * 1.1 * near;
#else
  if (near > 0.0) {
    vec3 p = d * radius;
    vec3 weights = triplanarWeights(d);
    vec3 fine = vec3(0.0);
    vec4 wide = triplanar(detailMap, p * detailScale / 1150.0, weights);
    vec4 middle = triplanar(detailMap, p.yzx * detailScale / 213.0, weights.yzx);
    vec4 small = triplanar(detailMap, p.zxy * detailScale / 39.0, weights.zxy);
    fine = wide.xyz * 0.9 + middle.zxy * 0.8 + small.yzx * 0.65;
    bump = wide.w * 0.5 + middle.w * 0.32 + small.w * 0.18 - 0.5;
    fine -= d * dot(fine, d);
    gradient += fine * near * mix(0.75, 0.0, liquid);
    float tone = 1.0 + bump * 1.5 * near * (1.0 - liquid);
    albedo *= clamp(tone, 0.35, 1.7);
    roughness = clamp(roughness - bump * 0.22 * near, 0.08, 1.0);
  }
#endif
#ifdef WATER
  if (liquid > 0.01) {
    // Two sets of waves that run across each other, flat from far away.
    vec3 p = d * radius;
    vec3 weights = triplanarWeights(d);
    vec3 waves = triplanar(waterMap, (p + vec3(time * 6.0, 0.0, time * 4.0)) / 420.0, weights).xyz
      + triplanar(waterMap, (p.zxy - vec3(time * 4.0, time * 2.0, 0.0)) / 97.0, weights.zxy).yzx * 0.8;
    waves -= d * dot(waves, d);
    gradient += waves * 0.16 * liquid * smoothstep(7000.0, 500.0, far);
  }
#endif
  vec3 n = normalize(d - gradient);
  n = normalize(localX * n.x + localY * n.y + localZ * n.z);

  float rise = dot(up, toSun);
  // Slopes that face the sun stay dark once the sun is below their horizon.
  float day = smoothstep(-0.06, 0.09, rise);
  vec3 sun = sunColor;
#ifdef AIR
  sun *= sunThroughAir(rise);
#endif
#ifdef RINGS
  {
    float along = dot(center - vWorld, ringNormal) / dot(toSun, ringNormal);
    if (along > 0.0) {
      float r = length(vWorld + toSun * along - center) / radius;
      float s = (r - ringRadii.x) / (ringRadii.y - ringRadii.x);
      if (s > 0.0 && s < 1.0) sun *= 1.0 - texture(ringMap, vec2(s, 0.5)).r * ringOpacity * 0.85;
    }
  }
#endif
  float cloudCover = 0.0;
#ifdef CLOUDS
  vec3 localSun = toLocal(toSun);
  vec3 localView = toLocal(v);
  // The layer floats above the ground: its picture shifts with the eye, its shadow with the sun.
  float lift = 0.009;
  vec3 cloudPoint = normalize(d + localView * (lift / max(dot(d, localView), 0.18)));
  vec4 tops = vec4(0.0, 0.0, 0.0, 0.5);
  if (near > 0.0) {
    vec3 cp = drift(cloudPoint) * radius;
    vec3 weights = triplanarWeights(cloudPoint);
    tops = triplanar(cloudMap, cp / 1500.0, weights) * 0.55 + triplanar(cloudMap, cp.zxy / 390.0, weights.zxy).yzxw * 0.3
      + triplanar(cloudMap, cp.yzx / 92.0, weights.yzx).zxyw * 0.15;
  }
  cloudCover = cloudNear(cloudPoint, tops.w, near);
  vec3 flatSun = localSun - d * dot(localSun, d);
  float shadow = cloudAt(normalize(d + flatSun * 0.016 / max(rise, 0.25)));
  sun *= 1.0 - shadow * 0.72;
#endif
  float cosine = max(dot(n, toSun), 0.0);
  // Dust and rock scatter light back to its source, which flattens the shading.
  float rough = mix(1.0, 0.72 + 0.28 * pow(max(1.0 - dot(n, v), 0.0), 2.0), roughness);
  vec3 ambient = textureLod(skyLight, n, 6.0).rgb;
  vec3 color = albedo * (sun * cosine * day * rough * mix(0.6, 1.0, open) + ambient * open * 2.6);
#ifdef SECOND_SUN
  vec3 toSecond = normalize(secondSunAt - vWorld);
  color += albedo * secondSunColor * max(dot(n, toSecond), 0.0) * smoothstep(-0.06, 0.09, dot(up, toSecond)) * open;
#endif
  float gloss = sunGloss(n, v, toSun, roughness) * day;
  float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  float shine = max(liquid, smoothstep(0.55, 0.2, roughness) * 0.4);
  color += sun * gloss * mix(0.04, 0.35 + fresnel, shine) * 3.0;
  color += textureLod(skyLight, reflect(-v, n), 1.0 + roughness * 6.0).rgb * fresnel * shine
    * (1.0 - 0.75 * roughness);

#ifdef LAVA
  float heat = extra.r;
  if (near > 0.0) {
    // A cooling skin floats on the melt; its plates leave bright seams between them.
    float skin = smoothstep(-0.06, 0.07, bump);
    float seams = 1.0 - skin;
    heat = mix(heat, clamp(heat * (0.3 + 1.05 * seams) + seams * 0.16 * smoothstep(0.03, 0.25, heat), 0.0, 1.0), near);
  }
  float flicker = 0.88 + 0.24 * noise(d * 40.0 + vec3(0.0, time * 0.12, 0.0));
  vec3 melt = glowColor * pow(heat, 1.5) * 3.8;
  melt += vec3(1.0, 0.6, 0.18) * smoothstep(0.5, 1.0, heat) * 2.6;
  color += melt * glowAmount * flicker;
#elif defined(CITIES)
  float dark = smoothstep(0.07, -0.1, rise);
  float blocks = near > 0.0 ? mix(1.0, smoothstep(-0.12, 0.3, bump) * 2.4, near) : 1.0;
  color += glowColor * extra.r * extra.r * dark * blocks * glowAmount * 5.0;
#elif defined(GAS)
  // Storms light up the cloud decks from inside, best seen on the dark side.
  for (int i = 0; i < ${String(BOLT_COUNT)}; i++) {
    if (bolts[i].w <= 0.0) continue;
    float away = length(d - bolts[i].xyz) / 0.085;
    float decks = 0.35 + 1.6 * abs(noise(d * 34.0 + bolts[i].xyz * 9.0));
    color += glowColor * bolts[i].w * exp(-away * away * 1.6) * decks * mix(0.25, 1.0, smoothstep(0.3, -0.1, rise));
  }
#else
  float dark = mix(0.35, 1.0, smoothstep(0.25, -0.1, rise));
  float breath = 0.75 + 0.35 * noise(d * 7.0 + vec3(0.0, time * 0.1, 0.0));
  color += glowColor * pow(extra.r, 1.5) * glowAmount * dark * breath * 1.9;
#endif

#ifdef CLOUDS
  if (cloudCover > 0.003) {
    // Thicker towards the sun means this side lies in its own shade.
    float toward = cloudAt(normalize(cloudPoint + flatSun * 0.007));
    float shade = clamp(1.0 - (toward - cloudCover) * 0.9 - cloudCover * 0.12, 0.25, 1.15);
    // Each head has a bright side and a shaded side, and sinks into shadow at its foot.
    vec3 heads = tops.xyz - d * dot(tops.xyz, d);
    float relief = clamp(1.0 - dot(heads, localSun) * 1.7, 0.3, 1.6) * mix(0.62, 1.12, smoothstep(0.25, 0.75, tops.w));
    shade *= mix(1.0, relief, near);
    vec3 sunOnCloud = sunColor;
#ifdef AIR
    sunOnCloud *= sunThroughAir(rise + 0.03);
#endif
    float lit = smoothstep(-0.12, 0.35, rise) * (0.35 + 0.65 * max(rise, 0.0));
    vec3 cloudLight = clouds.rgb * (sunOnCloud * lit * shade * 0.85 + ambient * 0.8);
    color = mix(color, cloudLight, cloudCover * 0.94);
  }
#endif

#ifdef AIR
  vec3 o = (eye - center) / radius;
  vec3 ray = -v;
  vec2 shell = crossSphere(o, ray, 1.0 + airShape.x);
  float t1 = far / radius;
  vec3 through = vec3(1.0);
  if (shell.y > shell.x) {
    vec3 glow = airLight(o, ray, max(shell.x, 0.0), t1, toSun, sunColor, 9, through);
    color = color * through + glow;
  }
#endif
  gl_FragColor = vec4(color, 1.0);
}`;

export const SHELL_VERTEX = `
precision highp float;
attribute vec3 position;
uniform mat4 viewProjection;
uniform vec3 center;
uniform float size;
varying vec3 vWorld;
void main() {
  vWorld = center + position * size;
  gl_Position = viewProjection * vec4(vWorld, 1.0);
}`;

/** The far side of the air shell: only rays that pass beside the ground get here. */
export const SHELL_FRAGMENT = `
precision highp float;
${ATMOSPHERE_GLSL}
uniform mat4 viewProjection;
uniform vec3 center;
uniform vec3 eye;
uniform float radius;
uniform vec3 sunAt;
uniform vec3 sunColor;
varying vec3 vWorld;
void main() {
  vec3 ray = normalize(vWorld - eye);
  vec3 o = (eye - center) / radius;
  vec2 shell = crossSphere(o, ray, 1.0 + airShape.x);
  if (shell.x > shell.y || shell.y < 0.0) discard;
  vec2 ground = crossSphere(o, ray, 0.994);
  float t1 = shell.y;
  if (ground.y > ground.x && ground.x > 0.0) t1 = ground.x;
  vec3 through = vec3(1.0);
  vec3 toSun = normalize(sunAt - center);
  vec3 glow = airLight(o, ray, max(shell.x, 0.0), t1, toSun, sunColor, 16, through);
  // The air counts as standing just behind the point where the ray passes closest to the ground.
  // With the depth of the far wall instead, rocks at the horizon would be half covered.
  float stand = min(max(-dot(o, ray) + 0.14, shell.y * 0.5), shell.y);
  vec4 clip = viewProjection * vec4(eye + ray * stand * radius, 1.0);
  gl_FragDepth = clamp(clip.z / clip.w * 0.5 + 0.5, 0.0, 1.0);
  gl_FragColor = vec4(glow, 1.0 - dot(through, vec3(0.3333)));
}`;

export const RING_VERTEX = `
precision highp float;
attribute vec3 position;
uniform mat4 viewProjection;
uniform vec3 center;
uniform vec3 ringX;
uniform vec3 ringZ;
uniform vec2 ringRadii;
uniform float radius;
varying vec3 vWorld;
void main() {
  // Slightly wider than the ring, because the straight edges of the mesh cut its circle.
  float r = mix(ringRadii.x * 0.985, ringRadii.y * 1.015, position.x) * radius;
  float phi = position.y * 6.2831853;
  vWorld = center + (ringX * cos(phi) + ringZ * sin(phi)) * r;
  gl_Position = viewProjection * vec4(vWorld, 1.0);
}`;

export const RING_FRAGMENT = `
precision highp float;
precision highp int;
${NOISE_GLSL}
uniform sampler2D ringMap;
uniform vec3 center;
uniform vec3 eye;
uniform float radius;
uniform vec3 ringNormal;
uniform vec2 ringRadii;
uniform vec3 color;
uniform vec3 tint;
uniform float opacity;
uniform float seed;
uniform vec3 sunAt;
uniform vec3 sunColor;
varying vec3 vWorld;

/** Fine grooves that only show from close by; fades out before it can shimmer. */
float grooves(float s, float freq, float width) {
  float n = noise(vec3(s * freq, seed, 0.5));
  return n * smoothstep(0.6, 0.15, width * freq);
}

void main() {
  vec3 rel = vWorld - center;
  float r = length(rel) / radius;
  float s = (r - ringRadii.x) / (ringRadii.y - ringRadii.x);
  if (s < 0.0 || s > 1.0) discard;
  vec4 profile = texture(ringMap, vec2(s, 0.5));
  float width = fwidth(s);
  float fine = grooves(s, 420.0, width) + grooves(s, 1300.0, width) * 0.8 + grooves(s, 5200.0, width) * 0.6;
  float density = clamp(profile.r * (1.0 + fine * 0.75), 0.0, 1.0);
  vec3 toEye = eye - vWorld;
  float far = length(toEye);
  vec3 v = toEye / far;
  vec3 toSun = normalize(sunAt - vWorld);
  float slant = abs(dot(v, ringNormal));
  // Seen edge on, a ring is denser.
  float alpha = 1.0 - pow(1.0 - min(density * opacity, 0.985), 1.0 / max(slant, 0.12) * 0.55 + 0.45);
  // Close by it dissolves into dust between the rocks of the belt.
  alpha *= mix(0.015, 1.0, smoothstep(350.0, 3200.0, far));

  float side = dot(v, ringNormal) * dot(toSun, ringNormal);
  float mu = dot(-v, toSun);
  float back = 0.6 + 0.4 * max(-mu, 0.0);
  float ahead = pow(max(mu, 0.0), 6.0) * 2.2 * (1.0 - density * 0.6);
  float lit = (side > 0.0 ? back : mix(0.42, 0.12, density)) + ahead;
  // The shadow of the planet falls across the ring.
  float along = dot(rel, toSun);
  float miss = length(rel - toSun * along) / radius;
  float shade = along < 0.0 ? smoothstep(0.985, 1.02, miss) : 1.0;
  vec3 body = mix(color, tint, profile.g) * (0.75 + 0.5 * profile.b);
  vec3 light = body * (sunColor * lit * shade * 0.8 + 0.012);
  gl_FragColor = vec4(light * alpha, alpha);
}`;
