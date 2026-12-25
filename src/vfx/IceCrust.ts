import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';

import { FRAME_GLSL, LIGHTS_GLSL, LIGHT_COUNT, MATH_GLSL } from './glsl';
import { InstancedQuads } from './InstancedQuads';
import type { SceneDepth } from './SceneDepth';
import type { VfxFrame } from './VfxFrame';

const CAPACITY = 320;

const vertexSource = `
${FRAME_GLSL}
attribute vec3 position;
attribute vec3 normal;
attribute vec4 place;
attribute vec4 axis;
attribute vec4 state;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLocal;
varying vec4 vState;
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  vWorld = vec3(0.0);
  vNormal = vec3(0.0, 1.0, 0.0);
  vLocal = position;
  vState = state;
  float girth = state.x;
  float grown = state.y;
  if (grown <= 0.001) return;
  vec3 up = axis.xyz;
  vec3 a = normalize(cross(up, abs(up.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
  vec3 b = cross(a, up);
  float c = cos(axis.w);
  float s = sin(axis.w);
  vec3 side = a * c + b * s;
  vec3 front = b * c - a * s;
  // It pushes out of the hull and thickens as it goes.
  vec3 scale = vec3(girth * mix(0.45, 1.0, grown), place.w * grown, girth * mix(0.45, 1.0, grown));
  vec3 q = position * scale;
  vWorld = place.xyz + side * q.x + up * q.y + front * q.z;
  vec3 n = normal / max(scale, vec3(1e-3));
  vNormal = normalize(side * n.x + up * n.y + front * n.z);
  gl_Position = viewProjection * vec4(vWorld, 1.0);
}`;

const fragmentSource = (hasSky: boolean): string => `
precision highp float;
uniform float now;
uniform vec3 eye;
uniform vec3 sunDirection;
uniform vec3 sunColor;
uniform vec3 ambientColor;
${LIGHTS_GLSL}
${MATH_GLSL}
${hasSky ? 'uniform samplerCube skyLight;' : ''}
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLocal;
varying vec4 vState;
vec3 skyAt(vec3 way, float rough) {
${hasSky ? '  return min(textureLod(skyLight, way, rough).rgb, vec3(1.6));' : '  return ambientColor * 1.6;'}
}
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(eye - vWorld);
  float seed = vState.z;
  // Frost where the shard is thick, clear blue glass towards its tip.
  float grain = noise3(vLocal * vec3(7.0, 3.0, 7.0) + seed * 13.0) * 0.6
    + noise3(vLocal * vec3(21.0, 9.0, 21.0) + seed) * 0.4;
  float frost = smoothstep(0.35, 0.75, grain + 0.35 * (1.0 - vLocal.y));
  // Flat sheets of old fractures inside, each at its own angle.
  vec3 cut = normalize(hash3(seed + 3.0) - 0.5);
  float crack = smoothstep(0.05, 0.0, abs(fract(dot(vLocal, cut) * 2.3 + seed) - 0.5))
    * smoothstep(0.35, 0.65, noise3(vLocal * 5.0 + seed));
  vec3 blue = mix(vec3(0.03, 0.15, 0.27), vec3(0.36, 0.62, 0.76), vLocal.y * 0.6 + 0.1);
  vec3 albedo = mix(blue, vec3(0.74, 0.86, 0.94), frost);
  float facing = dot(n, sunDirection);
  vec3 light = sunColor * (max(facing, 0.0) * 0.6 + pow(max(-facing, 0.0), 1.5) * 0.4);
  vec3 h = normalize(sunDirection + v);
  vec3 glint = sunColor * pow(max(dot(n, h), 0.0), 120.0) * 2.4;
  for (int i = 0; i < ${String(LIGHT_COUNT)}; i++) {
    vec3 d = lightPlaces[i].xyz - vWorld;
    float far2 = dot(d, d) + 1.0;
    vec3 l = d / sqrt(far2);
    vec3 power = lightColors[i].rgb / far2;
    light += power * (max(dot(n, l), 0.0) * 0.7 + 0.2);
    glint += power * pow(max(dot(n, normalize(l + v)), 0.0), 70.0);
  }
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  vec3 bent = refract(-v, n, 0.76);
  vec3 color = albedo * light * mix(0.5, 0.85, frost) + skyAt(n, 6.0) * albedo * 1.1;
  color += skyAt(bent, 2.0) * blue * 1.5 * (1.0 - frost) + skyAt(reflect(-v, n), 2.0) * (0.08 + 0.75 * rim);
  color += glint + vec3(0.35, 0.62, 0.8) * (crack * 0.4 + rim * 0.12);
  // Young ice still smokes with cold light at its tip.
  color += vec3(0.3, 0.75, 1.0) * vState.w * (0.25 + vLocal.y * vLocal.y);
  gl_FragColor = vec4(color, 1.0);
}`;

