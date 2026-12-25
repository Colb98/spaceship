import { Constants } from '@babylonjs/core/Engines/constants';
import type { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';

import { DEPTH_GLSL, FRAME_GLSL, MATH_GLSL, VEIL_GLSL } from './glsl';
import { InstancedQuads } from './InstancedQuads';
import { EFFECT_GROUP, EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';

const CAPACITY = 160;
const PIECES = 26;

const vertexSource = `
${FRAME_GLSL}
${VEIL_GLSL}
attribute vec3 position;
/** start and width */
attribute vec4 from;
/** end and how far it hangs through, as a share of its length */
attribute vec4 to;
attribute vec4 tint;
/** sway in metres, speed of the beads, distance between beads, seed */
attribute vec4 look;
varying vec2 vUv;
varying vec3 vColor;
varying vec4 vLook;
varying float vMetres;
varying float vView;
varying float vThin;
vec3 along(float t, vec3 way, vec3 a, vec3 b, float len) {
  float hold = sin(t * 3.14159);
  float phase = look.w * 17.0;
  float s1 = sin(t * 9.0 + now * 3.1 + phase) + 0.5 * sin(t * 23.0 - now * 5.3 + phase * 2.0);
  float s2 = sin(t * 7.0 - now * 2.7 + phase * 3.0) + 0.5 * sin(t * 19.0 + now * 6.1 + phase);
  return from.xyz + way * t + (a * s1 + b * s2) * look.x * hold
    + a * to.w * len * 4.0 * t * (1.0 - t);
}
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  vUv = position.xy;
  vColor = vec3(0.0);
  vLook = look;
  vMetres = 0.0;
  vView = 0.0;
  vThin = 1.0;
  if (from.w <= 0.0) return;
  vec3 way = to.xyz - from.xyz;
  float len = length(way);
  vec3 unit = way / max(len, 1e-3);
  vec3 a = normalize(cross(unit, abs(unit.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
  // Each thread hangs to a side of its own.
  float turn = look.w * 6.2831853;
  vec3 b = cross(unit, a);
  vec3 u = a * cos(turn) + b * sin(turn);
  vec3 v = cross(unit, u);
  float t = position.y;
  vec3 p = along(t, way, u, v, len);
  vec3 ahead = along(t + 0.01, way, u, v, len) - p;
  vec3 toEye = eye - p;
  float far = length(toEye);
  // The quad is much wider than the thread, for its glow.
  float width = max(from.w, far * pixel * 0.7);
  vec3 side = normalize(cross(ahead, toEye) + vec3(1e-6));
  p += side * position.x * width * 5.0;
  gl_Position = viewProjection * vec4(p, 1.0);
  vMetres = t * len;
  vView = dot(p - eye, eyeForward);
  vThin = from.w / width;
  vColor = tint.rgb * tint.a * mix(1.0, vThin, 0.6) * clearTo(p) * smoothstep(1.0, 9.0, far);
}`;

const fragmentSource = `
precision highp float;
uniform float now;
${DEPTH_GLSL}
${MATH_GLSL}
varying vec2 vUv;
varying vec3 vColor;
varying vec4 vLook;
varying float vMetres;
varying float vView;
varying float vThin;
void main() {
  float d = abs(vUv.x) * 5.0;
  float core = exp(-d * d * 1.5);
  float halo = pow(max(1.0 - abs(vUv.x), 0.0), 3.0) * 0.22 * vThin;
  // Light runs along the thread in beads.
  float bead = pow(0.5 + 0.5 * sin((vMetres / max(vLook.z, 1.0) - now * vLook.y) * TAU + vLook.w * 9.0), 6.0);
  float grain = 0.75 + 0.5 * noise2(vec2(vMetres * 0.09 + vLook.w * 31.0, now * 1.7));
  float ends = smoothstep(0.0, 0.02, vUv.y) * smoothstep(1.0, 0.98, vUv.y);
  float light = (core * (0.55 + 1.8 * bead) + halo * (0.6 + bead)) * grain * ends;
  float seen = smoothstep(-1.5, 0.5, sceneDistance() - vView);
  vec3 white = vec3(dot(vColor, vec3(0.4)));
  gl_FragColor = vec4(mix(vColor, white, core * 0.45) * light * seen, 1.0);
}`;

/** Threads of light between two places: silk, tethers, lines of force. Written every frame. */
export class Threads {
  private readonly strips: InstancedQuads<'from' | 'to' | 'tint' | 'look'>;
  private count = 0;
  private width = 0.2;
  private sway = 0;
  private sag = 0;
  private flow = 0;
  private spacing = 40;

  constructor(frame: VfxFrame) {
    const material = frame.createMaterial('threads', {
      vertexSource,
      fragmentSource,
      attributes: ['position', 'from', 'to', 'tint', 'look'],
      alphaMode: Constants.ALPHA_ONEONE,
      isVeiled: true,
      usesDepth: true,
      ignoresDepthTest: true,
    });
    this.strips = new InstancedQuads(
      'threads',
      CAPACITY,
      { from: 4, to: 4, tint: 4, look: 4 },
      material,
      frame.scene,
      createStrip(),
    );
    this.strips.mesh.renderingGroupId = EFFECT_GROUP;
    this.strips.mesh.alphaIndex = EFFECT_ORDER.plumes;
  }

  begin(): void {
    this.count = 0;
  }

  /**
   * Look of the threads that are added next. `width` is half of it in metres, `sway` how far
   * they tremble, `sag` the share of its length that one hangs through. Light runs along them in
   * beads, `spacing` metres apart: `flow` of them pass each second, backwards when negative.
   */
  style(width: number, sway = 0, sag = 0, flow = 0, spacing = 40): this {
    this.width = width;
    this.sway = sway;
    this.sag = sag;
    this.flow = flow;
    this.spacing = spacing;
    return this;
  }

  /** For this frame only. Two threads with the same `seed`, 0 to 1, move alike. */
  add(from: Vector3, to: Vector3, color: Color3, power: number, seed = 0): void {
    if (this.count >= CAPACITY || power <= 0.002) return;
    const { data, stride } = this.strips;
    const i = this.count++ * stride;
    data[i] = from.x;
    data[i + 1] = from.y;
    data[i + 2] = from.z;
    data[i + 3] = this.width;
    data[i + 4] = to.x;
    data[i + 5] = to.y;
    data[i + 6] = to.z;
    data[i + 7] = this.sag;
    data[i + 8] = color.r;
    data[i + 9] = color.g;
    data[i + 10] = color.b;
    data[i + 11] = power;
    data[i + 12] = this.sway;
    data[i + 13] = this.flow;
    data[i + 14] = this.spacing;
    data[i + 15] = seed;
  }

  end(): void {
    this.strips.upload(this.count);
  }

  warmUp(): void {
    this.strips.warmUp();
  }

  dispose(): void {
    this.strips.dispose();
  }
}

function createStrip(): VertexData {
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
