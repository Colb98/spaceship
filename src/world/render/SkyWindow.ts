import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector2 } from '@babylonjs/core/Maths/math.vector';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Rgb, StarDescription, SystemDescription, Vec3 } from '@/world/gen/types';

import { NOISE_GLSL } from './glsl/noise';
import { STARS_GLSL } from './glsl/stars';

/** Planets and moons a window can show: those that look largest from where it looks. */
const PLANETS = 4;
const SUNS = 2;

const each = (line: (i: string) => string): string =>
  Array.from({ length: PLANETS }, (_, i) => line(String(i))).join('\n');

/**
 * `lookInto(origin, direction)` gives the light that arrives from any direction at any place of
 * the system: gas, stars, suns, and planets with their real surfaces. Rocks and ships are missing.
 */
export const SKY_WINDOW_GLSL = `
${NOISE_GLSL}
${STARS_GLSL}
uniform samplerCube windowSky;
${each((i) => `uniform samplerCube windowMap${i};`)}
/** centre, radius */
uniform vec4 windowPlanets[${String(PLANETS)}];
/** Local X, Y and Z of each planet; in w the inner radius, outer radius and opacity of its rings. */
uniform vec4 windowAxes[${String(PLANETS * 3)}];
/** colour and strength of the air */
uniform vec4 windowAir[${String(PLANETS)}];
uniform vec4 windowRings[${String(PLANETS)}];
/** centre, radius */
uniform vec4 windowSuns[${String(SUNS)}];
uniform vec4 windowSunColors[${String(SUNS)}];
/** number of stars, angular size of a pixel */
uniform vec2 windowStars;

vec3 windowSurface(int i, vec3 d, float lod) {
  vec3 c = vec3(0.0);
  ${each((i) => `if (i == ${i}) c = textureLod(windowMap${i}, d, lod).rgb;`)}
  return c * c;
}
vec3 lookInto(vec3 origin, vec3 d) {
  vec4 gas = textureLod(windowSky, d, 0.0);
  vec3 color = gas.rgb + starField(d, windowStars.x, windowStars.y) * gas.a * gas.a;
  for (int i = 0; i < ${String(SUNS)}; i++) {
    if (windowSuns[i].w <= 0.0) continue;
    vec3 way = windowSuns[i].xyz - origin;
    float far = length(way);
    float size = windowSuns[i].w / far;
    float off = acos(clamp(dot(way / far, d), -1.0, 1.0)) / size;
    color += windowSunColors[i].rgb * (smoothstep(1.04, 0.96, off) * 7.0 + 1.6 * exp(-max(off - 1.0, 0.0) * 1.7) + 0.1 / (1.0 + off * off * 0.04));
  }
  float nearest = 1e9;
  for (int i = 0; i < ${String(PLANETS)}; i++) {
    float radius = windowPlanets[i].w;
    if (radius <= 0.0) break;
    vec3 way = origin - windowPlanets[i].xyz;
    float b = dot(way, d);
    float miss = dot(way, way) - b * b;
    vec3 sun = normalize(windowSuns[0].xyz - windowPlanets[i].xyz);
    float hit = 1e9;
    if (b < 0.0 && miss < radius * radius) {
      float t = -b - sqrt(radius * radius - miss);
      if (t > 0.0 && t < nearest) {
        nearest = hit = t;
        vec3 n = (way + d * t) / radius;
        vec3 at = vec3(dot(n, windowAxes[i * 3].xyz), dot(n, windowAxes[i * 3 + 1].xyz), dot(n, windowAxes[i * 3 + 2].xyz));
        float lod = clamp(log2(windowStars.y * t / radius * 420.0), 0.0, 6.0);
        float day = smoothstep(-0.06, 0.9, dot(n, sun));
        color = windowSurface(i, at, lod) * windowSunColors[0].rgb * day * 2.4;
        float edge = pow(1.0 - max(-dot(n, d), 0.0), 3.0);
        color += windowAir[i].rgb * windowAir[i].w * edge * smoothstep(-0.25, 0.5, dot(n, sun)) * 1.5;
      }
    } else if (b < 0.0) {
      // Air above the edge.
      float over = sqrt(miss) / radius - 1.0;
      vec3 n = normalize(way - d * b);
      color += windowAir[i].rgb * windowAir[i].w * exp(-over * 42.0) * smoothstep(-0.25, 0.5, dot(n, sun)) * 0.9;
    }
    float outer = windowAxes[i * 3 + 1].w;
    if (outer > 0.0) {
      vec3 axis = windowAxes[i * 3 + 1].xyz;
      float t = -dot(way, axis) / dot(d, axis);
      if (t > 0.0 && t < hit) {
        float r = length(way + d * t);
        float inner = windowAxes[i * 3].w;
        float x = (r - inner) / (outer - inner);
        float bands = 0.55 + 0.45 * sin(x * 41.0) * sin(x * 17.0 + 1.0);
        float cover = step(0.0, x) * step(x, 1.0) * bands * windowAxes[i * 3 + 2].w;
        color = mix(color, windowRings[i].rgb * windowSunColors[0].rgb * 1.1, cover);
      }
    }
  }
  return color;
}
`;

