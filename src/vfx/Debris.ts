import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';

import { Rng } from '@/core/Rng';

import { FIRE_GLSL, FRAME_GLSL, LIGHTS_GLSL, LIGHT_COUNT, MATH_GLSL } from './glsl';
import { ParticleBatch } from './ParticleBatch';
import type { SceneDepth } from './SceneDepth';
import type { VfxFrame } from './VfxFrame';

/** Material of a chunk. The numbers are used by the shader. */
export const DebrisKind = { Metal: 0, Rock: 1, Ice: 2, Crystal: 3, Flesh: 4 } as const;
export type DebrisKind = (typeof DebrisKind)[keyof typeof DebrisKind];

const vertexSource = `
${FRAME_GLSL}
${MATH_GLSL}
attribute vec3 position;
attribute vec3 normal;
attribute vec4 origin;
attribute vec4 velocity;
attribute vec4 drift;
attribute vec4 spin;
attribute vec4 shape;
attribute vec4 tint;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLocal;
varying vec4 vTint;
varying vec4 vState;
vec3 turn(vec3 v, vec3 axis, float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}
void main() {
  float age = now - origin.w;
  float x = age / drift.w;
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  vWorld = vec3(0.0);
  vNormal = vec3(0.0, 1.0, 0.0);
  vLocal = position;
  vTint = tint;
  vState = vec4(0.0);
  if (!(x >= 0.0 && x < 1.0)) return;
  float travel = velocity.w > 0.001 ? (1.0 - exp(-velocity.w * age)) / velocity.w : age;
  vec3 center = origin.xyz + velocity.xyz * travel + drift.xyz * age;
  // Two turns make a tumble; one alone would look like a wheel.
  vec3 other = normalize(hash3(shape.w) - 0.5);
  float angle = spin.w * age + shape.w;
  vec3 local = position * shape.xyz * (1.0 - smoothstep(0.8, 1.0, x));
  vec3 n = normalize(normal / max(shape.xyz, vec3(1e-3)));
  local = turn(turn(local, spin.xyz, angle), other, angle * 0.37);
  n = turn(turn(n, spin.xyz, angle), other, angle * 0.37);
  vWorld = center + local;
  vNormal = n;
  vState = vec4(x, age, shape.w, max(shape.x, max(shape.y, shape.z)));
  gl_Position = viewProjection * vec4(vWorld, 1.0);
}`;

const fragmentSource = `
precision highp float;
uniform vec3 eye;
uniform vec3 sunDirection;
uniform vec3 sunColor;
uniform vec3 ambientColor;
${LIGHTS_GLSL}
${MATH_GLSL}
${FIRE_GLSL}
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLocal;
varying vec4 vTint;
varying vec4 vState;
uniform float kind;
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(eye - vWorld);
  float seed = vState.z;
  float grain = noise3(vLocal * 5.0 + seed * 7.0) * 0.6 + noise3(vLocal * 13.0 + seed) * 0.4;
  vec3 albedo = vTint.rgb;
  float gloss = 24.0;
  float shine = 0.25;
  vec3 specular = vec3(1.0);
  if (kind < 0.5) {
    // Torn plates: panel lines, bare metal at the edges, soot in between.
    vec2 cell = abs(fract(vLocal.xz * 2.3 + seed) - 0.5);
    float line = smoothstep(0.44, 0.48, max(cell.x, cell.y));
    float soot = smoothstep(0.35, 0.75, grain);
    albedo *= mix(1.0, 0.16, soot) * mix(1.0, 0.35, line);
    shine = mix(1.6, 0.15, soot);
    gloss = 46.0;
    specular = mix(vec3(1.0), vTint.rgb * 2.2, 0.5);
  } else if (kind < 1.5) {
    albedo *= 0.55 + 0.8 * grain;
    shine = 0.04;
  } else if (kind < 3.5) {
    albedo *= 0.75 + 0.4 * grain;
    shine = 3.0;
    gloss = 90.0;
  } else {
    albedo *= 0.4 + grain;
    shine = 0.9;
    gloss = 60.0;
  }
  float facing = dot(n, sunDirection);
  vec3 light = sunColor * max(facing, 0.0) + ambientColor * (0.6 + 0.4 * n.y);
  vec3 glints = sunColor * pow(max(dot(n, normalize(sunDirection + v)), 0.0), gloss)
    * step(0.0, facing);
  for (int i = 0; i < ${String(LIGHT_COUNT)}; i++) {
    vec3 d = lightPlaces[i].xyz - vWorld;
    float far2 = dot(d, d) + 1.0;
    vec3 l = d / sqrt(far2);
    vec3 power = lightColors[i].rgb / far2;
    light += power * max(dot(n, l) * 0.85 + 0.15, 0.0);
    glints += power * pow(max(dot(n, normalize(l + v)), 0.0), gloss) * 0.6;
  }
  vec3 color = albedo * light + specular * glints * shine;
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  if (kind > 1.5 && kind < 3.5) {
    // Light passes through ice and crystal: they glow on the far side as well.
    color += vTint.rgb * (sunColor * pow(max(-facing, 0.0), 1.5) * 0.35 + rim * 0.5);
    color += vTint.rgb * vTint.a * (0.4 + rim) * (1.0 - vState.x);
  } else if (vTint.a > 0.0) {
    // Edges torn in the blast are still glowing.
    float border = smoothstep(0.7, 1.15, length(vLocal) + (grain - 0.5) * 0.8);
    float heat = vTint.a * (0.12 + 0.8 * border) * exp(-vState.y * 0.9);
    color += heatLight(heat) * 9.0;
  }
  gl_FragColor = vec4(color, 1.0);
}`;

