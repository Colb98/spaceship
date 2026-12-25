import { Constants } from '@babylonjs/core/Engines/constants';
import type { Engine } from '@babylonjs/core/Engines/engine';
import '@babylonjs/core/Engines/Extensions/engine.readTexture';
import '@babylonjs/core/Materials/Textures/baseTexture.polynomial';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { HDRFiltering } from '@babylonjs/core/Materials/Textures/Filtering/hdrFiltering';
import { CubeMapToSphericalPolynomialTools } from '@babylonjs/core/Misc/HighDynamicRange/cubemapToSphericalPolynomial';

import type { PlanetDescription, SystemDescription } from '@/world/gen/types';

import type { BakedTexture, Baker, BakeProgram } from './CubeBaker';
import { BLACK_HOLE_GLSL } from './glsl/blackHole';
import { NOISE_GLSL } from './glsl/noise';
import { setRgb, setVec3 } from './shaderBinding';
import { BLACK_HOLE_UNIFORMS, setHoleUniforms } from './Sky';

const MAX_BODIES = 6;
/** Size of the mip level used for diffuse light. */
const IRRADIANCE_SIZE = 16;
/** Samples per texel of the prefilter. The sky is soft, so this few leave no noise. */
const FILTER_SAMPLES = 512;

/**
 * What a hull reflects: the sky, the glow around the stars and the lit planets. The star discs
 * themselves are left out, because the directional light already gives their highlight.
 */
const fragment = `
${NOISE_GLSL}
varying vec3 vDirection;
uniform samplerCube sky;
uniform float level;
uniform vec4 stars[2];
uniform vec3 starColors[2];
uniform vec4 bodies[${String(MAX_BODIES)}];
uniform vec3 bodyColors[${String(MAX_BODIES)}];
uniform vec3 sunAt;
uniform vec3 sunColor;
#ifdef BLACK_HOLE
${BLACK_HOLE_GLSL}
#endif
void main() {
  vec3 d = normalize(vDirection);
  vec4 front = vec4(0.0, 0.0, 0.0, 1.0);
#ifdef BLACK_HOLE
  front = lookAtHole(vec3(0.0), d);
#endif
  vec3 color = front.rgb + texture(sky, d).rgb * front.a;
#ifndef BLACK_HOLE
  for (int i = 0; i < 2; i++) {
    float angle = acos(clamp(dot(d, stars[i].xyz), -1.0, 1.0));
    float r = max(angle / max(stars[i].w, 0.001), 1.0);
    color += starColors[i] * (1.6 / (r * r) + 0.05 * exp(-angle * 2.2));
  }
#endif
  for (int i = 0; i < ${String(MAX_BODIES)}; i++) {
    float radius = bodies[i].w;
    if (radius <= 0.0) continue;
    vec3 center = bodies[i].xyz;
    float b = dot(center, d);
    float c = dot(center, center) - radius * radius;
    float h = b * b - c;
    if (h <= 0.0 || b <= 0.0) continue;
    vec3 n = normalize(d * (b - sqrt(h)) - center);
    float lit = max(dot(n, normalize(sunAt - center)) * 0.94 + 0.06, 0.0);
    color = bodyColors[i] * (sunColor * lit * 0.32 + 0.02);
  }
  gl_FragColor = vec4(color * level, 1.0);
}`;

export function createEnvironmentProgram(baker: Baker, hasHole: boolean): BakeProgram {
  return baker.program({
    name: 'environment',
    fragment,
    uniforms: [
      'level',
      'stars',
      'starColors',
      'bodies',
      'bodyColors',
      'sunAt',
      'sunColor',
      ...BLACK_HOLE_UNIFORMS,
    ],
    samplers: ['sky', 'discMap'],
    defines: hasHole ? ['BLACK_HOLE'] : [],
  });
}

/** Renders and prefilters the reflections of a system, as `scene.environmentTexture` needs it. */
export async function bakeEnvironment(
  baker: Baker,
  program: BakeProgram,
  into: BakedTexture,
  sky: BaseTexture,
  streaks: BaseTexture | undefined,
  system: SystemDescription,
  engine: Engine,
): Promise<void> {
  const { star, planets } = system;
  const stars = new Float32Array(8);
  const starColors = new Float32Array(6);
  [star, star.companion].forEach((sun, i) => {
    if (!sun) return;
    const { direction } = sun;
    stars.set([direction.x, direction.y, direction.z, sun.radius / sun.distance], i * 4);
    starColors.set(sun.color, i * 3);
  });
  const bodies = new Float32Array(MAX_BODIES * 4);
  const bodyColors = new Float32Array(MAX_BODIES * 3);
  // Far planets first, so near ones cover them.
  [...planets]
    .sort((a, b) => distanceSquared(b) - distanceSquared(a))
    .slice(-MAX_BODIES)
    .forEach((planet, i) => {
      const { position, radius, palette } = planet;
      bodies.set([position.x, position.y, position.z, radius], i * 4);
      bodyColors.set(palette.mid, i * 3);
    });
  baker.bake(program, into, (effect) => {
    effect.setTexture('sky', sky);
    effect.setFloat('level', system.ambient);
    effect.setFloatArray4('stars', stars);
    effect.setFloatArray3('starColors', starColors);
    effect.setFloatArray4('bodies', bodies);
    effect.setFloatArray3('bodyColors', bodyColors);
    setVec3(effect, 'sunAt', star.position);
    setRgb(effect, 'sunColor', [
      star.color[0] * star.light,
      star.color[1] * star.light,
      star.color[2] * star.light,
    ]);
    if (streaks) {
      setHoleUniforms(effect, star);
      effect.setTexture('discMap', streaks);
    }
  });

  const { texture } = into;
  const level = Math.log2(into.size / IRRADIANCE_SIZE);
  const read = (face: number): Promise<ArrayBufferView> | null =>
    texture.readPixels(face, level, null, false);
  const faces = await Promise.all([read(0), read(1), read(2), read(3), read(4), read(5)]);
  const [right, left, up, down, front, back] = faces;
  if (right && left && up && down && front && back) {
    const polynomial = CubeMapToSphericalPolynomialTools.ConvertCubeMapToSphericalPolynomial({
      size: IRRADIANCE_SIZE,
      right,
      left,
      up,
      down,
      front,
      back,
      format: Constants.TEXTUREFORMAT_RGBA,
      type: Constants.TEXTURETYPE_FLOAT,
      gammaSpace: false,
    });
    await new HDRFiltering(engine, { quality: FILTER_SAMPLES }).prefilter(texture);
    texture.sphericalPolynomial = polynomial;
  }
}

function distanceSquared({ position: { x, y, z } }: PlanetDescription): number {
  return x * x + y * y + z * z;
}
