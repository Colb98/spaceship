import { Constants } from '@babylonjs/core/Engines/constants';
import type { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { DEPTH_GLSL, FRAME_GLSL, MATH_GLSL, VEIL_GLSL } from './glsl';
import { ParticleBatch } from './ParticleBatch';
import { EFFECT_GROUP, EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';

const vertexSource = `
${FRAME_GLSL}
${VEIL_GLSL}
attribute vec3 position;
attribute vec4 head;
attribute vec4 tail;
attribute vec4 headWay;
attribute vec4 tailWay;
attribute vec4 tint;
varying vec2 vUv;
varying vec3 vColor;
varying float vMetres;
varying float vView;
void main() {
  float end = position.y * 0.5 + 0.5;
  vec4 place = mix(tail, head, end);
  vec3 way = mix(tailWay.xyz, headWay.xyz, end);
  float life = tailWay.w;
  float x = (now - place.w) / life;
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  vUv = position.xy;
  vColor = vec3(0.0);
  vMetres = 0.0;
  vView = 0.0;
  if (now < head.w || now >= tail.w + life) return;
  x = clamp(x, 0.0, 1.0);
  vec3 toEye = eye - place.xyz;
  float far = length(toEye);
  // Neighbouring pieces share the direction at their joint, so the band has no gaps.
  vec3 side = normalize(cross(way, toEye) + vec3(1e-6));
  float base = headWay.w * (1.0 + tint.w * x);
  float width = max(base, far * pixel * 0.9);
  vec3 p = place.xyz + side * position.x * width;
  gl_Position = viewProjection * vec4(p, 1.0);
  float left = 1.0 - x;
  vColor = tint.rgb * left * left * smoothstep(0.0, 0.07, now - place.w)
    * min(base / width, 1.0) * smoothstep(1.5, 9.0, far)
    / (1.0 + tint.w * x * 0.6) * clearTo(place.xyz);
  vMetres = place.w;
  vView = dot(p - eye, eyeForward);
}`;

const fragmentSource = `
precision highp float;
${DEPTH_GLSL}
${MATH_GLSL}
varying vec2 vUv;
varying vec3 vColor;
varying float vMetres;
varying float vView;
void main() {
  float across = max(1.0 - vUv.x * vUv.x, 0.0);
  float threads = 0.6 + 0.8 * noise2(vec2(vUv.x * 3.0 + 7.0, vMetres * 9.0));
  float seen = smoothstep(-1.0, 0.5, sceneDistance() - vView);
  gl_FragColor = vec4(vColor * across * across * threads * seen, 1.0);
}`;

/** Glowing bands left behind by engines, wing tips and missiles. */
export class Ribbons {
  readonly batch: ParticleBatch<'head' | 'tail' | 'headWay' | 'tailWay' | 'tint'>;

  constructor(frame: VfxFrame, capacity: number) {
    const material = frame.createMaterial('ribbons', {
      vertexSource,
      fragmentSource,
      attributes: ['position', 'head', 'tail', 'headWay', 'tailWay', 'tint'],
      alphaMode: Constants.ALPHA_ONEONE,
      isVeiled: true,
      usesDepth: true,
    });
    this.batch = new ParticleBatch(
      'ribbons',
      capacity,
      { head: 4, tail: 4, headWay: 4, tailWay: 4, tint: 4 },
      material,
      frame.scene,
    );
    this.batch.quads.mesh.renderingGroupId = EFFECT_GROUP;
    this.batch.quads.mesh.alphaIndex = EFFECT_ORDER.plumes;
  }

  /** One piece of a band. `growth` is how much wider it gets while it fades. */
  add(
    head: Vector3,
    headTime: number,
    headWay: Vector3,
    tail: Vector3,
    tailTime: number,
    tailWay: Vector3,
    width: number,
    growth: number,
    life: number,
    color: Color3,
    power: number,
  ): void {
    const { data } = this.batch.quads;
    const i = this.batch.allocate(headTime + life);
    data[i] = head.x;
    data[i + 1] = head.y;
    data[i + 2] = head.z;
    data[i + 3] = headTime;
    data[i + 4] = tail.x;
    data[i + 5] = tail.y;
    data[i + 6] = tail.z;
    data[i + 7] = tailTime;
    data[i + 8] = headWay.x;
    data[i + 9] = headWay.y;
    data[i + 10] = headWay.z;
    data[i + 11] = width;
    data[i + 12] = tailWay.x;
    data[i + 13] = tailWay.y;
    data[i + 14] = tailWay.z;
    data[i + 15] = life;
    data[i + 16] = color.r * power;
    data[i + 17] = color.g * power;
    data[i + 18] = color.b * power;
    data[i + 19] = growth;
  }
}

/** Seconds of flight per piece. Shorter pieces make smoother curves and more of them. */
const PIECE_SECONDS = 1 / 40;
/** Faster than anything flies: the source has jumped, through a portal for example. */
const MAX_SPEED = 1500;

/** Follows one moving point and lays a band behind it. */
export class RibbonWriter {
  private readonly last = new Vector3();
  private readonly lastWay = new Vector3();
  private lastTime = -1;

  constructor(private readonly ribbons: Ribbons) {}

  /** Call every frame. A `power` of 0 interrupts the band. */
  update(
    now: number,
    position: Vector3,
    width: number,
    growth: number,
    life: number,
    color: Color3,
    power: number,
  ): void {
    if (power <= 0.001) {
      this.lastTime = -1;
      return;
    }
    if (this.lastTime < 0 || now < this.lastTime) {
      this.last.copyFrom(position);
      this.lastTime = now;
      this.lastWay.setAll(0);
      return;
    }
    if (now - this.lastTime < PIECE_SECONDS) return;
    position.subtractToRef(this.last, way);
    const length = way.length();
    if (length > MAX_SPEED * (now - this.lastTime)) {
      this.last.copyFrom(position);
      this.lastTime = now;
      this.lastWay.setAll(0);
      return;
    }
    if (length < 0.05) {
      this.lastTime = now;
      return;
    }
    way.scaleInPlace(1 / length);
    if (this.lastWay.lengthSquared() < 0.5) this.lastWay.copyFrom(way);
    this.ribbons.add(
      position,
      now,
      way,
      this.last,
      this.lastTime,
      this.lastWay,
      width,
      growth,
      life,
      color,
      power,
    );
    this.last.copyFrom(position);
    this.lastWay.copyFrom(way);
    this.lastTime = now;
  }
}

const way = new Vector3();
