import { Constants } from '@babylonjs/core/Engines/constants';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';

import { Rng } from '@/core/Rng';
import { InstancedQuads } from '@/vfx/InstancedQuads';
import type { SystemDescription } from '@/world/gen/types';

import { NOISE_GLSL } from './glsl/noise';
import type { ViewState } from './ViewState';

/** Side of the cube of space that repeats around the camera, in metres. */
const CUBE = 9000;
const MAX_PLANETS = 6;

const vertexSource = `
precision highp float;
attribute vec3 position;
/** place in the cube from 0 to 1, size in metres */
attribute vec4 bank;
/** random numbers */
attribute vec4 traits;
uniform mat4 viewProjection;
uniform vec3 eye;
uniform vec3 right;
uniform vec3 up;
uniform float time;
uniform vec4 bodies[${String(MAX_PLANETS)}];
varying vec2 vUv;
varying vec2 vTurn;
varying float vAlpha;
varying vec3 vWorld;
void main() {
  float cube = ${CUBE.toFixed(1)};
  vec3 p = mod(bank.xyz * cube - eye, cube) - cube * 0.5;
  float far = length(p);
  float size = bank.w;
  // Thin while the eye is inside, gone before the cube repeats.
  vAlpha = smoothstep(size * 0.25, size * 1.6, far) * smoothstep(cube * 0.5, cube * 0.3, far);
  vec3 middle = p + eye;
  for (int i = 0; i < ${String(MAX_PLANETS)}; i++) {
    if (bodies[i].w > 0.0) {
      vAlpha *= smoothstep(0.1, 1.2, (length(middle - bodies[i].xyz) - bodies[i].w) / size);
    }
  }
  float angle = traits.x * 6.2831853 + time * (traits.y - 0.5) * 0.02;
  vTurn = vec2(cos(angle), sin(angle));
  vec2 c = position.xy;
  vec2 turned = vec2(c.x * vTurn.x - c.y * vTurn.y, c.x * vTurn.y + c.y * vTurn.x);
  // Four pictures share the texture.
  vec2 tile = vec2(step(0.5, traits.z), step(0.5, traits.w));
  vUv = (position.xy * 0.485 + 0.5 + tile) * 0.5;
  vWorld = middle + (right * turned.x + up * turned.y) * size;
  gl_Position = vAlpha > 0.004 ? viewProjection * vec4(vWorld, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
}`;

const fragmentSource = `
precision highp float;
uniform sampler2D puffs;
uniform vec3 eye;
uniform vec3 right;
uniform vec3 up;
uniform vec3 toSun;
uniform vec3 sunColor;
uniform vec3 gasColor;
uniform samplerCube skyLight;
uniform float density;
varying vec2 vUv;
varying vec2 vTurn;
varying float vAlpha;
varying vec3 vWorld;
void main() {
  vec4 puff = texture(puffs, vUv);
  float alpha = puff.a * vAlpha * density;
  if (alpha < 0.002) discard;
  // The texture stores which way the gas swells; turned with the quad it gives the shading.
  vec2 s = puff.rg * 2.0 - 1.0;
  s = vec2(s.x * vTurn.x - s.y * vTurn.y, s.x * vTurn.y + s.y * vTurn.x);
  vec3 v = normalize(eye - vWorld);
  vec3 n = normalize(right * s.x + up * s.y + v * 0.55);
  float lit = 0.5 + 0.5 * dot(n, toSun);
  float through = pow(max(dot(-v, toSun), 0.0), 7.0) * (1.0 - puff.a * 0.6);
  vec3 sky = textureLod(skyLight, n, 5.0).rgb;
  vec3 beyond = textureLod(skyLight, -v, 4.0).rgb;
  vec3 color = gasColor * (0.55 + 0.9 * puff.b) * (sunColor * (lit * lit * 0.5 + through * 1.3))
    + min(sky * 0.35 + beyond * 0.75, vec3(0.7)) * (0.7 + 0.5 * puff.b);
  gl_FragColor = vec4(color * alpha, alpha);
}`;

/** Soft clouds of gas in the mission area, so the nebula is a place and not a backdrop. */
export class GasBanks {
  private readonly material: ShaderMaterial;
  private readonly quads: InstancedQuads<'bank' | 'traits'>;