/** Description of the next chunk. One instance is reused: set every field that matters. */
export class DebrisSpec {
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  readonly drift = new Vector3();
  drag = 0.3;
  life = 3;
  /** Half extents in metres. */
  readonly size = new Vector3(1, 1, 1);
  readonly spinAxis = new Vector3(0, 1, 0);
  /** Radians per second. */
  spinRate = 3;
  readonly tint = new Color3(0.4, 0.4, 0.42);
  /** Glow of torn edges, 1 is white-hot. For ice and crystal: glow in the colour of the tint. */
  heat = 0.8;
}

/** Tumbling solid pieces of one material, lit by the sun and by explosions. */
export class Debris {
  readonly spec = new DebrisSpec();
  readonly batch: ParticleBatch<'origin' | 'velocity' | 'drift' | 'spin' | 'shape' | 'tint'>;
  private seed = 1;

  constructor(frame: VfxFrame, kind: DebrisKind, capacity: number, depth: SceneDepth | null) {
    const material = frame.createMaterial(`debris${String(kind)}`, {
      vertexSource,
      fragmentSource,
      attributes: ['position', 'normal', 'origin', 'velocity', 'drift', 'spin', 'shape', 'tint'],
      uniforms: ['kind'],
      alphaMode: null,
      usesLights: true,
    });
    material.setFloat('kind', kind);
    depth?.hide(material);
    this.batch = new ParticleBatch(
      `debris${String(kind)}`,
      capacity,
      { origin: 4, velocity: 4, drift: 4, spin: 4, shape: 4, tint: 4 },
      material,
      frame.scene,
      kind === DebrisKind.Metal
        ? createPlate()
        : kind === DebrisKind.Crystal || kind === DebrisKind.Ice
          ? createShard()
          : createChunk(),
    );
  }

  /** Adds the chunk described by `spec`, born at simulation time `birth`. */
  emit(birth: number): void {
    const { spec, batch } = this;
    const { data } = batch.quads;
    const i = batch.allocate(birth + spec.life);
    data[i] = spec.position.x;
    data[i + 1] = spec.position.y;
    data[i + 2] = spec.position.z;
    data[i + 3] = birth;
    data[i + 4] = spec.velocity.x;
    data[i + 5] = spec.velocity.y;
    data[i + 6] = spec.velocity.z;
    data[i + 7] = spec.drag;
    data[i + 8] = spec.drift.x;
    data[i + 9] = spec.drift.y;
    data[i + 10] = spec.drift.z;
    data[i + 11] = spec.life;
    data[i + 12] = spec.spinAxis.x;
    data[i + 13] = spec.spinAxis.y;
    data[i + 14] = spec.spinAxis.z;
    data[i + 15] = spec.spinRate;
    data[i + 16] = spec.size.x;
    data[i + 17] = spec.size.y;
    data[i + 18] = spec.size.z;
    data[i + 19] = this.seed * 0.71;
    data[i + 20] = spec.tint.r;
    data[i + 21] = spec.tint.g;
    data[i + 22] = spec.tint.b;
    data[i + 23] = spec.heat;
    this.seed = (this.seed % 397) + 1;
  }
}

/** Gives every triangle its own corners and one flat normal: broken things have hard edges. */
function facet(points: readonly Vector3[], triangles: readonly number[]): VertexData {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const middle = new Vector3();
  for (let i = 0; i < triangles.length; i += 3) {
    const corners = [0, 1, 2].map((k) => points[triangles[i + k] ?? 0] ?? Vector3.Zero());
    const [a, b, c] = corners as [Vector3, Vector3, Vector3];
    const normal = Vector3.Cross(b.subtract(a), c.subtract(a)).normalize();
    middle.copyFrom(a).addInPlace(b).addInPlace(c);
    if (Vector3.Dot(normal, middle) < 0) normal.scaleInPlace(-1);
    for (const corner of [a, b, c]) {
      indices.push(positions.length / 3);
      positions.push(corner.x, corner.y, corner.z);
      normals.push(normal.x, normal.y, normal.z);
    }
  }
  const data = new VertexData();
  data.positions = positions;
  data.normals = normals;
  data.indices = indices;
  return data;
}

