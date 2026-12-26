import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';

import { InstancedQuads } from '@/vfx/InstancedQuads';

import { FLESH_FRAGMENT, FLESH_LIGHTS } from '../glsl/flesh';
import { ViewState } from '../ViewState';
import { createNoiseVolume } from './noiseVolume';

const ROWS = 130;
const AROUND = 40;

/**
 * A limb is a tube along a cubic curve through four control points. The curve is evaluated in
 * the shader, so a moving limb costs four vectors per frame.
 */
const vertexSource = `
precision highp float;
precision highp sampler3D;
/** share along the limb, turn from 0 to 1 */
attribute vec3 position;
/** control points; the fourth number holds: root radius, swelling, tip radius, random number */
attribute vec4 p0;
attribute vec4 p1;
attribute vec4 p2;
attribute vec4 p3;
/** where the back of the limb points, flatness from 0 to 1 */
attribute vec4 back;
uniform mat4 viewProjection;
uniform sampler3D volume;
uniform float time;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vWay;
varying vec4 vFlow;
varying float vLift;

vec3 middle(float s) {
  float r = 1.0 - s;
  return p0.xyz * r * r * r + p1.xyz * 3.0 * r * r * s + p2.xyz * 3.0 * r * s * s + p3.xyz * s * s * s;
}

/** Height of the suckers, and how deep a point lies inside one of them. */
vec2 sucker(float s, float a) {
  float row = s * 26.0 / (0.55 + 0.45 * s);
  float shift = cos(a) > 0.0 ? 0.5 : 0.0;
  vec2 q = vec2((fract(row + shift) - 0.5) * 2.0, (abs(cos(a)) - 0.42) * 3.4);
  float d = length(q);
  float on = step(sin(a), -0.35) * smoothstep(0.1, 0.16, s) * smoothstep(0.97, 0.9, s) * (1.0 - back.w);
  return vec2(smoothstep(1.0, 0.72, d) - 1.5 * smoothstep(0.62, 0.2, d), smoothstep(0.66, 0.35, d)) * on;
}

float girth(float s, float turn) {
  float body = mix(p0.w, p2.w, pow(s, 0.8)) + p1.w * 4.0 * s * (1.0 - s);
  // Both ends are closed and round.
  body *= sqrt(max(1.0 - pow(max(s * 1.0 - 0.9, 0.0) * 10.0, 2.0), 0.0));
  body *= sqrt(max(1.0 - pow(max(0.08 - s, 0.0) * 12.5, 2.0), 0.0));
  float a = turn * 6.2831853;
  float folds = textureLod(volume, vec3(cos(a) * 0.3, sin(a) * 0.3, s * 2.3 + p3.w), 0.0).r - 0.5;
  float ring = pow(0.5 + 0.5 * cos(s * 150.0), 4.0);
  // Boils on the back, and two rows of suckers along the belly that shrink towards the tip.
  float boils = textureLod(volume, vec3(cos(a) * 0.55, sin(a) * 0.55, s * 4.1 + p3.w), 0.0).a;
  float belly = smoothstep(0.25, 0.75, -sin(a));
  return body * (1.0 + folds * 0.34 + ring * 0.05 + smoothstep(0.15, 0.8, boils) * 0.13 * (1.0 - belly) + sucker(s, a).x * 0.2);
}

vec3 surface(float s, float turn, out vec3 way) {
  way = middle(min(s + 0.012, 1.0)) - middle(max(s - 0.012, 0.0));
  way = normalize(way + vec3(1e-5));
  vec3 side = normalize(cross(back.xyz, way) + vec3(1e-5));
  vec3 up = cross(way, side);
  float a = turn * 6.2831853;
  float r = girth(s, turn);
  return middle(s) + (side * cos(a) * (1.0 + back.w * 0.9) + up * sin(a) * (1.0 - back.w * 0.72)) * r;
}

void main() {
  float s = position.x;
  float turn = position.y;
  vec3 way;
  vec3 ignored;
  vec3 p = surface(s, turn, way);
  float e = 0.006;
  vec3 ds = surface(min(s + e, 1.0), turn, ignored) - surface(max(s - e, 0.0), turn, ignored);
  vec3 dt = surface(s, turn + 0.01, ignored) - surface(s, turn - 0.01, ignored);
  vec3 n = normalize(cross(dt, ds) + way * 1e-4);
  if (dot(n, p - middle(s)) < 0.0) n = -n;
  float span = length(p3.xyz - p0.xyz);
  vWorld = p;
  vNormal = n;
  vWay = way;
  vFlow = vec4(s * span, turn, max(p0.w, 6.0), 1.0);
  // Pale rims, dark hollows.
  vec2 cup = sucker(s, turn * 6.2831853);
  vLift = 6.0 - max(cup.x, 0.0) * 8.0 + cup.y * 9.0;
  gl_Position = viewProjection * vec4(p, 1.0);
}`;

