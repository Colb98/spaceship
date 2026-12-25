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
/** number of the form that a corner belongs to */
attribute vec2 uv;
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
varying vec3 vFace;
uniform float forms;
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
  vFace = normal;
  if (!(x >= 0.0 && x < 1.0)) return;
  // One geometry holds several forms; each piece shows one of them.
  if (forms > 1.5) {
    float lean = shape.y / max(shape.z, 1e-3);
    float dice = hash1(shape.w * 3.7);
    float form = shape.x < shape.z * 0.3 ? 2.0 + floor(dice * 2.0)
      : lean < 0.4 ? floor(dice * 2.0) : 4.0;
    if (abs(uv.x - form) > 0.5) return;
  }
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
varying vec3 vFace;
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
  float worn = 0.0;
  if (kind < 0.5) {
    // Painted plates with panel lines and rivets, bare metal where they were torn, soot over all.
    vec3 q = vLocal + seed;
    vec2 flat2 = abs(vFace.y) > 0.6 ? q.xz : abs(vFace.x) > 0.6 ? q.yz : q.xy;
    vec2 cell = abs(fract(flat2 * 1.7) - 0.5);
    float line = smoothstep(0.455, 0.485, max(cell.x, cell.y));
    vec2 stud = fract(flat2 * 8.5) - 0.5;
    float rivet = smoothstep(0.2, 0.12, length(stud)) * step(0.36, max(cell.x, cell.y));
    float scratch = smoothstep(0.76, 0.9, noise3(vec3(flat2.x * 34.0, flat2.y * 2.6, seed)))
      + smoothstep(0.8, 0.92, noise3(vec3(flat2.x * 2.1, flat2.y * 29.0, seed + 5.0)));
    float soot = smoothstep(0.3, 0.72, grain);
    worn = clamp(scratch * 0.7 + smoothstep(0.62, 0.7, 1.0 - grain) * 0.5, 0.0, 1.0);
    albedo = mix(albedo, vec3(0.42, 0.41, 0.4), worn * 0.7);
    albedo *= (1.0 - 0.72 * line) * (1.0 + 0.5 * rivet) * mix(1.0, 0.13, soot);
    shine = mix(1.5, 0.12, soot) * (1.0 + worn);
    gloss = mix(60.0, 18.0, soot);
    specular = mix(vec3(1.0), vTint.rgb * 2.2, 0.4);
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
    // Edges torn in the blast are still glowing, in veins that creep back as the metal cools.
    float border = smoothstep(0.62, 1.12, length(vLocal) + (grain - 0.5) * 1.1);
    float vein = smoothstep(0.5, 0.92, noise3(vLocal * 7.0 + seed * 3.0) * 0.6 + border * 0.6);
    float heat = vTint.a * (0.1 + 0.42 * border + 0.5 * vein) * exp(-vState.y * 1.15);
    color += heatLight(heat) * 5.0;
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
      attributes: [
        'position',
        'normal',
        'uv',
        'origin',
        'velocity',
        'drift',
        'spin',
        'shape',
        'tint',
      ],
      uniforms: ['kind', 'forms'],
      alphaMode: null,
      usesLights: true,
    });
    material.setFloat('kind', kind);
    material.setFloat('forms', kind === DebrisKind.Metal ? METAL_FORMS : 1);
    depth?.hide(material);
    this.batch = new ParticleBatch(
      `debris${String(kind)}`,
      capacity,
      { origin: 4, velocity: 4, drift: 4, spin: 4, shape: 4, tint: 4 },
      material,
      frame.scene,
      kind === DebrisKind.Metal
        ? createWreckage()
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
function facet(points: readonly Vector3[], triangles: readonly number[], form = 0): VertexData {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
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
      uvs.push(form, 0);
    }
  }
  const data = new VertexData();
  data.positions = positions;
  data.normals = normals;
  data.uvs = uvs;
  data.indices = indices;
  return data;
}

/** Closed pieces of a form, each with normals of its own that point away from its middle. */
class FormBuilder {
  private readonly parts: VertexData[] = [];

  constructor(private readonly form: number) {}

