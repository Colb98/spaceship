import { Constants } from '@babylonjs/core/Engines/constants';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Vector4 } from '@babylonjs/core/Maths/math.vector';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';

import { DEPTH_GLSL, FRAME_GLSL, MATH_GLSL } from './glsl';
import { InstancedQuads } from './InstancedQuads';
import { EFFECT_GROUP, EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';
import { VOLUME_NOISE_GLSL } from './VolumeNoise';

const CAPACITY = 10;
export const DOME_HITS = 4;

const vertexSource = `
${FRAME_GLSL}
attribute vec3 position;
attribute vec4 center;
attribute vec4 turn;
attribute vec4 extent;
attribute vec4 tint;
attribute vec4 state;
attribute vec4 hitA;
attribute vec4 hitB;
attribute vec4 hitC;
attribute vec4 hitD;
varying vec3 vRay;
varying vec3 vFrom;
varying vec3 vWay;
varying vec4 vExtent;
varying vec4 vTint;
varying vec4 vState;
varying vec4 vHitA;
varying vec4 vHitB;
varying vec4 vHitC;
varying vec4 vHitD;
varying vec3 vVisitor;
varying float vReach;
uniform vec4 visitor;
vec3 unturn(vec3 v) {
  vec3 q = -turn.xyz;
  return v + 2.0 * cross(q, cross(q, v) + turn.w * v);
}
vec3 rotate(vec3 v) { return v + 2.0 * cross(turn.xyz, cross(turn.xyz, v) + turn.w * v); }
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  vRay = vFrom = vWay = vVisitor = vec3(0.0);
  vExtent = vec4(1.0);
  vTint = vState = vHitA = vHitB = vHitC = vHitD = vec4(0.0);
  vReach = 0.0;
  if (extent.x <= 0.0) return;
  // The box around the shell. Its far sides are drawn, so it works from the inside as well.
  vec3 p = center.xyz + rotate(position * extent.xyz * 1.02);
  vRay = p - eye;
  vFrom = unturn(eye - center.xyz);
  vWay = unturn(vRay);
  vVisitor = unturn(visitor.xyz - center.xyz);
  vReach = visitor.w;
  vExtent = extent;
  vTint = tint;
  vState = state;
  vHitA = hitA;
  vHitB = hitB;
  vHitC = hitC;
  vHitD = hitD;
  gl_Position = viewProjection * vec4(p, 1.0);
}`;

const fragmentSource = `
precision highp float;
uniform float now;
uniform float pixel;
uniform vec3 eyeForward;
${DEPTH_GLSL}
${VOLUME_NOISE_GLSL}
${MATH_GLSL}
varying vec3 vRay;
varying vec3 vFrom;
varying vec3 vWay;
varying vec4 vExtent;
varying vec4 vTint;
varying vec4 vState;
varying vec4 vHitA;
varying vec4 vHitB;
varying vec4 vHitC;
varying vec4 vHitD;
varying vec3 vVisitor;
varying float vReach;
/** Distance to the border of a hexagonal cell (0 to 0.5) and its id. */
vec3 hexagon(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec4 c = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
  vec4 h = vec4(p - c.xy * s, p - (c.zw + 0.5) * s);
  vec4 best = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? vec4(h.xy, c.xy) : vec4(h.zw, c.zw + 0.5);
  vec2 q = abs(best.xy);
  return vec3(0.5 - max(dot(q, s * 0.5), q.x), best.zw);
}
/** Cells on a shell without poles: the pattern of the side of a cube that faces along \`n\`. */
vec4 cellsAt(vec3 p, vec3 n, float size) {
  vec3 w = abs(n);
  float most = max(w.x, max(w.y, w.z));
  float next = w.x + w.y + w.z - most - min(w.x, min(w.y, w.z));
  vec3 tile;
  if (w.y == most) tile = hexagon(p.xz / size);
  else if (w.x == most) tile = hexagon(p.yz / size) + vec3(0.0, 17.0, 0.0);
  else tile = hexagon(p.xy / size) + vec3(0.0, 41.0, 0.0);
  return vec4(tile, smoothstep(0.0, 0.1, most - next));
}
/** x: light of rings and heat, y: cells that are still charged by the hit. */
vec2 hitAt(vec3 p, vec4 hit, float size) {
  float age = now - hit.w;
  if (hit.w <= 0.0 || age > 1.3) return vec2(0.0);
  float d = length(p - hit.xyz * vExtent.xyz) / size;
  float left = exp(-age * 3.6);
  float ring = exp(-pow((d - age * 7.5) * 1.25, 2.0));
  return vec2(ring * left * 0.9 + exp(-d * d * 2.2) * exp(-age * 7.0) * 2.2,
    exp(-d * 0.55) * smoothstep(-0.8, 0.0, age * 9.0 - d) * left);
}
vec4 shell(vec3 p, vec3 way, float t, bool isBack) {
  float cell = vExtent.w;
  vec3 n = normalize(p / (vExtent.xyz * vExtent.xyz));
  float cosine = abs(dot(n, way));
  vec4 tile = cellsAt(p, n, cell);
  float dice = hash2d(tile.yz + 3.0);
  // Never thinner than a pixel, and gone where the cells themselves become pixels.
  float px = t * pixel / cell / max(cosine, 0.12);
  float lines = smoothstep(0.035 + px * 1.2, px * 0.3, tile.x) * tile.w * smoothstep(0.55, 0.12, px);
  float inner = smoothstep(0.2, 0.0, tile.x) * tile.w * smoothstep(0.4, 0.1, px);

  vec2 hits = hitAt(p, vHitA, cell) + hitAt(p, vHitB, cell) + hitAt(p, vHitC, cell) + hitAt(p, vHitD, cell);
  // A slow swell that wanders over the shell keeps it alive and shows its curve.
  float swell = textureLod(volumeNoise, p / vExtent.x * 0.42 + vec3(0.0, now * 0.02, vState.w), 0.0).r;
  float run = smoothstep(0.62, 0.92, swell);
  float limb = pow(1.0 - cosine, 2.6);
  // Close to the eye the wall has to be there, further away its rim is enough.
  float near = smoothstep(260.0, 40.0, t);
  float light = lines * (0.05 + 0.15 * near + 0.4 * run + 0.32 * limb) + limb * (0.15 + 0.4 * swell)
    + inner * 0.05 * (near + run) + 0.006;
  light += hits.x * (0.35 + lines) + hits.y * (lines * 1.5 + step(0.4, dice) * dice * 0.55 + inner * 0.3);

  // The shell gives way around a ship: that is how everybody learns that hulls may pass.
  float gap = length(p - vVisitor);
  float door = smoothstep(vReach, vReach * 1.35, gap);
  float frame = exp(-pow((gap - vReach * 1.22) / (vReach * 0.12), 2.0)) * step(0.5, vReach);
  light = light * door + frame * (0.2 + 1.1 * lines);

  // Rising or falling: cell by cell, from the machine outwards or from the crown down.
  float x = vState.x;
  if (x < 1.0) {
    float height = dot(normalize(p), normalize(vec3(0.0, 1.0, 0.0))) * 0.5 + 0.5;
    float order = vState.y > 0.5 ? height * 0.7 + dice * 0.3 : (1.0 - height) * 0.55 + dice * 0.45;
    float front = vState.y > 0.5 ? x * 1.1 - order : (1.0 - x) * 1.1 - order;
    if (vState.y > 0.5) {
      light *= smoothstep(0.0, 0.08, front);
      light += exp(-front * front * 700.0) * (0.5 + 2.0 * lines + dice);
    } else {
      // Cells flare up and burst before they go out.
      light *= smoothstep(0.02, -0.04, front) * (0.6 + 0.8 * step(0.5, fract(now * 14.0 + dice * 7.0)));
      light += exp(-front * front * 900.0) * (0.8 + 2.6 * lines + 1.5 * dice);
    }
  }
  return vec4(light * (isBack ? 0.62 : 1.0) * smoothstep(1.0, 7.0, t));
}
void main() {
  float len = length(vWay);
  vec3 way = vWay / len;
  vec3 o = vFrom / vExtent.xyz;
  vec3 w = way / vExtent.xyz;
  float a = dot(w, w);
  float b = dot(o, w);
  float h = b * b - a * (dot(o, o) - 1.0);
  if (h <= 0.0) discard;
  h = sqrt(h);
  float t0 = (-b - h) / a;
  float t1 = (-b + h) / a;
  float end = sceneDistance() / max(dot(normalize(vRay), eyeForward), 1e-3);
  float soft = vExtent.w * 0.16;
  float light = 0.0;
  if (t0 > 0.0) {
    light += shell(vFrom + way * t0, way, t0, false).x * smoothstep(-soft * 0.4, soft * 0.4, end - t0);
    // Where it stands on something solid it burns a bright line into it.
    light += exp(-abs(end - t0) / soft) * 0.5 * vState.x;
  }
  if (t1 > 0.0) {
    light += shell(vFrom + way * t1, way, t1, true).x * smoothstep(-soft * 0.4, soft * 0.4, end - t1);
    light += exp(-abs(end - t1) / soft) * 0.4 * vState.x;
  }
  vec3 color = mix(vTint.rgb, vec3(1.0), clamp(light * 0.22, 0.0, 0.6));
  gl_FragColor = vec4(color * light * vTint.a, 1.0);
}`;

/** One shell as it looks in this frame. */
export interface DomeLook {
  center: Vector3;
  rotation: Quaternion;
  /** Half axes in metres. */
  extents: Vector3;
  color: Color3;
  power: number;
  /** Width of a cell in metres. */
  cell: number;
  /** 0 is gone, 1 stands. */
  presence: number;
  /** Builds up from the bottom, or falls from the crown down. */
  isRising: boolean;
  seed: number;
  /** Direction from the middle in the frame of the shell, on a ball of radius 1, and birth. */
  hits: readonly Vector4[];
}

/** Shells of energy made of cells: domes over a fortress, the shield around a warship. */
export class EnergyDomes {
  readonly material: ShaderMaterial;
  private readonly boxes: InstancedQuads<
    'center' | 'turn' | 'extent' | 'tint' | 'state' | 'hitA' | 'hitB' | 'hitC' | 'hitD'
  >;
  private count = 0;

  constructor(frame: VfxFrame, noise: BaseTexture) {
    const attributes = {
      center: 4,
      turn: 4,
      extent: 4,
      tint: 4,
      state: 4,
      hitA: 4,
      hitB: 4,
      hitC: 4,
      hitD: 4,
    } as const;
    this.material = frame.createMaterial('domes', {
      vertexSource,
      fragmentSource,
      attributes: ['position', ...Object.keys(attributes)],
      uniforms: ['visitor'],
      samplers: ['volumeNoise'],
      alphaMode: Constants.ALPHA_ONEONE,
      usesDepth: true,
      ignoresDepthTest: true,
    });
    this.material.setTexture('volumeNoise', noise);
    this.material.setVector4('visitor', NOBODY);
    this.material.backFaceCulling = true;
    this.material.cullBackFaces = false;
    this.boxes = new InstancedQuads(
      'domes',
      CAPACITY,
      attributes,
      this.material,
      frame.scene,
      createCube(),
    );
    this.boxes.mesh.renderingGroupId = EFFECT_GROUP;
    this.boxes.mesh.alphaIndex = EFFECT_ORDER.shields;
  }

  get isActive(): boolean {
    return this.count > 0;
  }

  begin(): void {
    this.count = 0;
  }

  /** A ship that may pass: the shells open around it, this many metres wide. */
  setVisitor(position: Vector3 | null, reach: number): void {
    if (!position) this.material.setVector4('visitor', NOBODY);
    else {
      visitor.set(position.x, position.y, position.z, reach);
      this.material.setVector4('visitor', visitor);
    }
  }

  add(look: DomeLook): void {
    if (this.count >= CAPACITY || look.presence <= 0.001) return;
    const { data, stride } = this.boxes;
    let i = this.count++ * stride;
    const push = (x: number, y: number, z: number, w: number): void => {
      data[i++] = x;
      data[i++] = y;
      data[i++] = z;
      data[i++] = w;
    };
    const { center, rotation, extents, color } = look;
    push(center.x, center.y, center.z, 0);
    push(rotation.x, rotation.y, rotation.z, rotation.w);
    push(extents.x, extents.y, extents.z, look.cell);
    push(color.r, color.g, color.b, look.power);
    push(look.presence, look.isRising ? 1 : 0, 0, look.seed);
    for (let k = 0; k < DOME_HITS; k++) {
      const hit = look.hits[k];
      push(hit?.x ?? 0, hit?.y ?? 0, hit?.z ?? 0, hit?.w ?? 0);
    }
  }

  end(): void {
    this.boxes.upload(this.count);
  }

  warmUp(): void {
    this.boxes.warmUp();
  }

  dispose(): void {
    this.boxes.dispose();
  }
}

function createCube(): VertexData {
  const box = new VertexData();
  box.positions = [
    -1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1, -1, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1,
  ];
  // Same winding as `VolumeBoxes`.
  box.indices = [
    0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 5, 1, 0, 4, 5, 3, 6, 7, 3, 2, 6, 0, 7, 4, 0, 3, 7, 1, 6,
    2, 1, 5, 6,
  ];
  return box;
}

const NOBODY = new Vector4(0, 1e7, 0, 0.001);
const visitor = new Vector4();