/** One limb. Move the points, the view reads them on each update. */
export interface Limb {
  /** Root, two handles of the curve, tip. */
  readonly points: readonly [Vector3, Vector3, Vector3, Vector3];
  rootRadius: number;
  /** Metres it is thicker in the middle. */
  swelling: number;
  tipRadius: number;
  /** Unit vector: the back of the limb. */
  readonly back: Vector3;
  /** 0 round, 1 flat like a fin. */
  flatness: number;
}

export function createLimb(
  rootRadius: number,
  tipRadius: number,
  options: Partial<Limb> = {},
): Limb {
  return {
    points: [new Vector3(), new Vector3(), new Vector3(), new Vector3()],
    rootRadius,
    tipRadius,
    swelling: 0,
    back: new Vector3(0, 1, 0),
    flatness: 0,
    ...options,
  };
}

/** Draws tentacles, tails and fins in the skin of the giants of chapter 4. */
export class LimbView {
  private readonly view = new ViewState();
  private readonly volume: BaseTexture;
  private readonly material: ShaderMaterial;
  private readonly quads: InstancedQuads<'p0' | 'p1' | 'p2' | 'p3' | 'back'>;
  private readonly lights = new Array<number>(FLESH_LIGHTS * 4).fill(0);

  constructor(
    private readonly scene: Scene,
    capacity: number,
    sun: { direction: Vector3; color: Color3 },
    skyLight: BaseTexture,
    glow = new Color3(0.2, 1, 0.32),
  ) {
    this.volume = createNoiseVolume(scene);
    this.material = new ShaderMaterial(
      'fleshLimbs',
      scene,
      { vertexSource, fragmentSource: `#define LIMB\n${FLESH_FRAGMENT}` },
      {
        attributes: ['position', 'p0', 'p1', 'p2', 'p3', 'back'],
        uniforms: [
          'viewProjection',
          'time',
          'eye',
          'toSun',
          'sunColor',
          'haze',
          'glowColor',
          'ends',
          'lights',
          'lightColors',
        ],
        samplers: ['volume', 'skyLight'],
      },
    );
    const { material } = this;
    material.backFaceCulling = false;
    material.setTexture('volume', this.volume);
    material.setTexture('skyLight', skyLight);
    material.setVector3('toSun', sun.direction);
    material.setColor3('sunColor', sun.color.scale(0.62));
    material.setVector4('haze', new Vector4(0, 0, 0, 0));
    material.setColor3('glowColor', glow);
    material.setVector3('ends', new Vector3(1, 1000, 1));
    material.setArray4('lights', this.lights);
    material.setArray4('lightColors', this.lights);
    this.quads = new InstancedQuads(
      'fleshLimbs',
      capacity,
      { p0: 4, p1: 4, p2: 4, p3: 4, back: 4 },
      material,
      scene,
      createTube(),
    );
  }

  /** `time` is the time of the simulation. */
  update(limbs: readonly Limb[], time: number): void {
    const { quads, view, scene, material } = this;
    const camera = scene.activeCamera;
    if (!camera) return;
    camera.computeWorldMatrix();
    view.read(camera, scene.getEngine());
    const count = Math.min(limbs.length, quads.capacity);
    for (let i = 0; i < count; i++) {
      const limb = limbs[i];
      if (!limb) continue;
      const o = i * quads.stride;
      const { data } = quads;
      limb.points.forEach((point, k) => {
        point.toArray(data, o + k * 4);
      });
      data[o + 3] = limb.rootRadius;
      data[o + 7] = limb.swelling;
      data[o + 11] = limb.tipRadius;
      data[o + 15] = i * 0.37;
      limb.back.toArray(data, o + 16);
      data[o + 19] = limb.flatness;
    }
    quads.upload(count);
    material.setVector3('eye', view.eye);
    material.setFloat('time', time);
  }

  dispose(): void {
    this.quads.dispose();
    this.material.dispose();
    this.volume.dispose();
  }
}

function createTube(): VertexData {
  const data = new VertexData();
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= ROWS; i++) {
    for (let k = 0; k <= AROUND; k++) positions.push(i / ROWS, k / AROUND, 0);
    if (i === 0) continue;
    const a = (i - 1) * (AROUND + 1);
    const b = i * (AROUND + 1);
    for (let k = 0; k < AROUND; k++)
      indices.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1);
  }
  data.positions = positions;
  data.indices = indices;
  return data;
}
