import { Constants } from '@babylonjs/core/Engines/constants';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';

import { Rng } from '@/core/Rng';

import { FRAME_GLSL, MATH_GLSL } from './glsl';
import { InstancedQuads } from './InstancedQuads';
import { EFFECT_GROUP, EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';

const GRAINS = 900;
const STONES = 90;
const HERALDS = 150;
/** Sides of the cubes around the camera in which things fall, metres. */
const GRAIN_CUBE = 420;
const STONE_CUBE = 520;
const HERALD_CUBE = 640;

const FALL_GLSL = `
uniform vec3 travel;
uniform vec3 way;
/** speed, share that shows, brightness */
uniform vec3 fall;
/** Place in a cube that repeats around the camera, carried along by the pull. */
vec3 placeOf(vec4 seed, float cube, float haste) {
  return mod(seed.xyz * cube + travel * haste - eye, cube) - cube * 0.5;
}
float borderOf(vec3 p, float cube) {
  vec3 q = abs(p) / (cube * 0.5);
  return smoothstep(1.0, 0.72, max(q.x, max(q.y, q.z)));
}
`;

const grainVertex = `
${FRAME_GLSL}
${FALL_GLSL}
attribute vec3 position;
attribute vec4 seed;
varying vec2 vUv;
varying float vLight;
void main() {
  float cube = ${GRAIN_CUBE.toFixed(1)};
  float haste = 0.7 + 0.6 * seed.w;
  vec3 head = placeOf(seed, cube, haste);
  // As long as the way of a moment on a slow shutter, seen from space and not from the ship.
  float len = (0.4 + fall.x * haste * 0.14) * (0.6 + 0.8 * seed.x);
  vec3 p = head - way * len * (0.5 - position.y * 0.5);
  float far = length(p);
  float base = 0.05 + 0.09 * seed.w * seed.w;
  float width = max(base, far * pixel * 0.85);
  vec3 side = normalize(cross(way, -p) + vec3(1e-6));
  gl_Position = viewProjection * vec4(p + eye + side * position.x * width, 1.0);
  vUv = position.xy;
  vLight = step(seed.y, fall.y) * fall.z * borderOf(head, cube) * smoothstep(3.0, 16.0, far)
    * pow(base / width, 0.75);
}`;

const grainFragment = `
precision highp float;
uniform vec3 tint;
varying vec2 vUv;
varying float vLight;
void main() {
  float across = max(1.0 - vUv.x * vUv.x, 0.0);
  float tail = smoothstep(-1.0, 0.9, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
  gl_FragColor = vec4(tint * across * tail * vLight, 1.0);
}`;

const stoneVertex = `
${FRAME_GLSL}
${MATH_GLSL}
${FALL_GLSL}
attribute vec3 position;
attribute vec4 seed;
varying vec3 vNormal;
varying vec3 vToEye;
varying float vShade;
varying float vShown;
void main() {
  float cube = ${STONE_CUBE.toFixed(1)};
  vec3 place = placeOf(seed, cube, 0.75 + 0.5 * seed.w);
  vec3 dice = hash3(seed.w * 97.0 + seed.x * 31.0);
  // Mostly gravel, now and then a stone as large as a cockpit.
  float size = 0.22 + 2.1 * pow(dice.x, 5.0) + 0.35 * dice.y;
  float angle = now * (0.5 + 2.6 * dice.y) / (0.6 + size) + dice.z * 40.0;
  vec3 axis = normalize(dice - 0.5 + vec3(0.01));
  vec3 lump = position * (0.75 + 0.5 * hash3(dot(position, vec3(13.1, 7.7, 3.3)) + floor(seed.x * 50.0)));
  float c = cos(angle);
  float s = sin(angle);
  vec3 q = lump * c + cross(axis, lump) * s + axis * dot(axis, lump) * (1.0 - c);
  vec3 n = position * c + cross(axis, position) * s + axis * dot(axis, position) * (1.0 - c);
  float shown = step(seed.y, fall.y) * borderOf(place, cube);
  // It grows in at the border instead of popping up.
  vec3 p = place + q * size * shown;
  vNormal = n;
  vToEye = -p;
  vShade = 0.65 + 0.7 * dice.y;
  vShown = shown;
  gl_Position = shown > 0.01 && length(place) > 7.0 ? viewProjection * vec4(p + eye, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
}`;

const stoneFragment = `
precision highp float;
uniform vec3 sunDirection;
uniform vec3 sunColor;
uniform vec3 ambientColor;
uniform vec3 stone;
varying vec3 vNormal;
varying vec3 vToEye;
varying float vShade;
varying float vShown;
void main() {
  // Flat facets from the shape itself.
  vec3 n = normalize(cross(dFdx(vToEye), dFdy(vToEye)));
  if (dot(n, vToEye) < 0.0) n = -n;
  float sun = max(dot(n, sunDirection), 0.0);
  float rim = pow(1.0 - max(dot(n, normalize(vToEye)), 0.0), 3.0) * max(dot(-normalize(vToEye), sunDirection), 0.0);
  gl_FragColor = vec4(stone * vShade * (sunColor * (sun + rim * 0.7) + ambientColor * 1.6), 1.0);
}`;

const heraldVertex = `
${FRAME_GLSL}
attribute vec3 position;
attribute vec4 seed;
uniform vec3 way;
/** Metres that the heralds have run, share of them that shows, brightness */
uniform vec3 fall;
varying vec2 vUv;
varying float vLight;
varying float vWing;
void main() {
  float cube = ${HERALD_CUBE.toFixed(1)};
  vec3 p = mod(seed.xyz * cube + way * fall.x * (0.8 + 0.4 * seed.w) - eye, cube) - cube * 0.5;
  float far = length(p);
  vec3 side = normalize(cross(way, -p) + vec3(1e-6));
  // A dart: a long tail along the new way down, and two short wings that show its sense.
  float tail = 55.0 + 60.0 * seed.w;
  float size = 3.2 + 2.6 * seed.w;
  float width = max(0.22 + 0.2 * seed.z, far * pixel);
  vec3 q;
  if (position.z < 0.5) q = p - way * (0.5 - position.y * 0.5) * tail + side * position.x * width;
  else {
    float wing = position.z > 1.5 ? 1.0 : -1.0;
    vec3 out_ = normalize(side * wing * 0.48 - way);
    q = p + out_ * (0.5 - position.y * 0.5) * size + normalize(cross(out_, -p)) * position.x * width * 1.2;
  }
  gl_Position = viewProjection * vec4(q + eye, 1.0);
  vUv = position.xy;
  vWing = step(0.5, position.z);
  vec3 border = abs(p) / (cube * 0.5);
  vLight = step(seed.y, fall.y) * fall.z * smoothstep(1.0, 0.7, max(border.x, max(border.y, border.z)))
    * smoothstep(30.0, 90.0, far) * min((0.22 + 0.2 * seed.z) / width + 0.35, 1.0);
}`;

const heraldFragment = `
precision highp float;
uniform vec3 tint;
varying vec2 vUv;
varying float vLight;
varying float vWing;
void main() {
  float across = max(1.0 - vUv.x * vUv.x, 0.0);
  float along = vUv.y * 0.5 + 0.5;
  float light = across * mix(pow(along, 2.6), smoothstep(0.0, 0.75, along), vWing);
  gl_FragColor = vec4(tint * light * vLight * 3.4, 1.0);
}`;

/**
 * Dust and stones around the camera that fall wherever the gravity pulls them, and arrowheads of
 * light that run ahead in the direction in which everything is about to fall.
 */
export class FallingDust {
  readonly herald = new Color3(1, 0.72, 0.3);
  private readonly grains: InstancedQuads<'seed'>;
  private readonly stones: InstancedQuads<'seed'>;
  private readonly heralds: InstancedQuads<'seed'>;
  private readonly travel = new Vector3();
  private readonly way = new Vector3(0, -1, 0);
  private readonly fall = new Vector3();
  private speed = 0;
  private run = 0;

  constructor(
    frame: VfxFrame,
    /** 0 to 1: fewer of everything on slow machines. */
    density: number,
  ) {
    const create = (
      name: string,
      vertexSource: string,
      fragmentSource: string,
      count: number,
      alphaMode: number | null,
      geometry?: VertexData,
    ): InstancedQuads<'seed'> => {
      const material = frame.createMaterial(name, {
        vertexSource,
        fragmentSource,
        attributes: ['position', 'seed'],
        uniforms: ['travel', 'way', 'fall', 'tint', 'stone'],
        alphaMode,
      });
      const quads = new InstancedQuads(name, count, { seed: 4 }, material, frame.scene, geometry);
      const rng = new Rng(name);
      for (let i = 0; i < quads.data.length; i++) quads.data[i] = rng.next();
      quads.upload(Math.max(1, Math.round(count * density)));
      quads.mesh.setEnabled(false);
      return quads;
    };
    const { ALPHA_ONEONE } = Constants;
    this.grains = create('fallingGrains', grainVertex, grainFragment, GRAINS, ALPHA_ONEONE);
    // Drawn with the solid things: a stone hides what is behind it.
    this.stones = create('fallingStones', stoneVertex, stoneFragment, STONES, null, createLump());
    this.heralds = create(
      'fallHeralds',
      heraldVertex,
      heraldFragment,
      HERALDS,
      ALPHA_ONEONE,
      createDart(),
    );
    for (const { mesh } of [this.grains, this.heralds]) {
      mesh.renderingGroupId = EFFECT_GROUP;
      mesh.alphaIndex = EFFECT_ORDER.glows;
    }
    materialOf(this.grains).setColor3('tint', new Color3(0.62, 0.74, 0.8));
    materialOf(this.stones).setColor3('stone', new Color3(0.17, 0.165, 0.16));
    this.write();
  }

  /**
   * `pull` is the acceleration at the camera, metres per second squared; `presence` from 0 to 1
   * fades everything in at the border of the place.
   */
  update(pull: Vector3, presence: number, dt: number): void {
    const strength = pull.length();
    const isShown = presence > 0.01;
    this.grains.mesh.setEnabled(isShown);
    this.stones.mesh.setEnabled(isShown);
    if (!isShown) return;
    // Air would hold falling dust at a steady speed; here it only makes the direction readable.
    const wanted = strength * 1.15;
    this.speed += (wanted - this.speed) * (1 - Math.exp(-dt / 0.6));
    if (strength > 0.5) {
      pull.scaleToRef(1 / strength, target);
      const share = 1 - Math.exp(-dt / 0.45);
      Vector3.LerpToRef(this.way, target, share, this.way);
      if (this.way.lengthSquared() < 1e-3) this.way.copyFrom(target);
      this.way.normalize();
    }
    this.way.scaleAndAddToRef(this.speed * dt, this.travel);
    // The cubes repeat, so the way may be cut short before it loses precision.
    if (this.travel.lengthSquared() > 1e10) this.travel.setAll(0);
    this.fall.set(this.speed, 0.35 + 0.65 * presence, presence * (0.5 + this.speed * 0.013));
    this.write();
  }

  /** `power` from 0 to 1 shows where down will be; the arrowheads hurry as the moment nears. */
  announce(direction: Vector3, power: number, haste: number, dt: number): void {
    const isShown = power > 0.01;
    this.heralds.mesh.setEnabled(isShown);
    if (!isShown) return;
    this.run = (this.run + (70 + 260 * haste) * dt) % 1e5;
    const material = materialOf(this.heralds);
    material.setVector3('way', direction);
    material.setVector3('fall', heraldFall.set(this.run, 1, power));
    material.setColor3('tint', this.herald);
  }

  warmUp(): void {
    for (const { mesh } of [this.grains, this.stones, this.heralds]) mesh.setEnabled(true);
  }

  coolDown(): void {
    for (const { mesh } of [this.grains, this.stones, this.heralds]) mesh.setEnabled(false);
  }

  dispose(): void {
    this.grains.dispose();
    this.stones.dispose();
    this.heralds.dispose();
  }

  private write(): void {
    for (const quads of [this.grains, this.stones]) {
      const material = materialOf(quads);
      material.setVector3('travel', this.travel);
      material.setVector3('way', this.way);
      material.setVector3('fall', this.fall);
    }
  }
}

function materialOf({ mesh }: InstancedQuads<'seed'>): ShaderMaterial {
  return mesh.material as ShaderMaterial;
}

/** An octahedron with split faces: rough enough once the shader has pushed its corners around. */
function createLump(): VertexData {
  const corners = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ] as const;
  const faces = [
    [0, 2, 4],
    [2, 1, 4],
    [1, 3, 4],
    [3, 0, 4],
    [2, 0, 5],
    [1, 2, 5],
    [3, 1, 5],
    [0, 3, 5],
  ] as const;
  const positions: number[] = [];
  const indices: number[] = [];
  const known = new Map<string, number>();
  const vertex = (x: number, y: number, z: number): number => {
    const size = Math.hypot(x, y, z);
    const key = [x / size, y / size, z / size].map((v) => v.toFixed(3)).join();
    let index = known.get(key);
    if (index === undefined) {
      index = positions.length / 3;
      positions.push(x / size, y / size, z / size);
      known.set(key, index);
    }
    return index;
  };
  type Corner = (typeof corners)[number];
  const at = ([x, y, z]: Corner): number => vertex(x, y, z);
  const between = (p: Corner, q: Corner): number => vertex(p[0] + q[0], p[1] + q[1], p[2] + q[2]);
  for (const [i, j, k] of faces) {
    const [a, b, c] = [corners[i], corners[j], corners[k]];
    const [ab, bc, ca] = [between(a, b), between(b, c), between(c, a)];
    indices.push(at(a), ab, ca, ab, at(b), bc, ca, bc, at(c), ab, bc, ca);
  }
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  return data;
}

/** Three bars that meet in a point: z tells the tail from the two wings. */
function createDart(): VertexData {
  const data = new VertexData();
  data.positions = [0, 1, 2].flatMap((z) => [-1, -1, z, 1, -1, z, 1, 1, z, -1, 1, z]);
  data.indices = [0, 4, 8].flatMap((i) => [i, i + 1, i + 2, i, i + 2, i + 3]);
  return data;
}

const target = new Vector3();
const heraldFall = new Vector3();
