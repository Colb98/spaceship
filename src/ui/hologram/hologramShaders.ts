/** Shared by the surfaces and the edge lines of the hologram. */
const COMMON = `
precision highp float;
uniform float time;
uniform float glitch;
uniform float broken;
uniform float flash;
uniform vec3 colour;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
        mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
        mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}`;

/** `lift` moves lines towards the eye, so they are not cut by the surface they lie on. */
export const partVertexSource = `
${COMMON}
attribute vec3 position;
attribute vec3 normal;
uniform mat4 world;
uniform mat4 view;
uniform mat4 projection;
uniform float lift;
varying vec3 vNormal;
varying vec3 vEye;
varying vec3 vShip;
void main() {
  vec4 eye = view * world * vec4(position, 1.0);
  // Interference shifts whole bands of the picture sideways.
  float band = floor(eye.y * 2.2 + time * 13.0);
  eye.x += (hash(vec3(band, floor(time * 24.0), 3.0)) - 0.5) * glitch * 2.4;
  eye.xyz *= 1.0 - lift;
  vNormal = mat3(view) * mat3(world) * normal;
  vEye = eye.xyz;
  vShip = position;
  gl_Position = projection * eye;
}`;

export const surfaceFragmentSource = `
${COMMON}
varying vec3 vNormal;
varying vec3 vEye;
varying vec3 vShip;
void main() {
  vec3 n = normalize(vNormal);
  float facing = abs(dot(n, normalize(vEye)));
  float rim = pow(1.0 - facing, 2.4);
  float form = 0.25 + 0.75 * abs(n.y);
  float scan = 0.72 + 0.28 * sin(gl_FragCoord.y * 2.1 - time * 5.0);
  float sweep = exp(-24.0 * abs(fract(vShip.z * 0.045 - time * 0.16) - 0.5));
  float light = (0.24 * form + 0.8 * rim + 0.16 * sweep) * scan;

  // A broken part keeps only scraps of its outline.
  float scraps = step(0.56, noise(vShip * 1.7 + floor(time * 3.0) * 0.07));
  light = mix(light, 0.7 * rim * scraps + 0.05, broken);
  vec3 c = mix(colour, vec3(1.0), 0.25 * rim) * light;
  float alpha = mix(0.5, 0.34, broken) + 0.4 * light;

  c = mix(c, vec3(1.0), flash * (0.35 + 0.65 * rim));
  alpha = mix(alpha, 1.0, flash * 0.6);
  // Dark glass inside the shape keeps it readable in front of a bright sky.
  vec3 glass = vec3(0.012, 0.035, 0.05) * alpha;
  gl_FragColor = vec4(c + glass, min(alpha, 1.0));
}`;

export const edgeFragmentSource = `
${COMMON}
varying vec3 vNormal;
varying vec3 vEye;
varying vec3 vShip;
void main() {
  float gaps = step(0.4, noise(vShip * 2.6 + floor(time * 2.0) * 0.11));
  float shown = mix(1.0, gaps, broken);
  float light = mix(0.92, 0.85, broken) * shown;
  vec3 c = mix(colour, vec3(1.0), 0.18 + flash * 0.8) * light;
  gl_FragColor = vec4(c, light);
}`;

/** Shell around the ship. As the shield drains, cells drop out until nothing is left. */
export const shieldFragmentSource = `
${COMMON}
uniform float shield;
uniform float hit;
varying vec3 vNormal;
varying vec3 vEye;
varying vec3 vShip;
void main() {
  float facing = abs(dot(normalize(vNormal), normalize(vEye)));
  float rim = pow(1.0 - facing, 4.4);
  float cell = noise(vShip * 0.85 + vec3(0.0, time * 0.12, 0.0));
  float up = smoothstep(cell - 0.12, cell + 0.12, shield * 1.24 - 0.12);
  float light = (rim * 0.85 + 0.025) * up * (0.6 + 0.4 * shield);
  light += hit * (rim * 0.9 + 0.12) * step(0.02, shield);
  gl_FragColor = vec4(mix(colour, vec3(1.0), hit * 0.6) * light, light * 0.5);
}`;

export const quadVertexSource = `
precision highp float;
attribute vec3 position;
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** Puts the finished picture over the game, on a soft dark patch. */
export const composeFragmentSource = `
precision highp float;
uniform sampler2D picture;
uniform float visibility;
varying vec2 vUv;
void main() {
  vec2 d = (vUv - 0.5) * 2.0;
  // A close-up runs past the window: let it fade instead of ending in a straight cut.
  vec4 c = texture2D(picture, vUv) * smoothstep(1.0, 0.74, max(abs(d.x), abs(d.y)));
  float shade = 0.8 * smoothstep(1.0, 0.25, length(d));
  float back = shade * (1.0 - c.a);
  gl_FragColor = vec4(c.rgb + vec3(0.008, 0.022, 0.032) * back, c.a + back) * visibility;
}`;