/** A torn, bent piece of hull plating with a rib under it. */
function createPlate(): VertexData {
  const rng = new Rng('vfx/plate');
  const points: Vector3[] = [];
  const triangles: number[] = [];
  const rim = 9;
  const bend = (x: number, z: number): number => 0.75 * x * x - 0.5 * z * x + 0.3 * z * z * z;
  for (const layer of [1, -1]) {
    const first = points.length;
    points.push(new Vector3(0, layer * 0.5, 0));
    for (let i = 0; i < rim; i++) {
      const angle = (i / rim) * Math.PI * 2;
      const reach = i % 2 === 0 ? rng.range(0.85, 1.1) : rng.range(0.5, 0.8);
      const x = Math.cos(angle) * reach;
      const z = Math.sin(angle) * reach;
      points.push(new Vector3(x, layer * 0.35 + bend(x, z) * 1.6, z));
      triangles.push(first, first + 1 + i, first + 1 + ((i + 1) % rim));
    }
  }
  for (let i = 0; i < rim; i++) {
    const next = (i + 1) % rim;
    const top = 1;
    const bottom = rim + 2;
    triangles.push(top + i, top + next, bottom + next, top + i, bottom + next, bottom + i);
  }
  const base = points.length;
  for (const [x, y, z] of [
    [-0.12, -0.4, -0.7],
    [0.12, -0.4, -0.7],
    [0.12, -0.4, 0.8],
    [-0.12, -0.4, 0.8],
    [-0.05, -2.6, -0.5],
    [0.05, -2.6, -0.5],
    [0.05, -2, 0.6],
    [-0.05, -2, 0.6],
  ] as const) {
    points.push(new Vector3(x, y, z));
  }
  for (const [a, b, c, d] of [
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
    [4, 5, 6, 7],
  ] as const) {
    triangles.push(base + a, base + b, base + c, base + a, base + c, base + d);
  }
  return facet(points, triangles);
}

/** An uneven lump: an octahedron, split once and pushed around. */
function createChunk(): VertexData {
  const rng = new Rng('vfx/chunk');
  const corners = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ].map(([x = 0, y = 0, z = 0]) => new Vector3(x, y, z));
  const faces = [
    [0, 2, 4],
    [2, 1, 4],
    [1, 3, 4],
    [3, 0, 4],
    [2, 0, 5],
    [1, 2, 5],
    [3, 1, 5],
    [0, 3, 5],
  ];
  const middles = new Map<string, number>();
  const split = (a: number, b: number): number => {
    const key = a < b ? `${String(a)}/${String(b)}` : `${String(b)}/${String(a)}`;
    const known = middles.get(key);
    if (known !== undefined) return known;
    const from = corners[a] ?? Vector3.Zero();
    const to = corners[b] ?? Vector3.Zero();
    corners.push(from.add(to).normalize());
    middles.set(key, corners.length - 1);
    return corners.length - 1;
  };
  const triangles: number[] = [];
  for (const [a = 0, b = 0, c = 0] of faces) {
    const ab = split(a, b);
    const bc = split(b, c);
    const ca = split(c, a);
    triangles.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  for (const corner of corners) {
    corner.scaleInPlace(rng.range(0.68, 1.12));
    corner.x += rng.range(-0.14, 0.14);
    corner.y += rng.range(-0.14, 0.14);
  }
  return facet(corners, triangles);
}

/** A long splinter with uneven ends. */
function createShard(): VertexData {
  const rng = new Rng('vfx/shard');
  const sides = 5;
  const points = [new Vector3(0.12, 1.15, -0.08), new Vector3(-0.1, -1, 0.1)];
  const triangles: number[] = [];
  for (const y of [0.45, -0.5]) {
    for (let i = 0; i < sides; i++) {
      const angle = (i / sides) * Math.PI * 2 + rng.range(-0.25, 0.25);
      const reach = rng.range(0.38, 0.62);
      points.push(
        new Vector3(Math.cos(angle) * reach, y + rng.range(-0.22, 0.22), Math.sin(angle) * reach),
      );
    }
  }
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    const top = 2 + i;
    const topNext = 2 + next;
    const low = 2 + sides + i;
    const lowNext = 2 + sides + next;
    triangles.push(0, top, topNext, top, low, topNext, topNext, low, lowNext, 1, lowNext, low);
  }
  return facet(points, triangles);
}
