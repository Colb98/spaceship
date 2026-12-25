import type { Camera } from '@babylonjs/core/Cameras/camera';
import { Constants } from '@babylonjs/core/Engines/constants';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector2, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { FIRE_GLSL, MATH_GLSL } from './glsl';
import { InstancedQuads } from './InstancedQuads';
import { EFFECT_GROUP, EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';
import { VolumeBoxes, VOLUME_GLSL } from './VolumeBoxes';
import { VOLUME_NOISE_GLSL } from './VolumeNoise';

/** Balls of fire on screen at the same time. Later ones have to make do with sprites. */
const CAPACITY = 6;
const LOBES = 8;
/** Half width of the box around a ball, in units of its reach. */
const MARGIN = 1.32;
/** Smoke is soft: it is worked out at this share of the resolution of the picture. */
const RESOLUTION = 0.65;

const fragmentSource = `
${VOLUME_GLSL}
${VOLUME_NOISE_GLSL}
${MATH_GLSL}
${FIRE_GLSL}
uniform vec3 sunDirection;
uniform vec3 sunColor;
uniform vec3 ambientColor;

/** Balls of gas that were thrown out of the middle: place and radius, in units of the reach. */
vec4 lobes[${String(LOBES)}];

void placeLobes(float seed, float grown) {
  for (int i = 0; i < ${String(LOBES)}; i++) {
    vec3 a = hash3(seed * 91.7 + float(i) * 7.31);
    vec3 b = hash3(seed * 53.1 + float(i) * 3.17 + 40.0);
    float high = 1.0 - 2.0 * (float(i) + 0.5) / ${LOBES.toFixed(1)} + (a.x - 0.5) * 0.35;
    float turn = float(i) * 2.39996 + (a.y - 0.5) * 1.3 + seed * 20.0;
    float flat2 = sqrt(max(1.0 - high * high, 0.0));
    vec3 way = vec3(flat2 * cos(turn), high, flat2 * sin(turn));
    // A few jets reach far, most of the gas stays behind.
    float far = b.x * b.x;
    float reach = mix(0.3, 0.72, far) * mix(0.5, 1.0, grown);
    lobes[i] = vec4(way * reach, mix(0.17, 0.36, a.z) * mix(1.1, 0.75, far));
  }
}
/**
 * Depth below the skin of all lobes together, without the billows; negative outside. xyz is the
 * direction in which it grows.
 */
vec4 body(vec3 u) {
  float far = length(u);
  float w = exp((0.33 - far) * 14.0);
  float sum = w;
  vec3 slope = u * (w / max(far, 1e-3));
  for (int i = 0; i < ${String(LOBES)}; i++) {
    vec3 d = u - lobes[i].xyz;
    far = length(d);
    w = exp((lobes[i].w - far) * 14.0);
    sum += w;
    slope += d * (w / max(far, 1e-3));
  }
  return vec4(-slope / sum, log(sum) / 14.0);
}
void main() {
  Ray ray = volumeRay();
  float reach = vTint.w;
  float x = vState.x;
  float seed = vState.y;
  float opacity = vState.z;
  float b = dot(ray.from, ray.way);
  float limit = reach * ${MARGIN.toFixed(2)};
  float h = b * b - dot(ray.from, ray.from) + limit * limit;
  if (h <= 0.0) discard;
  h = sqrt(h);
  float t0 = max(-b - h, 0.5);
  float t1 = min(-b + h, ray.end);
  if (t1 <= t0) discard;

  placeLobes(seed, smoothstep(0.0, 0.3, x));
  vec3 from = ray.from / reach;
  vec3 sun = vec3(dot(sunDirection, vSide), dot(sunDirection, vUp), dot(sunDirection, vAxis));
  // The billows roll outwards through the gas, slower and slower.
  float rolled = 0.42 * (1.0 - exp(-x * 3.2)) + 0.05 * x;
  vec3 place = vec3(seed * 5.3, seed * 9.1, seed * 2.7);
  // Large fires have more billows, not larger ones: that is what shows their size.
  float scale = 0.78 * vExtent.w;
  float height = pow(vExtent.w, -0.75);
  // Fire has a crisp skin. Smoke loses it, and is eaten away from its thin places.
  float old = smoothstep(0.22, 1.0, x);
  float skin = mix(0.035, 0.3, old);
  float eaten = 0.62 * pow(smoothstep(0.24, 0.94, x), 1.4);
  // Heat of the gas at the skin, and how much hotter it is further in.
  float cooling = (0.16 + 1.08 * exp(-x * 6.0)) * smoothstep(1.0, 0.45, x);

  ivec2 cell = ivec2(gl_FragCoord.xy) & 1;
  float jitter = (float(cell.x) * 2.0 + float(cell.y) + hash2d(vec2(ivec2(gl_FragCoord.xy) >> 1))) * 0.25;
  float t = t0 / reach;
  float end = t1 / reach;
  float through = 1.0;
  vec3 light = vec3(0.0);
  float shortest = mix(0.024, 0.05, old);
  float before = 1.0;
  bool isFound = false;
  float stride = shortest;
  t += jitter * shortest;
  for (int i = 0; i < 44; i++) {
    if (t >= end || through < 0.05) break;
    vec3 u = from + ray.way * t;
    vec4 shape = body(u);
    float deep = shape.w;
    float depth = deep;
    vec4 wide = vec4(0.5);
    vec4 fine = vec4(0.5);
    float bump = 0.0;
    if (deep > -0.3) {
      vec3 q = u * (1.0 - rolled * 0.55) * scale + place;
      wide = textureLod(volumeNoise, q - vec3(0.0, x * 0.05, 0.0), 0.0);
      fine = textureLod(volumeNoise, q * 3.3 + (wide.bra - 0.5) * 0.16 + x * 0.12, 0.0);
      bump = ((wide.r - 0.52) * 0.62 + (fine.r - 0.5) * 0.2) * height;
      if (vExtent.w > 1.25) {
        // The outline of a large fire is as wild as that of a small one, only its billows are finer.
        float swell = textureLod(volumeNoise, u * 0.55 + place.yzx, 0.0).r - 0.52;
        bump += swell * 0.5;
        wide.b -= swell * 0.9;
      }
      // Close to the eye the skin breaks up further.
      float close = smoothstep(46.0, 14.0, t * reach);
      if (close > 0.0 && deep + bump > -0.12) {
        vec4 grain = textureLod(volumeNoise, q * 10.7 + (fine.bra - 0.5) * 0.22 + x * 0.2, 0.0);
        bump += (grain.r - 0.5) * 0.085 * close;
        fine.b += (grain.b - 0.5) * 0.5 * close;
      }
      depth = deep + bump - eaten * (0.55 + 0.8 * (1.0 - wide.r) + 0.5 * (1.0 - fine.g)) * (0.4 + 0.6 * old);
    }
    if (depth <= 0.0) {
      stride = max(-depth * 0.8, shortest * 1.6);
      before = depth;
      isFound = isFound && depth > -0.06;
      t += stride;
      continue;
    }
    if (before < 0.0 && !isFound) {
      isFound = true;
      // Back to the skin itself: steps that end at any depth below it would draw contour lines.
      t += stride * (before / (depth - before) + min(jitter * shortest / stride, 1.0));
      before = 1.0;
      continue;
    }
    float dt = shortest * (1.0 + 2.6 * (1.0 - through));
    float dense = smoothstep(0.0, skin, depth) * mix(34.0, 8.0, old);
    // Next to the eye the cloud must stay clear enough to fly by.
    dense *= smoothstep(1.0, 8.0, t * reach);
    float hidden = 1.0 - exp(-dense * dt);
    // What sticks out has cooled and carries soot; the folds show the fire inside.
    float fold = clamp(0.46 - ((wide.r - 0.52) * 1.8 + (fine.r - 0.5) * 0.6), 0.0, 1.5)
      * (0.55 + 0.9 * wide.b);
    float inner = smoothstep(0.0, 0.26, deep);
    float hot = cooling * (0.2 + 0.68 * fold + 0.46 * inner + 0.7 * (fine.b - 0.5));
    hot = min(hot - 0.05, 1.05);
    vec3 fire = heatLight(hot) * 8.5;
    // The slope towards the sun, from one more look at the shape.
    float ahead = deep + dot(shape.xyz, sun) * 0.13;
    vec3 q2 = (u + sun * 0.06) * (1.0 - rolled * 0.55) * scale + place;
    float rise = (textureLod(volumeNoise, q2, 0.0).r - wide.r) * 0.5 * height;
    float lit = clamp(0.5 - (ahead - deep) * 3.4 - rise * 4.5, 0.0, 1.0);
    lit *= exp(-max(ahead + rise, 0.0) * 5.0);
    float open = clamp(1.05 - fold * 0.75, 0.12, 1.0) * exp(-max(depth, 0.0) * 5.0);
    vec3 glow = heatLight(cooling) * (0.1 + fold) * 1.4;
    vec3 smoke = vTint.rgb * (sunColor * lit * 1.5 + ambientColor * open + glow);
    light += through * hidden * (smoke + fire);
    through *= 1.0 - hidden;
    t += dt;
  }
  float alpha = clamp(1.0 - through, 0.0, 1.0) * opacity;
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(light * opacity * vClear, alpha * vClear);
}`;

const pictureVertex = `
precision highp float;
attribute vec3 position;
attribute vec4 on;
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = on.x > 0.0 ? vec4(position.xy, 0.0, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
}`;

const pictureFragment = `
precision highp float;
uniform sampler2D picture;
varying vec2 vUv;
void main() {
  // Neighbours looked at the smoke in different depths: together they have four times the steps.
  vec2 d = 0.55 / vec2(textureSize(picture, 0));
  gl_FragColor = 0.25 * (texture2D(picture, vUv + d) + texture2D(picture, vUv - d)
    + texture2D(picture, vUv + vec2(d.x, -d.y)) + texture2D(picture, vUv + vec2(-d.x, d.y)));
  if (gl_FragColor.a < 0.002) discard;
}`;

interface Fireball {
  birth: number;
  life: number;
  readonly position: Vector3;
  readonly velocity: Vector3;
  readonly axis: Vector3;
  size: number;
  seed: number;
}

/**
 * Fire and smoke as real volumes, for the few explosions close to the camera: they have a shape
 * from every side, stay sharp at any distance and can be flown through.
 */
export class Fireballs {
  private readonly boxes: VolumeBoxes;
  private readonly balls: Fireball[] = [];
  private readonly texture: RenderTargetTexture;
  /** Puts the texture into the picture, between the other effects. */
  private readonly picture: InstancedQuads<'on'>;
  private readonly size = new Vector2(1, 1);
  private isAttached = false;
  private isBroken = false;

  constructor(
    private readonly frame: VfxFrame,
    private readonly camera: Camera,
    noise: BaseTexture,
  ) {
    const { scene } = frame;
    this.boxes = new VolumeBoxes(
      frame,
      'fireballs',
      CAPACITY,
      fragmentSource,
      // The texture needs a true opacity: the usual mode would add up that of several balls.
      Constants.ALPHA_PREMULTIPLIED_PORTERDUFF,
      EFFECT_ORDER.fireballs,
      { samplers: ['volumeNoise'] },
    );
    const { material: volume } = this.boxes;
    volume.setTexture('volumeNoise', noise);
    // Some old driver may refuse a shader of this size. Then every fire stays a sprite.
    volume.onError = () => {
      this.isBroken = true;
    };
    this.texture = new RenderTargetTexture('fireballs', { ratio: RESOLUTION }, scene, {
      generateMipMaps: false,
      generateDepthBuffer: false,
      type: Constants.TEXTURETYPE_HALF_FLOAT,
      samplingMode: Constants.TEXTURE_BILINEAR_SAMPLINGMODE,
    });
    this.texture.clearColor = new Color4(0, 0, 0, 0);
    this.texture.activeCamera = camera;
    this.texture.ignoreCameraViewport = true;
    this.boxes.drawInto(this.texture);

    const material = frame.createMaterial('fireballPicture', {
      vertexSource: pictureVertex,
      fragmentSource: pictureFragment,
      attributes: ['position', 'on'],
      samplers: ['picture'],
      alphaMode: Constants.ALPHA_PREMULTIPLIED,
    });
    material.setTexture('picture', this.texture);
    material.depthFunction = Constants.ALWAYS;
    this.picture = new InstancedQuads('fireballPicture', 1, { on: 4 }, material, scene);
    this.picture.mesh.renderingGroupId = EFFECT_GROUP;
    this.picture.mesh.alphaIndex = EFFECT_ORDER.fireballs;
  }

  /** False while all places are taken, and for good where the shader does not compile. */
  get hasRoom(): boolean {
    return !this.isBroken && this.balls.length < CAPACITY;
  }

  /** `size` is the radius of what explodes; the cloud grows to about 3 times of it. */
  add(
    birth: number,
    life: number,
    position: Vector3,
    velocity: Vector3,
    axis: Vector3,
    size: number,
    seed: number,
  ): void {
    if (!this.hasRoom) return;
    this.balls.push({
      birth,
      life,
      position: position.clone(),
      velocity: velocity.clone(),
      axis: axis.clone(),
      size,
      seed,
    });
  }

  /** Writes the balls of this frame, the far ones first. */
  flush(): void {
    const { balls, boxes, frame } = this;
    const { now, eye } = frame;
    for (let i = balls.length - 1; i >= 0; i--) {
      const ball = balls[i];
      if (ball && now >= ball.birth + ball.life) balls.splice(i, 1);
    }
    if (balls.length > 1) {
      balls.sort(
        (a, b) =>
          Vector3.DistanceSquared(b.position, eye) - Vector3.DistanceSquared(a.position, eye),
      );
    }
    boxes.begin();
    for (const { birth, life, position, velocity, axis, size, seed } of balls) {
      const age = now - birth;
      if (age < 0) continue;
      const x = age / life;
      // Thrown out within a blink, then slowed down by nothing but its own weight.
      const isLarge = size > 20;
      const reach =
        size * (0.75 + (isLarge ? 1.2 : 2.1) * (1 - Math.exp(-x * 9)) + (isLarge ? 0.4 : 0.75) * x);
      const billows = Math.min(2.3, Math.max(0.9, (size / 6) ** 0.3));
      velocity.scaleToRef(age, place).addInPlace(position);
      const far = Vector3.Distance(place, eye) / reach;
      const near = Math.min(1, Math.max(0, (far - 0.35) / 1.1));
      const opacity = 0.1 + 0.9 * near * near * (3 - 2 * near);
      const half = reach * MARGIN;
      boxes.add(place, axis, seed, half, -half, half, billows, SOOT, reach, x, seed, opacity, 0);
    }
    boxes.end();
    this.attach(balls.length > 0);
    if (balls.length === 0) return;
    const { width, height } = this.texture.getSize();
    boxes.material.setVector2('screenSize', this.size.set(width, height));
  }

  /** Draws one invisible ball, so that the shaders compile while loading. */
  warmUp(): void {
    if (this.balls.length > 0) return;
    this.boxes.warmUp();
    this.attach(true);
  }

  coolDown(): void {
    if (this.balls.length === 0) this.clear();
  }

  clear(): void {
    this.balls.length = 0;
    this.boxes.begin();
    this.boxes.end();
    this.attach(false);
  }

  dispose(): void {
    this.attach(false);
    this.boxes.dispose();
    this.picture.dispose();
    this.texture.dispose();
  }

  /** The texture is only drawn while there is something in it. */
  private attach(isNeeded: boolean): void {
    if (isNeeded === this.isAttached) return;
    this.isAttached = isNeeded;
    this.picture.data[0] = isNeeded ? 1 : 0;
    this.picture.upload(isNeeded ? 1 : 0);
    const targets = this.camera.customRenderTargets;
    if (isNeeded) targets.push(this.texture);
    else targets.splice(targets.indexOf(this.texture), 1);
  }
}

const SOOT = { r: 0.05, g: 0.045, b: 0.043 };
const place = new Vector3();
