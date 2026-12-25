import { Constants } from '@babylonjs/core/Engines/constants';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';

import { Rng } from '@/core/Rng';

import { FRAME_GLSL } from './glsl';
import { InstancedQuads } from './InstancedQuads';
import { EFFECT_GROUP, EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';

const COUNT = 420;
/** Side of the cube of air around the camera, metres. */
const CUBE = 560;
const PIECES = 12;

const vertexSource = `
${FRAME_GLSL}
attribute vec3 position;
attribute vec4 seed;
uniform vec3 wind;
uniform vec3 travel;
/** strength, length in metres, share of the streaks that show */
uniform vec3 gust;
varying vec2 vUv;
varying float vLight;
void main() {
  float cube = ${CUBE.toFixed(1)};
  vec3 head = mod(seed.xyz * cube + travel * (0.75 + 0.5 * seed.w) - eye, cube) - cube * 0.5;
  float len = gust.y * (0.5 + seed.w);
  vec3 a = normalize(cross(wind, abs(wind.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
  vec3 b = cross(wind, a);
  float t = position.y;
  // Threads of vapour that swing as they are torn along.
  float phase = seed.w * 40.0 + (t * len + now * 90.0) * 0.045;
  vec3 p = head - wind * t * len + a * sin(phase) * 2.4 + b * cos(phase * 0.8 + seed.x * 9.0) * 2.4;
  vec3 ahead = wind * len * 0.1 + a * (cos(phase) * 0.6);
  float far = length(p);
  float base = 0.1 + 0.16 * seed.z;
  float width = max(base, far * pixel * 0.9);
  vec3 side = normalize(cross(ahead, -p) + vec3(1e-6));
  gl_Position = viewProjection * vec4(p + eye + side * position.x * width, 1.0);
  vUv = position.xy;
  float shown = smoothstep(gust.z, gust.z - 0.12, seed.x * 0.999);
  vLight = shown * gust.x * smoothstep(cube * 0.5, cube * 0.3, far) * smoothstep(9.0, 34.0, far)
    * pow(base / width, 0.6);
}`;

const fragmentSource = `
precision highp float;
uniform vec3 tint;
varying vec2 vUv;
varying float vLight;
void main() {
  float across = max(1.0 - vUv.x * vUv.x, 0.0);
  float along = smoothstep(0.0, 0.12, vUv.y) * pow(1.0 - vUv.y, 1.3);
  gl_FragColor = vec4(tint * across * across * along * vLight, 1.0);
}`;

/** Streaks in the air around the camera that show where a gust blows, and how hard. */
export class WindStreaks {
  readonly tint = new Color3(0.75, 0.86, 1.1);
  private readonly material: ShaderMaterial;
  private readonly quads: InstancedQuads<'seed'>;
  private readonly travel = new Vector3();
  private readonly gust = new Vector3();
  private readonly wind = new Vector3(1, 0, 0);

  constructor(frame: VfxFrame) {
    this.material = frame.createMaterial('windStreaks', {
      vertexSource,
      fragmentSource,
      attributes: ['position', 'seed'],
      uniforms: ['wind', 'travel', 'gust', 'tint'],
      alphaMode: Constants.ALPHA_ONEONE,
    });
    this.quads = new InstancedQuads(
      'windStreaks',
      COUNT,
      { seed: 4 },
      this.material,
      frame.scene,
      createThread(),
    );
    const rng = new Rng('wind');
    for (let i = 0; i < this.quads.data.length; i++) this.quads.data[i] = rng.next();
    this.quads.mesh.renderingGroupId = EFFECT_GROUP;
    this.quads.mesh.alphaIndex = EFFECT_ORDER.glows;
    this.quads.upload(COUNT);
    this.quads.mesh.setEnabled(false);
    this.write();
  }

  /** `strength` 0 to 1 sets brightness, number and speed; 0 hides everything. */
  update(wind: Vector3, strength: number, dt: number): void {
    const isShown = strength > 0.01;
    this.quads.mesh.setEnabled(isShown);
    if (!isShown) return;
    const fade = Math.min(1, strength * 5);
    this.wind.copyFrom(wind);
    wind.scaleAndAddToRef((60 + 330 * strength) * dt, this.travel);
    // The cube repeats, so the way may be cut short before it loses precision.
    if (this.travel.lengthSquared() > 1e10) this.travel.setAll(0);
    this.gust.set(fade * (0.75 + 0.6 * strength), 34 + 90 * strength, 0.5 + 0.7 * strength);
    this.write();
  }

  warmUp(): void {
    this.quads.mesh.setEnabled(true);
  }

  dispose(): void {
    this.quads.dispose();
  }

  private write(): void {
    const { material } = this;
    material.setVector3('wind', this.wind);
    material.setVector3('travel', this.travel);
    material.setVector3('gust', this.gust);
    material.setColor3('tint', this.tint);
  }
}

function createThread(): VertexData {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= PIECES; i++) {
    positions.push(-1, i / PIECES, 0, 1, i / PIECES, 0);
    if (i === PIECES) continue;
    const k = i * 2;
    indices.push(k, k + 1, k + 3, k, k + 3, k + 2);
  }
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  return data;
}