  add(points: readonly Vector3[], triangles: readonly number[]): void {
    const center = new Vector3();
    for (const point of points) center.addInPlace(point);
    center.scaleInPlace(1 / points.length);
    const part = facet(
      points.map((point) => point.subtract(center)),
      triangles,
      this.form,
    );
    const { positions } = part;
    if (positions) {
      for (let i = 0; i < positions.length; i += 3) {
        positions[i] = (positions[i] ?? 0) + center.x;
        positions[i + 1] = (positions[i + 1] ?? 0) + center.y;
        positions[i + 2] = (positions[i + 2] ?? 0) + center.z;
      }
    }
    this.parts.push(part);
  }

  /** A box between two points; `bend` moves its corners a little, so nothing is quite straight. */
  bar(from: Vector3, to: Vector3, width: number, height: number, rng: Rng, bend = 0.03): void {
    const along = to.subtract(from).normalize();
    const side = Vector3.Cross(along, Math.abs(along.y) < 0.9 ? Vector3.Up() : Vector3.Right());
    side.normalize();
    const up = Vector3.Cross(side, along);
    const points: Vector3[] = [];
    for (const end of [from, to]) {
      for (const [x, y] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const) {
        points.push(
          end
            .add(side.scale(x * width))
            .addInPlace(up.scale(y * height))
            .addInPlaceFromFloats(
              rng.range(-bend, bend),
              rng.range(-bend, bend),
              rng.range(-bend, bend),
            ),
        );
      }
    }
    this.add(points, BOX);
  }

  /** Rings of points around the z axis, joined to a skin: tubes, cones, torn cylinders. */
  tube(rings: readonly (readonly [z: number, radius: number])[], sides: number, rng: Rng): void {
    const points: Vector3[] = [];
    const triangles: number[] = [];
    rings.forEach(([z, radius], k) => {
      const isEnd = k === 0 || k === rings.length - 1;
      for (let i = 0; i < sides; i++) {
        const angle = (i / sides) * Math.PI * 2;
        const torn = isEnd ? rng.range(-0.22, 0.12) : 0;
        points.push(
          new Vector3(
            Math.cos(angle) * radius,
            Math.sin(angle) * radius,
            z + torn * (z < 0 ? -1 : 1),
          ),
        );
        if (k === 0) continue;
        const next = (i + 1) % sides;
        const a = (k - 1) * sides + i;
        const b = (k - 1) * sides + next;
        triangles.push(a, b, k * sides + next, a, k * sides + next, k * sides + i);
      }
    });
    for (const [first, z] of [
      [0, rings[0]?.[0] ?? 0],
      [(rings.length - 1) * sides, rings[rings.length - 1]?.[0] ?? 0],
    ] as const) {
      points.push(new Vector3(0, 0, z * 0.7));
      for (let i = 0; i < sides; i++) {
        triangles.push(points.length - 1, first + i, first + ((i + 1) % sides));
      }
    }
    this.add(points, triangles);
  }

  /** A torn, bent sheet of plating. */
  sheet(reach: number, thickness: number, bend: number, rng: Rng): void {
    const points: Vector3[] = [];
    const triangles: number[] = [];
    const rim = 13;
    const height = (x: number, z: number): number =>
      bend * (0.75 * x * x - 0.5 * z * x + 0.3 * z * z * z);
    const angles = Array.from({ length: rim }, (_, i) => (i + rng.range(-0.3, 0.3)) / rim);
    const reaches = angles.map(
      (_, i) => reach * (i % 2 === 0 ? rng.range(0.8, 1.12) : rng.range(0.5, 0.86)),
    );
    for (const layer of [1, -1]) {
      const first = points.length;
      points.push(new Vector3(0, layer * thickness, 0));
      for (let i = 0; i < rim; i++) {
        const angle = (angles[i] ?? 0) * Math.PI * 2;
        for (const share of [0.55, 1]) {
          const x = Math.cos(angle) * (reaches[i] ?? 1) * share;
          const z = Math.sin(angle) * (reaches[i] ?? 1) * share;
          const curl = share === 1 ? rng.range(-0.3, 0.3) * thickness * 3 : 0;
          points.push(
            new Vector3(x, layer * thickness * (1.1 - 0.4 * share) + height(x, z) + curl, z),
          );
        }
        const inner = first + 1 + i * 2;
        const innerNext = first + 1 + ((i + 1) % rim) * 2;
        triangles.push(first, inner, innerNext);
        triangles.push(inner, inner + 1, innerNext + 1, inner, innerNext + 1, innerNext);
      }
    }
    const under = rim * 2 + 1;
    for (let i = 0; i < rim; i++) {
      const a = 2 + i * 2;
      const b = 2 + ((i + 1) % rim) * 2;
      triangles.push(a, b, under + b, a, under + b, under + a);
    }
    this.add(points, triangles);
  }

