import { Constants } from '@babylonjs/core/Engines/constants';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Scene } from '@babylonjs/core/scene';

import { Rng } from '@/core/Rng';

import { InstancedQuads } from './InstancedQuads';

const COUNT = 900;
/** Side of the cube of dust that travels with the camera, in metres. */
const CUBE = 420;

const vertexSource = `
precision highp float;
attribute vec3 position;
attribute vec4 seed;
uniform mat4 viewProjection;
uniform vec3 eye;
uniform vec3 streak;
uniform float cube;
varying vec2 vUv;
varying float vAlpha;
void main() {
  // Each grain has a fixed place in space, repeated every cube: flying past is real motion.
  vec3 p = mod(seed.xyz * cube - eye, cube) - cube * 0.5;
  float far = length(p);
  vec3 tail = p + streak;
  vec3 along = p - tail;
  float len = length(along);
  along = len > 0.05 ? along / len : vec3(0.0, 1.0, 0.0);
  vec3 middle = mix(tail, p, position.y * 0.5 + 0.5);
  vec3 side = normalize(cross(along, -middle) + vec3(1e-6));
  float base = 0.035 + seed.w * 0.05;
  float width = max(base, far * 0.0009);
  vec3 q = middle + side * position.x * width + along * position.y * width;
  gl_Position = viewProjection * vec4(q + eye, 1.0);
  vUv = position.xy;
  // Longer streaks spread the same light over more pixels.
  vAlpha = smoothstep(cube * 0.5, cube * 0.22, far) * smoothstep(3.0, 14.0, far)
    * (base / width) / (1.0 + len * 0.12);
}`;

const fragmentSource = `
precision highp float;
uniform vec3 tint;
varying vec2 vUv;
varying float vAlpha;
void main() {
  float d = max(1.0 - abs(vUv.x), 0.0) * smoothstep(1.0, 0.6, abs(vUv.y));
  gl_FragColor = vec4(tint * d * vAlpha, 1.0);
}`;

/** Fine dust around the camera. Without it, empty space gives no feeling of speed at all. */
export class SpaceDust {
  readonly tint = new Color3(1.9, 2.2, 2.7);
  private readonly material: ShaderMaterial;
  private readonly quads: InstancedQuads<'seed'>;

  constructor(private readonly scene: Scene) {
    this.material = new ShaderMaterial(
      'spaceDust',
      scene,
      { vertexSource, fragmentSource },
      {
        attributes: ['position', 'seed'],
        uniforms: ['viewProjection', 'eye', 'streak', 'cube', 'tint'],
        needAlphaBlending: true,
      },
    );
    this.material.alphaMode = Constants.ALPHA_ONEONE;
    this.material.backFaceCulling = false;
    this.material.disableDepthWrite = true;
    this.material.setFloat('cube', CUBE);
    this.quads = new InstancedQuads('spaceDust', COUNT, { seed: 4 }, this.material, scene);
    const rng = new Rng('dust');
    for (let i = 0; i < this.quads.data.length; i++) this.quads.data[i] = rng.next();
    this.quads.upload(COUNT);
  }

  /** `velocity` is that of the camera: grains smear along it like on a slow shutter. */
  update(velocity: Vector3): void {
    const eye = this.scene.activeCamera?.globalPosition;
    if (!eye) return;
    this.material.setVector3('eye', eye);
    this.material.setVector3('streak', velocity.scaleToRef(1 / 45, streak));
    this.material.setColor3('tint', this.tint);
  }

  dispose(): void {
    this.quads.dispose();
    this.material.dispose();
  }
}

const streak = new Vector3();