  constructor(
    scene: Scene,
    { haze, star, planets, seed }: SystemDescription,
    count: number,
    puffs: BaseTexture,
    skyLight: BaseTexture,
  ) {
    this.material = new ShaderMaterial(
      'gasBanks',
      scene,
      { vertexSource, fragmentSource },
      {
        attributes: ['position', 'bank', 'traits'],
        uniforms: [
          'viewProjection',
          'eye',
          'right',
          'up',
          'time',
          'bodies',
          'toSun',
          'sunColor',
          'gasColor',
          'density',
        ],
        samplers: ['puffs', 'skyLight'],
        needAlphaBlending: true,
      },
    );
    const { material } = this;
    material.alphaMode = Constants.ALPHA_PREMULTIPLIED;
    material.backFaceCulling = false;
    material.disableDepthWrite = true;
    material.setTexture('puffs', puffs);
    material.setTexture('skyLight', skyLight);
    const { x, y, z } = star.direction;
    material.setVector3('toSun', new Vector3(x, y, z));
    material.setColor3('sunColor', new Color3(...star.color).scaleInPlace(star.light * 0.62));
    // Half white, because the light that falls on the gas already has the colour of the star.
    const pale = Math.max(...haze.color);
    const [r, g, b] = haze.color;
    material.setColor3('gasColor', new Color3((r + pale) / 2, (g + pale) / 2, (b + pale) / 2));
    material.setFloat('density', Math.min(0.62, 0.22 + 2600 / haze.distance));
    const bodies = new Array<number>(MAX_PLANETS * 4).fill(0);
    planets.slice(0, MAX_PLANETS).forEach(({ position, radius }, i) => {
      bodies.splice(i * 4, 4, position.x, position.y, position.z, radius);
    });
    material.setArray4('bodies', bodies);

    const rng = new Rng(`banks/${seed}`);
    this.quads = new InstancedQuads('gasBanks', count, { bank: 4, traits: 4 }, material, scene);
    const { data } = this.quads;
    for (let i = 0; i < count; i++) {
      data.set(
        [
          rng.next(),
          rng.next(),
          rng.next(),
          500 + 1300 * rng.next() ** 1.6,
          rng.next(),
          rng.next(),
          rng.next(),
          rng.next(),
        ],
        i * 8,
      );
    }
    this.quads.mesh.alphaIndex = 30;
    this.quads.upload(count);
  }

  update(view: ViewState): void {
    const { material } = this;
    material.setVector3('eye', view.eye);
    material.setVector3('right', view.right);
    material.setVector3('up', view.up);
    material.setFloat('time', view.time);
  }

  dispose(): void {
    this.quads.dispose();
    this.material.dispose();
  }
}

/** Four soft clouds: slope in xy, thickness in z, cover in w. */
export const PUFF_FRAGMENT = `
${NOISE_GLSL}
varying vec2 vUv;
uniform float size;
float density(vec2 uv, vec2 tile) {
  vec2 p = uv * 2.0 - 1.0;
  vec3 q = vec3(uv * 2.6 + tile * 17.0, tile.x * 5.0 + tile.y * 11.0);
  vec3 w = warp3(q, 4);
  float body = fbm(q + w * 0.55, 7) * 0.9 + 0.42;
  float r = length(p + w.xy * 0.4);
  return clamp(body * 1.5 - 0.12, 0.0, 1.0) * smoothstep(0.92, 0.15, r) * smoothstep(1.0, 0.8, length(p));
}
void main() {
  vec2 at = vUv * 2.0;
  vec2 tile = floor(at);
  vec2 uv = at - tile;
  float d = density(uv, tile);
  float e = 6.0 / size;
  float dx = density(uv + vec2(e, 0.0), tile) - density(uv - vec2(e, 0.0), tile);
  float dy = density(uv + vec2(0.0, e), tile) - density(uv - vec2(0.0, e), tile);
  vec2 slope = clamp(-vec2(dx, dy) * 9.0, -1.0, 1.0);
  gl_FragColor = vec4(slope * 0.5 + 0.5, smoothstep(0.1, 0.8, d), d);
}`;
