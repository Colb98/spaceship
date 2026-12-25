import { Constants } from '@babylonjs/core/Engines/constants';
import type { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateIcoSphereVertexData } from '@babylonjs/core/Meshes/Builders/icoSphereBuilder';

import type { Entity } from '@/gameplay/Entity';

import { DEPTH_GLSL, FRAME_GLSL, MATH_GLSL } from './glsl';
import { InstancedQuads } from './InstancedQuads';
import { EFFECT_GROUP, EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';

const CAPACITY = 40;

/** What the shell shows. The numbers are used by the shader. */
const ShieldMode = { Hit: 0, Up: 1, Down: 2, Hold: 3 } as const;
type ShieldMode = (typeof ShieldMode)[keyof typeof ShieldMode];

const LIFE: Readonly<Record<ShieldMode, number>> = { 0: 0.55, 1: 0.75, 2: 0.7, 3: 1 };

const vertexSource = `
${FRAME_GLSL}
attribute vec3 position;
attribute vec4 rowX;
attribute vec4 rowY;
attribute vec4 rowZ;
attribute vec4 impact;
attribute vec4 state;
attribute vec4 tint;
varying vec3 vUnit;
varying vec3 vNormal;
varying vec3 vToEye;
varying vec4 vImpact;
varying vec4 vState;
varying vec4 vTint;
varying float vView;
void main() {
  float grow = state.y > 1.5 && state.y < 2.5 ? 1.0 + 0.16 * state.x : 1.0;
  vec4 unit = vec4(position * grow, 1.0);
  vec3 p = vec3(dot(rowX, unit), dot(rowY, unit), dot(rowZ, unit));
  vec3 columns = vec3(
    length(vec3(rowX.x, rowY.x, rowZ.x)),
    length(vec3(rowX.y, rowY.y, rowZ.y)),
    length(vec3(rowX.z, rowY.z, rowZ.z)));
  // The normal of a stretched sphere leans the other way than its points.
  vec3 n = position / (columns * columns);
  vNormal = normalize(vec3(dot(rowX.xyz, n), dot(rowY.xyz, n), dot(rowZ.xyz, n)));
  // Metres on the shell, so that all shields have cells of the same size.
  vUnit = position * columns;
  vToEye = eye - p;
  vImpact = vec4(impact.xyz * columns, impact.w);
  vState = state;
  vTint = tint;
  vView = dot(p - eye, eyeForward);
  gl_Position = viewProjection * vec4(p, 1.0);
}`;

const fragmentSource = `
precision highp float;
${DEPTH_GLSL}
${MATH_GLSL}
varying vec3 vUnit;
varying vec3 vNormal;
varying vec3 vToEye;
varying vec4 vImpact;
varying vec4 vState;
varying vec4 vTint;
varying float vView;
/** Distance to the border of a hexagonal cell (0 to 0.5) and its id. */
vec3 hexagon(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec4 c = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
  vec4 h = vec4(p - c.xy * s, p - (c.zw + 0.5) * s);
  vec4 best = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? vec4(h.xy, c.xy) : vec4(h.zw, c.zw + 0.5);
  vec2 q = abs(best.xy);
  return vec3(0.5 - max(dot(q, s * 0.5), q.x), best.zw);
}
void main() {
  float x = vState.x;
  float mode = vState.y;
  float size = vState.z;
  float cell = vState.w;
  vec3 tile;
  float clear = 1.0;
  if (mode < 0.5) {
    // A flat pattern laid on the shell at the point of impact: no seams where it is seen.
    vec3 up = normalize(vImpact.xyz);
    vec3 side = normalize(cross(up, abs(up.y) < 0.8 ? vec3(0, 1, 0) : vec3(0, 0, 1)));
    vec3 q = vUnit - vImpact.xyz;
    tile = hexagon(vec2(dot(q, side), dot(q, cross(up, side))) / cell);
  } else {
    // Projected along the main axis of the shell; lines fade where two projections meet.
    vec3 w = abs(normalize(vUnit));
    float most = max(w.x, max(w.y, w.z));
    float next = w.x + w.y + w.z - most - min(w.x, min(w.y, w.z));
    clear = smoothstep(0.0, 0.14, most - next);
    if (w.y == most) tile = hexagon(vUnit.xz / cell);
    else if (w.x == most) tile = hexagon(vUnit.yz / cell) + vec3(0.0, 17.0, 0.0);
    else tile = hexagon(vUnit.xy / cell) + vec3(0.0, 41.0, 0.0);
  }
  float border = tile.x;
  float dice = hash2d(tile.yz);
  float lines = (smoothstep(0.06, 0.0, border) + 0.3 * smoothstep(0.17, 0.0, border)) * clear;
  float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vToEye))), 2.5);
  float left = 1.0 - x;
  float light = 0.0;
  if (mode < 0.5) {
    float d = length(vUnit - vImpact.xyz) / size;
    float front = x * 1.25;
    float ring = exp(-pow((d - front) * 7.0, 2.0)) * left;
    float ripple = exp(-pow((d - front * 0.62) * 9.0, 2.0)) * left * 0.6;
    float heat = exp(-d * d * 16.0) * pow(left, 2.5);
    float area = smoothstep(0.95, 0.1, d) * left * left;
    float cells = step(0.45, dice + (1.0 - d) * 0.5) * (0.3 + 0.7 * dice);
    light = lines * (area * 0.8 + ring * 1.3) + cells * area * 0.16 + (ring + ripple) * 0.14
      + heat * 2.2;
  } else if (mode < 1.5) {
    // The shell builds up from the nose backwards.
    float place = vUnit.z / max(size, 0.01) * 0.5 + 0.5;
    float front = x * 1.5;
    float d = front - (1.0 - place);
    float built = smoothstep(0.0, 0.05, d) * smoothstep(0.55, 0.12, d);
    light = lines * built * 1.4 + exp(-pow(d * 14.0, 2.0)) * (0.6 + lines) + rim * built * 0.8
      + built * dice * 0.16;
  } else if (mode > 2.5) {
    // Steady: seams with light running along them, single cells that breathe, a clear rim.
    float run = 0.5 + 0.5 * sin(vUnit.z / max(size, 1.0) * 9.0 - x * 7.0);
    float breath = pow(0.5 + 0.5 * sin(x * (1.2 + dice * 2.4) + dice * 40.0), 8.0);
    light = lines * (0.16 + 0.62 * run * run) + rim * 1.1 + breath * 0.2 + 0.02;
  } else {
    // Cells go out one after the other while the shell bursts outwards.
    float gone = step(dice, x * 1.5);
    float spark = smoothstep(0.16, 0.0, abs(dice - x * 1.5)) * 1.6;
    light = (lines * 1.6 + rim * 0.5) * (1.0 - gone) * left + spark * (0.3 + lines) * left;
    light += rim * exp(-x * 16.0) * 1.6;
  }
  float seen = smoothstep(-0.5, 0.4, sceneDistance() - vView);
  float facing = 0.45 + 0.55 * step(0.0, dot(vNormal, vToEye));
  vec3 color = mix(vTint.rgb, vec3(1.0), clamp(light * 0.11, 0.0, 0.5));
  gl_FragColor = vec4(color * light * vTint.a * seen * facing, 1.0);
}`;

interface Flash {
  entity: Entity | null;
  mode: ShieldMode;
  birth: number;
  power: number;
  readonly impact: Vector3;
  readonly tint: { r: number; g: number; b: number };
}

/** Half extents of the shells, measured once per entity from its collider. */
interface Shell {
  readonly center: Vector3;
  readonly extents: Vector3;
}

/** Energy shells: a hexagonal flash that runs out from each hit, building up and bursting. */
export class Shields {
  private readonly quads: InstancedQuads<'rowX' | 'rowY' | 'rowZ' | 'impact' | 'state' | 'tint'>;
  private readonly flashes: Flash[] = Array.from({ length: CAPACITY }, () => ({
    entity: null,
    mode: ShieldMode.Hit,
    birth: 0,
    power: 1,
    impact: new Vector3(),
    tint: { r: 1, g: 1, b: 1 },
  }));
  private readonly shells = new WeakMap<Entity, Shell>();
  private cursor = 0;
  /** Shells that stay up, for this frame only. */
  private readonly held: Flash[] = Array.from({ length: 6 }, () => ({
    entity: null,
    mode: ShieldMode.Hold,
    birth: 0,
    power: 1,
    impact: new Vector3(),
    tint: { r: 1, g: 1, b: 1 },
  }));
  private heldCount = 0;

  constructor(private readonly frame: VfxFrame) {
    const material = frame.createMaterial('shields', {
      vertexSource,
      fragmentSource,
      attributes: ['position', 'rowX', 'rowY', 'rowZ', 'impact', 'state', 'tint'],
      alphaMode: Constants.ALPHA_ONEONE,
      usesDepth: true,
      ignoresDepthTest: true,
    });
    this.quads = new InstancedQuads(
      'shields',
      CAPACITY,
      { rowX: 4, rowY: 4, rowZ: 4, impact: 4, state: 4, tint: 4 },
      material,
      frame.scene,
      CreateIcoSphereVertexData({ radius: 1, subdivisions: 9, flat: false }),
    );
    this.quads.mesh.renderingGroupId = EFFECT_GROUP;
    this.quads.mesh.alphaIndex = EFFECT_ORDER.shields;
  }

  hit(birth: number, entity: Entity, position: Vector3, color: Color3, power: number): void {
    const flash = this.add(birth, entity, ShieldMode.Hit, color, power);
    if (!flash) return;
    const shell = this.shellOf(entity);
    position.subtractToRef(entity.position, scratch);
    entity.rotation.conjugateToRef(inverse);
    scratch.rotateByQuaternionToRef(inverse, scratch);
    scratch.subtractInPlace(shell.center).divideInPlace(shell.extents);
    flash.impact.copyFrom(scratch.normalize());
  }

  raise(birth: number, entity: Entity, color: Color3): void {
    this.add(birth, entity, ShieldMode.Up, color, 1);
  }

  collapse(birth: number, entity: Entity, color: Color3): void {
    this.add(birth, entity, ShieldMode.Down, color, 1.3);
  }

  /** Call once per frame before `hold`. */
  begin(): void {
    this.heldCount = 0;
  }

  /** Keeps a shell up for this frame: a shield that nothing gets through. */
  hold(entity: Entity, color: Color3, power: number): void {
    const flash = this.held[this.heldCount];
    if (!flash || power <= 0.01) return;
    this.heldCount++;
    flash.entity = entity;
    flash.power = power;
    flash.tint.r = color.r;
    flash.tint.g = color.g;
    flash.tint.b = color.b;
  }

  /** `blend` places the shells between the last two simulation states, like the ship views. */
  update(blend: number): void {
    const { now } = this.frame;
    const { data, stride } = this.quads;
    let count = 0;
    for (const flash of this.flashes) {
      const { entity } = flash;
      if (!entity) continue;
      const x = (now - flash.birth) / LIFE[flash.mode];
      if (x >= 1 || (!entity.isAlive && flash.mode !== ShieldMode.Down)) {
        flash.entity = null;
        continue;
      }
      if (x >= 0) this.write(data, count++ * stride, flash, entity, x, blend);
    }
    for (let i = 0; i < this.heldCount; i++) {
      const flash = this.held[i];
      if (!flash?.entity || count >= CAPACITY) continue;
      this.write(data, count++ * stride, flash, flash.entity, now % 1000, blend);
    }
    this.quads.upload(count);
  }

  /** See `InstancedQuads.warmUp`. Ended by the next `update`. */
  warmUp(): void {
    this.quads.warmUp();
  }

  clear(): void {
    for (const flash of this.flashes) flash.entity = null;
  }

  dispose(): void {
    this.quads.dispose();
  }

  private add(
    birth: number,
    entity: Entity,
    mode: ShieldMode,
    color: Color3,
    power: number,
  ): Flash | null {
    const flash = this.flashes[this.cursor];
    this.cursor = (this.cursor + 1) % CAPACITY;
    if (!flash) return null;
    flash.entity = entity;
    flash.mode = mode;
    flash.birth = birth;
    flash.power = power;
    flash.tint.r = color.r;
    flash.tint.g = color.g;
    flash.tint.b = color.b;
    return flash;
  }

  private write(
    data: Float32Array,
    i: number,
    flash: Flash,
    entity: Entity,
    x: number,
    blend: number,
  ): void {
    const shell = this.shellOf(entity);
    Vector3.LerpToRef(entity.previousPosition, entity.position, blend, place);
    Quaternion.SlerpToRef(entity.previousRotation, entity.rotation, blend, rotation);
    shell.center.rotateByQuaternionToRef(rotation, scratch);
    place.addInPlace(scratch);
    Matrix.ComposeToRef(shell.extents, rotation, place, matrix);
    const { m } = matrix;
    for (let row = 0; row < 3; row++) {
      for (let column = 0; column < 4; column++) {
        data[i + row * 4 + column] = m[column * 4 + row] ?? 0;
      }
    }
    const { x: ex, y: ey, z: ez } = shell.extents;
    const largest = Math.max(ex, ey, ez);
    data[i + 12] = flash.impact.x;
    data[i + 13] = flash.impact.y;
    data[i + 14] = flash.impact.z;
    data[i + 15] = 0;
    data[i + 16] = x;
    data[i + 17] = flash.mode;
    // Light shots ruffle a few cells, heavy ones shake the whole shell.
    data[i + 18] =
      flash.mode === ShieldMode.Hit ? Math.min(largest, 14) * (0.12 + 0.44 * flash.power) : ez;
    // Hits are seen close by, whole shells of large hulls from afar: their cells grow with them.
    const largestCell = flash.mode === ShieldMode.Hit ? 1.1 : 9;
    data[i + 19] = Math.min(largestCell, Math.max(0.42, largest * 0.075));
    data[i + 20] = flash.tint.r;
    data[i + 21] = flash.tint.g;
    data[i + 22] = flash.tint.b;
    data[i + 23] = flash.power;
  }

  private shellOf(entity: Entity): Shell {
    const known = this.shells.get(entity);
    if (known) return known;
    low.setAll(Infinity);
    high.setAll(-Infinity);
    const include = (point: Vector3, radius: number): void => {
      low.minimizeInPlaceFromFloats(point.x - radius, point.y - radius, point.z - radius);
      high.maximizeInPlaceFromFloats(point.x + radius, point.y + radius, point.z + radius);
    };
    for (const shape of entity.shapes) {
      if (shape.kind === 'sphere') include(shape.center, shape.radius);
      else if (shape.kind === 'capsule') {
        include(shape.from, shape.radius);
        include(shape.to, shape.radius);
      } else include(shape.center, shape.half.length());
    }
    const center = low.add(high).scaleInPlace(0.5);
    const extents = high.subtract(low).scaleInPlace(0.5 * 1.32);
    // A flat ship still gets a rounded shell, or the light would lie on its skin.
    const least = Math.max(extents.x, extents.y, extents.z) * 0.42;
    extents.maximizeInPlaceFromFloats(least, least, least);
    const shell = { center, extents };
    this.shells.set(entity, shell);
    return shell;
  }
}

const scratch = new Vector3();
const place = new Vector3();
const low = new Vector3();
const high = new Vector3();
const rotation = new Quaternion();
const inverse = new Quaternion();
const matrix = new Matrix();
