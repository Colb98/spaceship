import { Constants } from '@babylonjs/core/Engines/constants';
import type { Effect } from '@babylonjs/core/Materials/effect';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector2, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';

import type { NebulaDescription, StarDescription, Vec3 } from '@/world/gen/types';
import { cross, normalize, planeAxes } from '@/world/gen/vec';

import type { BakedTexture, Baker, BakeProgram } from './CubeBaker';
import { BLACK_HOLE_GLSL } from './glsl/blackHole';
import { MAX_LOBES, MAX_NEBULA_LIGHTS, NEBULA_FRAGMENT } from './glsl/nebula';
import { NOISE_GLSL } from './glsl/noise';
import { STARS_GLSL } from './glsl/stars';
import { createQuad } from './quad';
import { setRgb, setVec3 } from './shaderBinding';
import type { ViewState } from './ViewState';

const vertexSource = `
precision highp float;
attribute vec3 position;
uniform vec3 rayRight;
uniform vec3 rayUp;
uniform vec3 forward;
varying vec3 vRay;
void main() {
  vRay = forward + rayRight * position.x + rayUp * position.y;
  // On the far plane, behind everything.
  gl_Position = vec4(position.xy, 0.9999999, 1.0);
}`;

const fragmentSource = `
precision highp float;
precision highp int;
${NOISE_GLSL}
${STARS_GLSL}
uniform samplerCube sky;
uniform float amount;
uniform float pixel;
varying vec3 vRay;
#ifdef BLACK_HOLE
uniform vec3 eye;
${BLACK_HOLE_GLSL}
#endif
void main() {
  vec3 d = normalize(vRay);
  vec4 front = vec4(0.0, 0.0, 0.0, 1.0);
#ifdef BLACK_HOLE
  front = lookAtHole(eye, d);
#endif
  vec4 gas = texture(sky, d);
  vec3 back = gas.rgb + starField(d, amount, pixel) * gas.a * gas.a;
  gl_FragColor = vec4(front.rgb + back * front.a, 1.0);
}`;

export const BLACK_HOLE_UNIFORMS = [
  'holeCenter',
  'holeRadius',
  'discX',
  'discY',
  'discZ',
  'discRadii',
  'discHot',
  'discCool',
  'discTime',
  'discPixel',
];

/** Works for materials and for effects of the baker, which share these setters. */
interface UniformTarget {
  setVector2(name: string, value: Vector2): unknown;
  setVector3(name: string, value: Vector3): unknown;
  setFloat(name: string, value: number): unknown;
}

export function setHoleUniforms(target: UniformTarget, hole: StarDescription): void {
  if (!hole.disc) return;
  const { disc } = hole;
  const [x] = planeAxes(disc.normal);
  const z = normalize(cross(x, disc.normal));
  const vector = (v: Vec3): Vector3 => new Vector3(v.x, v.y, v.z);
  target.setVector3('holeCenter', vector(hole.position));
  target.setFloat('holeRadius', hole.radius);
  target.setVector3('discX', vector(x));
  target.setVector3('discY', vector(disc.normal));
  target.setVector3('discZ', vector(z));
  target.setVector2('discRadii', new Vector2(disc.inner, disc.outer));
  target.setVector3('discHot', new Vector3(...disc.hot));
  target.setVector3('discCool', new Vector3(...disc.cool));
  target.setFloat('discTime', 0);
  target.setFloat('discPixel', 0.004);
}

/** Compiles the nebula shader. Shared by all systems loaded with the same baker. */
export function createNebulaProgram(baker: Baker, hasRift: boolean): BakeProgram {
  return baker.program({
    name: 'nebula',
    fragment: NEBULA_FRAGMENT,
    uniforms: [
      'deep',
      'thin',
      'dense',
      'accent',
      'offset',
      'shape',
      'shape2',
      'bandNormal',
      'contrast',
      'riftAt',
      'riftAlong',
      'riftColor',
      'lobes',
      'lobeStrength',
      'lights',
      'lightColors',
    ],
    defines: hasRift ? ['RIFT'] : [],
  });
}