/** Splinters of ice that grow on something, all in one draw call. */
export class IceCrust {
  private readonly shards: InstancedQuads<'place' | 'axis' | 'state'>;
  private count = 0;

  constructor(frame: VfxFrame, skyLight: BaseTexture | null, depth: SceneDepth | null) {
    const material = frame.createMaterial('iceCrust', {
      vertexSource,
      fragmentSource: fragmentSource(skyLight !== null),
      attributes: ['position', 'normal', 'place', 'axis', 'state'],
      samplers: skyLight ? ['skyLight'] : [],
      alphaMode: null,
      usesLights: true,
    });
    if (skyLight) material.setTexture('skyLight', skyLight);
    depth?.hide(material);
    this.shards = new InstancedQuads(
      'iceCrust',
      CAPACITY,
      { place: 4, axis: 4, state: 4 },
      material,
      frame.scene,
      createSpike(),
    );
  }

  begin(): void {
    this.count = 0;
  }

  /** For this frame only. `grown` runs from 0 to 1, `chill` is the glow of young ice. */
  add(
    foot: Vector3,
    axis: Vector3,
    turn: number,
    length: number,
    girth: number,
    grown: number,
    seed: number,
    chill: number,
  ): void {
    if (this.count >= CAPACITY || grown <= 0.001) return;
    const { data, stride } = this.shards;
    const i = this.count++ * stride;
    data[i] = foot.x;
    data[i + 1] = foot.y;
    data[i + 2] = foot.z;
    data[i + 3] = length;
    data[i + 4] = axis.x;
    data[i + 5] = axis.y;
    data[i + 6] = axis.z;
    data[i + 7] = turn;
    data[i + 8] = girth;
    data[i + 9] = grown;
    data[i + 10] = seed;
    data[i + 11] = chill;
  }

  end(): void {
    this.shards.upload(this.count);
  }

  warmUp(): void {
    this.shards.warmUp();
  }

  dispose(): void {
    this.shards.dispose();
  }
}

/** Six-sided crystal from its foot at 0 to its tip at 1, with a bevelled, uneven point. */
function createSpike(): VertexData {
  const sides = 6;
  const rows: [height: number, reach: number][] = [
    [-0.12, 0.8],
    [0.32, 1],
    [0.7, 0.72],
  ];
  const ring = (row: number, i: number): [number, number, number] => {
    const [height, reach] = rows[row] ?? [0, 1];
    const angle = (i / sides) * Math.PI * 2;
    const uneven = 1 + 0.22 * Math.sin(i * 2.4 + row);
    return [
      Math.cos(angle) * reach * uneven,
      height + 0.07 * Math.sin(i * 1.9 + row * 2),
      Math.sin(angle) * reach * uneven,
    ];
  };
  const tip: [number, number, number] = [0.16, 1, -0.1];
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const add = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
  ): void => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const middle = a[0] + b[0] + c[0];
    const depth = a[2] + b[2] + c[2];
    const outwards = (n[0] ?? 0) * middle + (n[2] ?? 0) * depth + (n[1] ?? 0) * 0.2;
    const size = Math.hypot(...n) * (outwards < 0 ? -1 : 1);
    n = n.map((value) => value / size);
    for (const corner of [a, b, c]) {
      indices.push(positions.length / 3);
      positions.push(...corner);
      normals.push(...n);
    }
  };
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    for (let row = 0; row + 1 < rows.length; row++) {
      add(ring(row, i), ring(row + 1, i), ring(row + 1, next));
      add(ring(row, i), ring(row + 1, next), ring(row, next));
    }
    add(ring(rows.length - 1, i), tip, ring(rows.length - 1, next));
  }
  const data = new VertexData();
  data.positions = positions;
  data.normals = normals;
  data.indices = indices;
  return data;
}