const UNIFORMS = [
  'windowPlanets',
  'windowAxes',
  'windowAir',
  'windowRings',
  'windowSuns',
  'windowSunColors',
  'windowStars',
];
const SAMPLERS = [
  'windowSky',
  ...Array.from({ length: PLANETS }, (_, i) => `windowMap${String(i)}`),
];

/** Names to declare on a material that includes `SKY_WINDOW_GLSL`. */
export const SKY_WINDOW_INPUTS = { uniforms: UNIFORMS, samplers: SAMPLERS };

/** What a window needs to know about one planet. The axes turn with the planet. */
export interface PlanetLook {
  center: Vector3;
  radius: number;
  colorMap: BaseTexture;
  localX: Vector3;
  axisY: Vector3;
  localZ: Vector3;
  air: { color: Rgb; density: number } | null;
  /** Radii in planet radii. */
  rings: { inner: number; outer: number; color: Rgb; opacity: number } | null;
}

/** Gives other views of the world the sky, the suns and the planets of the system. */
export class SkyWindow {
  constructor(
    private readonly description: SystemDescription,
    private readonly sky: BaseTexture,
    private readonly planets: readonly PlanetLook[],
  ) {}

  /** Only the gas of the sky, as `windowSky`: for cheap views that need no `lookInto`. */
  bindSky(material: ShaderMaterial): void {
    material.setTexture('windowSky', this.sky);
  }

  /** Connects a material for looking from about `from`. Call it again when that place changes. */
  bind(material: ShaderMaterial, from: Vec3, pixel: number): void {
    const { description, sky } = this;
    const size = ({ center, radius }: PlanetLook): number =>
      radius / Math.hypot(center.x - from.x, center.y - from.y, center.z - from.z);
    const shown = [...this.planets].sort((a, b) => size(b) - size(a)).slice(0, PLANETS);
    const spheres: number[] = [];
    const axes: number[] = [];
    const air: number[] = [];
    const rings: number[] = [];
    for (let i = 0; i < PLANETS; i++) {
      const planet = shown[i];
      // Samplers must not stay empty, even where the loop ends before them.
      material.setTexture(`windowMap${String(i)}`, planet?.colorMap ?? sky);
      spheres.push(...(planet ? [...planet.center.asArray(), planet.radius] : NOTHING));
      const { localX, axisY, localZ } = planet ?? {};
      axes.push(
        ...(localX?.asArray() ?? NO_AXIS),
        (planet?.rings?.inner ?? 0) * (planet?.radius ?? 0),
      );
      axes.push(
        ...(axisY?.asArray() ?? NO_AXIS),
        (planet?.rings?.outer ?? 0) * (planet?.radius ?? 0),
      );
      axes.push(...(localZ?.asArray() ?? NO_AXIS), planet?.rings?.opacity ?? 0);
      air.push(...(planet?.air ? [...planet.air.color, Math.min(1, planet.air.density)] : NOTHING));
      rings.push(...(planet?.rings ? [...planet.rings.color, 1] : NOTHING));
    }
    const { star } = description;
    const suns: number[] = [];
    const colors: number[] = [];
    // A black hole bends its own light, which a window cannot repeat.
    const list: (StarDescription | null)[] = [star.disc ? null : star, star.companion];
    for (let i = 0; i < SUNS; i++) {
      const sun = list[i];
      suns.push(...(sun ? [sun.position.x, sun.position.y, sun.position.z, sun.radius] : NOTHING));
      colors.push(...(sun ? [...sun.color, 1] : NOTHING));
    }
    material.setTexture('windowSky', sky);
    material.setArray4('windowPlanets', spheres);
    material.setArray4('windowAxes', axes);
    material.setArray4('windowAir', air);
    material.setArray4('windowRings', rings);
    material.setArray4('windowSuns', suns);
    material.setArray4('windowSunColors', colors);
    material.setVector2('windowStars', new Vector2(description.nebula.stars, pixel));
  }
}

const NOTHING = [0, 0, 0, 0];
const NO_AXIS = [0, 0, 0];