export function bakeNebula(
  baker: Baker,
  program: BakeProgram,
  into: BakedTexture,
  nebula: NebulaDescription,
): void {
  const lobes = new Float32Array(MAX_LOBES * 4);
  const lobeStrength = new Float32Array(MAX_LOBES);
  nebula.lobes.slice(0, MAX_LOBES).forEach(({ direction, size, strength }, i) => {
    lobes.set([direction.x, direction.y, direction.z, size], i * 4);
    lobeStrength[i] = strength;
  });
  const lights = new Float32Array(MAX_NEBULA_LIGHTS * 4);
  const lightColors = new Float32Array(MAX_NEBULA_LIGHTS * 3);
  nebula.lights.slice(0, MAX_NEBULA_LIGHTS).forEach(({ direction, depth, color, intensity }, i) => {
    lights.set([direction.x, direction.y, direction.z, depth], i * 4);
    lightColors.set([color[0] * intensity, color[1] * intensity, color[2] * intensity], i * 3);
  });
  baker.bake(program, into, (effect: Effect) => {
    setRgb(effect, 'deep', nebula.deep);
    setRgb(effect, 'thin', nebula.thin);
    setRgb(effect, 'dense', nebula.dense);
    setRgb(effect, 'accent', nebula.accent);
    setVec3(effect, 'offset', nebula.noiseOffset);
    effect.setFloat4('shape', nebula.brightness, nebula.coverage, nebula.scale, nebula.turbulence);
    effect.setFloat4(
      'shape2',
      nebula.filaments,
      nebula.dust,
      nebula.band.strength,
      nebula.band.width,
    );
    setVec3(effect, 'bandNormal', nebula.band.normal);
    effect.setFloat('contrast', nebula.contrast);
    if (nebula.rift) {
      const { direction, along, halfLength, width, color } = nebula.rift;
      effect.setFloat4('riftAt', direction.x, direction.y, direction.z, halfLength);
      setVec3(effect, 'riftAlong', along);
      effect.setFloat4('riftColor', color[0], color[1], color[2], width);
    }
    effect.setFloatArray4('lobes', lobes);
    effect.setFloatArray('lobeStrength', lobeStrength);
    effect.setFloatArray4('lights', lights);
    effect.setFloatArray3('lightColors', lightColors);
  });
}

/** Draws the baked nebula and the background stars behind everything. */
export class Sky {
  readonly material: ShaderMaterial;
  readonly mesh: Mesh;

  /** A black hole bends the sky, so it is drawn together with it. */
  constructor(
    scene: Scene,
    nebula: BakedTexture,
    stars: number,
    hole: { star: StarDescription; streaks: BaseTexture } | null,
  ) {
    this.material = new ShaderMaterial(
      'sky',
      scene,
      { vertexSource, fragmentSource },
      {
        attributes: ['position'],
        uniforms: [
          'rayRight',
          'rayUp',
          'forward',
          'amount',
          'pixel',
          'eye',
          ...BLACK_HOLE_UNIFORMS,
        ],
        samplers: ['sky', 'discMap'],
        defines: hole ? ['#define BLACK_HOLE'] : [],
      },
    );
    this.material.backFaceCulling = false;
    this.material.disableDepthWrite = true;
    this.material.depthFunction = Constants.LEQUAL;
    this.material.setTexture('sky', nebula.texture);
    this.material.setFloat('amount', stars);
    if (hole) {
      setHoleUniforms(this.material, hole.star);
      this.material.setTexture('discMap', hole.streaks);
    }
    this.mesh = createQuad('sky', this.material, scene);
  }

  update(view: ViewState): void {
    this.material.setVector3('rayRight', view.rayRight);
    this.material.setVector3('rayUp', view.rayUp);
    this.material.setVector3('forward', view.forward);
    this.material.setFloat('pixel', view.pixel);
    this.material.setVector3('eye', view.eye);
    this.material.setFloat('discTime', view.time);
    this.material.setFloat('discPixel', view.pixel);
  }

  dispose(): void {
    this.mesh.dispose();
    this.material.dispose();
  }
}