  finish(): VertexData[] {
    return this.parts;
  }
}

/** Forms of torn metal in one geometry: two plates, a girder, a bundle of pipes, a machine part. */
const METAL_FORMS = 5;

function createWreckage(): VertexData {
  const rng = new Rng('vfx/wreckage');
  const at2 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
  const parts: VertexData[] = [];

  // Plates are drawn flat: their height is about a sixth of their width, so ribs stand far out.
  const plate = new FormBuilder(0);
  plate.sheet(1, 0.3, 1.2, rng);
  plate.bar(at2(-0.55, -0.9, -0.5), at2(0.5, -0.6, 0.62), 0.05, 0.75, rng);
  plate.bar(at2(-0.2, -0.8, 0.6), at2(0.45, -0.8, -0.55), 0.04, 0.6, rng);
  parts.push(...plate.finish());

  const panel = new FormBuilder(1);
  panel.sheet(0.92, 0.22, 2.4, rng);
  panel.bar(at2(-0.75, 0.6, -0.1), at2(0.35, 0.5, -0.2), 0.07, 0.35, rng);
  panel.bar(at2(-0.3, -1.1, -0.85), at2(-0.2, -0.9, 0.8), 0.06, 0.55, rng);
  panel.bar(at2(0.3, -1.1, -0.7), at2(0.35, -0.9, 0.7), 0.06, 0.55, rng);
  parts.push(...panel.finish());

  // Girders and pipes are drawn five times as long as they are wide.
  const girder = new FormBuilder(2);
  for (const [x, y] of [
    [-0.8, -0.8],
    [0.8, -0.8],
    [0, 0.85],
  ] as const) {
    girder.bar(
      at2(x, y, -rng.range(0.7, 1.05)),
      at2(x, y, rng.range(0.7, 1.05)),
      0.16,
      0.16,
      rng,
      0.07,
    );
  }
  for (let i = 0; i < 6; i++) {
    const z = -0.75 + i * 0.27;
    const odd = i % 2 === 0;
    girder.bar(
      at2(-0.8, -0.8, z),
      at2(odd ? 0.8 : 0, odd ? -0.8 : 0.85, z + 0.2),
      0.1,
      0.03,
      rng,
      0.02,
    );
    girder.bar(at2(0.8, -0.8, z), at2(0, 0.85, z + 0.2), 0.1, 0.03, rng, 0.02);
  }
  parts.push(...girder.finish());

  const pipes = new FormBuilder(3);
  for (let i = 0; i < 4; i++) {
    const angle = i * 1.7;
    let from = at2(Math.cos(angle) * 0.4, Math.sin(angle) * 0.4, -rng.range(0.7, 1));
    for (let k = 0; k < 4; k++) {
      const stray = 0.12 + 0.2 * k;
      const to = from.add(
        at2(rng.range(-stray, stray), rng.range(-stray, stray), rng.range(0.36, 0.5)),
      );
      pipes.bar(from, to, 0.17, 0.17, rng, 0.02);
      from = to;
    }
  }
  pipes.bar(at2(-0.7, 0, -0.3), at2(0.7, 0.1, -0.3), 0.06, 0.6, rng);
  parts.push(...pipes.finish());

  const machine = new FormBuilder(4);
  machine.tube(
    [
      [-0.95, 0.5],
      [-0.5, 0.62],
      [-0.48, 0.86],
      [-0.34, 0.86],
      [-0.32, 0.62],
      [0.3, 0.7],
      [0.32, 0.95],
      [0.44, 0.95],
      [0.46, 0.66],
      [0.9, 0.8],
    ],
    10,
    rng,
  );
  machine.bar(at2(0.55, 0.5, -0.7), at2(0.8, 0.55, 0.6), 0.09, 0.09, rng);
  machine.bar(at2(-0.6, -0.55, -0.4), at2(-0.85, -0.6, 0.95), 0.12, 0.07, rng);
  parts.push(...machine.finish());

  const all = parts[0] ?? new VertexData();
  for (const part of parts.slice(1)) all.merge(part);
  return all;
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

const middle = new Vector3();
const BOX = [
  0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 5, 1, 0, 4, 5, 3, 2, 6, 3, 6, 7, 0, 7, 4, 0, 3, 7, 1, 5, 6,
  1, 6, 2,
];
