import { Constants } from '@babylonjs/core/Engines/constants';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Quaternion, Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';

import { rotateToRef } from '@/gameplay/mathUtils';
import { DEPTH_GLSL, FRAME_GLSL } from '@/vfx/glsl';
import type { QualityLevel } from '@/vfx/RenderPipeline';
import { EFFECT_GROUP, EFFECT_ORDER } from '@/vfx/VfxFrame';
import type { VfxFrame } from '@/vfx/VfxFrame';
import { VOLUME_NOISE_GLSL } from '@/vfx/VolumeNoise';

/** Where the fire is rooted: the groove in the rim of the disc, in the space of the ship. */
const RIM = { radius: 158, z: 70 } as const;
/** Front of the disc, over which light streams to the eye. */
const FACE_Z = 86;
const HEART = { z: -58, radius: 41 } as const;

/** One layer of fire: how far it leans to the stern, how long it gets, and how it differs. */
type Sheet = readonly [lean: number, length: number, seed: number, kind: number];
const FIRE = 0;
const INFLOW = 1;
/** Flame of an engine: `lean` is the place of the nozzle beside her axis. */
const PLUME = 2;
/** Ray of light: `lean` is the number of its slot in the state, `length` its share of the width. */
const RAY = 3;
/** Rays that may shine at once. */
export const RAY_COUNT = 8;
/** Seen from anywhere, some of the layers lie flat to the eye: together they look like a body. */
const SHEETS: readonly Sheet[] = [
  [0.06, 210, 0.13, FIRE],
  [0.5, 150, 0.71, FIRE],
  [-0.24, 120, 0.37, FIRE],
  [0.98, 105, 0.92, FIRE],
  [0.24, 175, 0.55, FIRE],
  [-0.55, 64, 0.28, FIRE],
  [0.35, 0, 0.44, INFLOW],
  [1, 0, 0.83, INFLOW],
  [0, 330, 0.21, PLUME],
  [74, 170, 0.62, PLUME],
  [-74, 170, 0.47, PLUME],
  ...Array.from({ length: RAY_COUNT }, (_, i): Sheet => [i, 1, (i * 0.37) % 1, RAY]),
  ...Array.from({ length: RAY_COUNT }, (_, i): Sheet => [i, 0.6, (i * 0.61) % 1, RAY]),
];
/** Layers and slices around the rim, by quality. The first layers matter most. */
const DETAIL: Readonly<Record<QualityLevel, { fire: number; around: number }>> = {
  low: { fire: 3, around: 96 },
  medium: { fire: 5, around: 144 },
  high: { fire: 6, around: 180 },
};
const STEPS = 9;

const PLACE_GLSL = `
uniform vec3 center;
uniform vec3 axisX;
uniform vec3 axisY;
uniform vec3 axisZ;
/** burn, drink, clock, inflow */
uniform vec4 fire;
/** angle where it was lit, how far the front has run, flare, heart */
uniform vec4 spark;
uniform float thrust;
/** foot of each ray, and its radius at the end; its way with its length, and its power */
uniform vec4 rayFrom[${String(RAY_COUNT)}];
uniform vec4 rayWay[${String(RAY_COUNT)}];
`;

const vertexSource = `
${FRAME_GLSL}
${PLACE_GLSL}
/** turn around the rim (0 to 1), way outwards (0 to 1) */
attribute vec3 position;
/** lean, length, seed, kind */
attribute vec4 sheet;
varying vec3 vPlace;
varying vec4 vFlow;
varying vec3 vLook;
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  float a = position.x * 6.2831853;
  float s = position.y;
  float t = fire.z;
  float seed = sheet.z;
  vPlace = vec3(0.0);
  vFlow = vec4(a, s, 1.0, seed);
  vLook = vec3(sheet.w, 0.0, 0.0);
  bool isFire = sheet.w < 0.5;
  bool isRay = sheet.w > 2.5;
  bool isPlume = !isRay && sheet.w > 1.5;
  if ((isFire ? fire.x : isRay ? 1.0 : isPlume ? thrust : fire.w) <= 0.002) return;
  vec3 p;
  float turn = a;
  if (isRay) {
    int slot = int(sheet.x + 0.5);
    vec4 foot = rayFrom[slot];
    vec4 ray = rayWay[slot];
    if (ray.w <= 0.002) return;
    vec3 along = normalize(ray.xyz);
    vec3 side = normalize(cross(along, abs(along.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0)));
    vec3 other = cross(along, side);
    float r = foot.w * mix(0.17, 1.0, s) * sheet.y;
    vec3 q = foot.xyz + ray.xyz * s + (side * cos(a) + other * sin(a)) * r;
    p = axisX * q.x + axisY * q.y + axisZ * q.z;
    vFlow.z = ray.w;
  } else if (isFire) {
    // Streamers: long in some places, short in others, and slowly never the same.
    float wave = 0.5 + 0.20 * sin(3.0 * a + seed * 31.0 + t * 0.11) + 0.17 * sin(5.0 * a - seed * 17.0 - t * 0.17)
      + 0.15 * sin(11.0 * a + seed * 53.0 + t * 0.29) + 0.10 * sin(23.0 * a - seed * 9.0 - t * 0.41);
    float reach = sheet.y * mix(0.22, 1.5, clamp(wave, 0.0, 1.0)) * (0.35 + 0.65 * fire.x) * (1.0 - 0.9 * fire.y)
      * (1.0 + 0.7 * spark.z);
    turn += s * s * (0.10 * sin(4.0 * a + seed * 11.0 + t * 0.21) + 0.055 * sin(9.0 * a - t * 0.35 + seed * 40.0));
    float lean = sheet.x + s * 0.22 * sin(2.0 * a + seed * 23.0 + t * 0.13);
    float r = ${RIM.radius.toFixed(1)} + reach * s * cos(lean);
    float z = ${RIM.z.toFixed(1)} - reach * s * sin(lean);
    p = axisX * sin(turn) * r + axisY * cos(turn) * r + axisZ * z;
    vFlow.z = reach;
  } else if (isPlume) {
    // A ring of flames that closes behind the cone in the nozzle.
    bool isMain = abs(sheet.x) < 1.0;
    float wide = isMain ? 28.0 : 10.0;
    float r = wide * (1.0 - s) * (1.0 - 0.45 * sin(3.14159 * min(s * 1.6, 1.0))) + wide * 0.10;
    float z = (isMain ? -449.0 : -416.0) - sheet.y * s;
    p = axisX * (sheet.x + sin(a) * r) + axisY * cos(a) * r + axisZ * z;
    vFlow.z = sheet.y;
  } else {
    // Over the edge, low across the black face, and down into the eye.
    turn += 1.25 * s * s * (0.6 + 0.4 * sheet.x);
    float r = mix(${(RIM.radius + 1).toFixed(1)}, 15.0, s);
    float z = ${FACE_Z.toFixed(1)} + (3.0 + 30.0 * sheet.x) * sin(3.14159 * pow(s, 0.7)) + 6.0 * s
      + 2.5 * sin(6.0 * a + t * 1.7 + seed * 9.0) * s;
    p = axisX * sin(turn) * r + axisY * cos(turn) * r + axisZ * z;
    vFlow.z = 150.0;
  }
  p += center;
  vPlace = p;
  // Flying through it must not fill the screen with light.
  vLook.y = smoothstep(12.0, 130.0, distance(p, eye));
  vLook.z = dot(p - eye, eyeForward);
  gl_Position = viewProjection * vec4(p, 1.0);
}`;

const fragmentSource = `
precision highp float;
uniform vec3 eye;
${PLACE_GLSL}
${DEPTH_GLSL}
${VOLUME_NOISE_GLSL}
varying vec3 vPlace;
varying vec4 vFlow;
varying vec3 vLook;
void main() {
  float a = vFlow.x;
  float s = vFlow.y;
  float seed = vFlow.w;
  float t = fire.z;
  vec2 around = vec2(cos(a), sin(a));
  vec3 toEye = eye - vPlace;
  float far = length(toEye);
  vec3 normal = normalize(cross(dFdx(vPlace), dFdy(vPlace)));
  // A layer seen edge on would be a hard line.
  float facing = smoothstep(0.015, 0.30, abs(dot(normal, toEye / far)));
  float lod = clamp(log2(far / 900.0), 0.0, 3.0);
  float metres = s * vFlow.z;
  if (vLook.x > 2.5) {
    // A cone that shines where it faces the eye and fades towards its outline looks like a body of
    // light, and costs nothing compared to one that is marched through.
    float body = dot(normal, toEye / far);
    body *= body;
    // It melts into whatever stands in it instead of being cut off.
    float soft = smoothstep(0.0, 45.0, sceneDistance() - vLook.z);
    vec4 dust = textureLod(volumeNoise, vec3(around * 0.22, s * 0.7 - t * 0.03) + seed, 0.0);
    float light = soft * body * body * exp(-s * 2.3) * smoothstep(1.0, 0.5, s) * smoothstep(0.0, 0.03, s);
    gl_FragColor = vec4(vec3(1.0, 0.80, 0.52) * light * (0.45 + 0.9 * dust.r) * vFlow.z * vLook.y, 1.0);
    return;
  }
  if (vLook.x > 1.5) {
    vec4 flow = textureLod(volumeNoise, vec3(around * 0.9, metres / 210.0 - t * 1.1 + seed), lod);
    float light = exp(-s * 3.6) * (0.35 + 0.95 * flow.a * flow.a) * smoothstep(1.0, 0.55, s);
    vec3 hue = mix(vec3(1.0, 0.50, 0.15), vec3(1.0, 0.88, 0.66), clamp(1.1 - s * 2.4, 0.0, 1.0));
    gl_FragColor = vec4(hue * light * (0.35 + 0.65 * facing) * vLook.y * 1.5 * thrust, 1.0);
    return;
  }
  if (vLook.x > 0.5) {
    vec4 broad = textureLod(volumeNoise, vec3(around * 1.7, s * 0.55 - t * 0.9 + seed), lod);
    vec4 fine = textureLod(volumeNoise, vec3(around * 4.7, s * 0.8 - t * 1.4 + seed * 3.0), lod);
    float strand = smoothstep(0.52, 0.98, broad.a * 0.55 + fine.a * 0.45);
    float head = smoothstep(0.0, 0.25, fire.w * 1.35 - s);
    float light = strand * strand * (0.35 + 2.6 * s * s) * smoothstep(0.0, 0.06, s) * head * fire.w;
    vec3 hue = mix(vec3(1.0, 0.60, 0.22), vec3(1.0, 0.90, 0.70), clamp(s * 0.8 + strand * 0.35, 0.0, 1.0));
    gl_FragColor = vec4(hue * light * facing * vLook.y * 1.5, 1.0);
    return;
  }
  float push = t * 0.34;
  vec4 broad = textureLod(volumeNoise, vec3(around * 0.62, metres / 900.0 - push * 0.4 + seed), lod * 0.5);
  vec4 strands = textureLod(volumeNoise, vec3(around * 2.1, metres / 640.0 - push + seed * 2.0), lod);
  vec4 hair = textureLod(volumeNoise, vec3(around * 6.3, metres / 330.0 - push * 1.7 + seed * 5.0), lod);
  // The rays fan out: what is thin at the rim gets broad and soft at the end.
  float thread = smoothstep(0.38, 0.98, mix(strands.a * 0.55 + hair.a * 0.45, strands.a, s));
  float tip = 1.0 - smoothstep(0.30, 1.0, s + (0.62 - broad.r) * 1.1);
  // Petals: whole parts of the rim burn high, others hardly at all.
  float petal = mix(0.22, 1.5, smoothstep(0.40, 0.78, broad.r));
  float body = exp(-s * 2.9) * (0.07 + 0.95 * thread * thread) * tip * petal;
  float root = exp(-metres / 4.0) * 0.9 + exp(-metres / 13.0) * 0.26 * (0.4 + strands.b);
  float light = (body + root) * fire.x;
  // Lit again it catches at one point, and two fronts run around the rim until they meet.
  float away = abs(mod(a - spark.x + 3.14159, 6.2831853) - 3.14159) / 3.14159;
  float front = spark.y * 1.3;
  light *= smoothstep(front, front - 0.22, away);
  float leap = (1.0 - s) * (1.0 - s) * (0.35 + 1.1 * thread) * exp(-metres / 34.0);
  light += exp(-pow((away - front) / 0.045, 2.0)) * leap * 1.9 * (1.0 - smoothstep(0.8, 1.05, spark.y)) * step(0.001, spark.y);
  light *= 1.0 + 1.3 * spark.z;
  // Pearl at the rim, gold on the way out, embers at the end. While she drinks it turns to embers.
  float heat = clamp(1.05 - s * 1.25 + 0.35 * thread * (1.0 - s) + exp(-metres / 20.0) * 0.5 - fire.y * 0.7, 0.0, 1.0);
  vec3 hue = mix(vec3(0.95, 0.38, 0.09), vec3(1.0, 0.62, 0.23), smoothstep(0.0, 0.5, heat));
  hue = mix(hue, vec3(1.0, 0.93, 0.80), smoothstep(0.55, 1.0, heat));
  gl_FragColor = vec4(hue * light * facing * vLook.y * 0.92, 1.0);
}`;

const heartVertex = `
${FRAME_GLSL}
${PLACE_GLSL}
attribute vec3 position;
varying vec3 vPlace;
varying vec3 vMiddle;
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  vMiddle = center + axisZ * ${HEART.z.toFixed(1)};
  vPlace = vMiddle;
  vec3 toEye = eye - vMiddle;
  float far = length(toEye);
  if (spark.w <= 0.002 || far < ${(HEART.radius + 4).toFixed(1)}) return;
  vec3 forward = toEye / far;
  vec3 side = normalize(cross(eyeUp, forward));
  vec3 up = cross(forward, side);
  // Right in front of the ball, so that ribs before it hide it and those behind it do not.
  float ahead = ${(HEART.radius + 1.5).toFixed(1)};
  float size = ${(HEART.radius * 2.1).toFixed(1)} * (far - ahead) / far;
  vPlace = vMiddle + forward * ahead + (side * position.x + up * position.y) * size;
  gl_Position = viewProjection * vec4(vPlace, 1.0);
}`;

const heartFragment = `
precision highp float;
uniform vec3 eye;
${PLACE_GLSL}
${VOLUME_NOISE_GLSL}
varying vec3 vPlace;
varying vec3 vMiddle;
void main() {
  const float R = ${HEART.radius.toFixed(1)};
  float t = fire.z;
  vec3 way = normalize(vPlace - eye);
  vec3 from = eye - vMiddle;
  float b = dot(from, way);
  float miss = sqrt(max(dot(from, from) - b * b, 0.0)) / R;
  float light = 0.0;
  vec3 color = vec3(0.0);
  vec3 hit = from + way * (miss < 1.0 ? -b - R * sqrt(1.0 - miss * miss) : -b);
  vec3 n = normalize(hit);
  vec3 q = vec3(dot(n, axisX), dot(n, axisY), dot(n, axisZ));
  vec4 slow = textureLod(volumeNoise, q * 0.42 + vec3(0.0, t * 0.008, t * 0.013), 0.0);
  // From far away the finest grains would only flicker.
  float lod = clamp(log2(length(from) / 230.0), 0.0, 4.0);
  if (miss < 1.0) {
    float mu = sqrt(1.0 - miss * miss);
    vec4 grain = textureLod(volumeNoise, q * 0.95 + (slow.b - 0.5) * 0.4 + t * 0.011, lod);
    vec4 fine = textureLod(volumeNoise, q * 2.3 - (slow.b - 0.5) * 0.3 - t * 0.017, lod + 0.5);
    // Bright cells with darker lanes between them, and storms where threads of plasma cross.
    float cells = smoothstep(0.30, 0.80, grain.g * 0.65 + fine.g * 0.35);
    float storm = smoothstep(0.74, 1.0, slow.a);
    float heat = clamp(0.25 + 0.75 * cells + 0.8 * storm - 0.55 * (1.0 - mu), 0.0, 1.3);
    light = (0.30 + 0.75 * pow(mu, 0.5)) * (0.45 + 1.15 * heat);
    color = mix(vec3(1.0, 0.50, 0.15), vec3(1.0, 0.92, 0.80), smoothstep(0.1, 0.95, heat)) * light * 1.7;
  }
  // The air around it burns, uneven like the corona she shows the world.
  float gap = max(miss - 0.97, 0.0);
  float tongues = 0.35 + 1.3 * slow.r * slow.r;
  color += vec3(1.0, 0.74, 0.38) * exp(-gap * 5.5) * tongues * 0.55 * smoothstep(2.05, 1.3, miss);
  float near = smoothstep(${(HEART.radius + 5).toFixed(1)}, ${(HEART.radius + 60).toFixed(1)}, length(from));
  gl_FragColor = vec4(color * spark.w * mix(0.4, 1.0, near), 1.0);
}`;

/** What the fire around the disc and the heart behind it look like in this frame. */
export class CoronaState {
  readonly center = new Vector3();
  readonly turn = new Quaternion();
  /** 0 out, 1 burning. */
  burn = 0;
  /** 0 as usual, 1 sucked back to the rim. */
  drink = 0;
  /** Its own clock: runs backwards while she drinks. */
  clock = 0;
  /** Light that streams across the black face into the eye, 0 to 1. */
  inflow = 0;
  /** Where on the rim it was lit, radians from above, and how far the fire has run, 0 to 1. */
  litAt = 0;
  lit = 1;
  /** Outburst, 0 to 1 and more. */
  flare = 0;
  /** Light of the heart, 1 at rest. */
  heart = 1;
  /** Whether her engines burn, 0 or 1. */
  thrust = 1;
  /** Rays of light, four numbers each, as the shader reads them. Written anew every frame. */
  readonly rayFrom = new Array<number>(RAY_COUNT * 4).fill(0);
  readonly rayWay = new Array<number>(RAY_COUNT * 4).fill(0);
  private rays = 0;

  /** Call before the rays of a frame. */
  clearRays(): void {
    this.rays = 0;
    this.rayWay.fill(0);
  }

  get hasRays(): boolean {
    return this.rays > 0;
  }

  /** `foot` and the unit vector `way` are in the space of the ship, `width` is the radius at the end. */
  addRay(foot: Vector3, way: Vector3, length: number, width: number, power: number): void {
    if (this.rays >= RAY_COUNT || power <= 0.002) return;
    const i = this.rays++ * 4;
    foot.toArray(this.rayFrom, i);
    this.rayFrom[i + 3] = width;
    this.rayWay[i] = way.x * length;
    this.rayWay[i + 1] = way.y * length;
    this.rayWay[i + 2] = way.z * length;
    this.rayWay[i + 3] = power;
  }
}

/**
 * The sun that Eclipse pretends to be: streamers of plasma around the black disc, which look like
 * a body from every side because they burn in several layers, and the heart that feeds them.
 */
export class Corona {
  readonly state = new CoronaState();
  private readonly fire: ShaderMaterial;
  private readonly heart: ShaderMaterial;
  private readonly sheets: Mesh;
  private readonly ball: Mesh;

  constructor(frame: VfxFrame, noise: BaseTexture, quality: QualityLevel) {
    const uniforms = [
      'center',
      'axisX',
      'axisY',
      'axisZ',
      'fire',
      'spark',
      'thrust',
      'rayFrom',
      'rayWay',
    ];
    this.fire = frame.createMaterial('corona', {
      vertexSource,
      fragmentSource,
      attributes: ['position', 'sheet'],
      uniforms,
      samplers: ['volumeNoise'],
      alphaMode: Constants.ALPHA_ONEONE,
      usesDepth: true,
    });
    this.heart = frame.createMaterial('coronaHeart', {
      vertexSource: heartVertex,
      fragmentSource: heartFragment,
      attributes: ['position'],
      uniforms,
      samplers: ['volumeNoise'],
      alphaMode: Constants.ALPHA_ONEONE,
    });
    const { data, looks } = createSheets(quality);
    this.sheets = createMesh('corona', data, this.fire, frame);
    this.sheets.setVerticesData('sheet', looks, false, 4);
    this.ball = createMesh('coronaHeart', createQuad(), this.heart, frame);
    for (const material of [this.fire, this.heart]) material.setTexture('volumeNoise', noise);
  }

  /** Draws `state`. Does nothing while neither the fire nor the heart shows. */
  update(): void {
    const { state } = this;
    const isBurning =
      state.burn > 0.002 || state.inflow > 0.002 || state.thrust > 0.002 || state.hasRays;
    this.sheets.setEnabled(isBurning);
    this.ball.setEnabled(state.heart > 0.002);
    if (!isBurning && state.heart <= 0.002) return;
    rotateToRef(Vector3.RightReadOnly, state.turn, axisX);
    rotateToRef(Vector3.UpReadOnly, state.turn, axisY);
    rotateToRef(Vector3.LeftHandedForwardReadOnly, state.turn, axisZ);
    fire.set(state.burn, state.drink, state.clock, state.inflow);
    spark.set(state.litAt, state.lit, state.flare, state.heart);
    for (const material of [this.fire, this.heart]) {
      material.setVector3('center', state.center);
      material.setVector3('axisX', axisX);
      material.setVector3('axisY', axisY);
      material.setVector3('axisZ', axisZ);
      material.setVector4('fire', fire);
      material.setVector4('spark', spark);
      material.setFloat('thrust', state.thrust);
      material.setArray4('rayFrom', state.rayFrom);
      material.setArray4('rayWay', state.rayWay);
    }
  }

  hide(): void {
    this.sheets.setEnabled(false);
    this.ball.setEnabled(false);
  }

  /** Draws both once without a trace, so that the shaders compile while loading. */
  warmUp(): void {
    for (const material of [this.fire, this.heart]) {
      material.setVector3('center', Vector3.ZeroReadOnly);
      material.setVector3('axisX', Vector3.ZeroReadOnly);
      material.setVector3('axisY', Vector3.ZeroReadOnly);
      material.setVector3('axisZ', Vector3.ZeroReadOnly);
      material.setVector4('fire', Vector4.Zero());
      material.setVector4('spark', Vector4.Zero());
      material.setFloat('thrust', 0);
      material.setArray4('rayFrom', this.state.rayFrom);
      material.setArray4('rayWay', this.state.rayWay);
    }
    this.sheets.setEnabled(true);
    this.ball.setEnabled(true);
  }

  /** The materials belong to the frame, which disposes them. */
  dispose(): void {
    this.sheets.dispose();
    this.ball.dispose();
  }
}

function createMesh(
  name: string,
  data: VertexData,
  material: ShaderMaterial,
  { scene }: VfxFrame,
): Mesh {
  const mesh = new Mesh(name, scene);
  data.applyToMesh(mesh);
  mesh.material = material;
  mesh.renderingGroupId = EFFECT_GROUP;
  mesh.alphaIndex = EFFECT_ORDER.plumes;
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.doNotSyncBoundingInfo = true;
  mesh.isPickable = false;
  mesh.setEnabled(false);
  return mesh;
}

function createSheets(quality: QualityLevel): { data: VertexData; looks: number[] } {
  const { fire: count, around } = DETAIL[quality];
  const layers = SHEETS.filter(([, , , kind], i) => kind !== FIRE || i < count);
  const positions: number[] = [];
  const looks: number[] = [];
  const indices: number[] = [];
  for (const sheet of layers) {
    const first = positions.length / 3;
    for (let i = 0; i <= around; i++) {
      for (let j = 0; j <= STEPS; j++) {
        // Closer steps at the rim, where the light is.
        positions.push(i / around, sheet[3] === FIRE ? (j / STEPS) ** 1.6 : j / STEPS, 0);
        looks.push(...sheet);
        if (i === around || j === STEPS) continue;
        const k = first + i * (STEPS + 1) + j;
        indices.push(k, k + 1, k + STEPS + 2, k, k + STEPS + 2, k + STEPS + 1);
      }
    }
  }
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  return { data, looks };
}

function createQuad(): VertexData {
  const quad = new VertexData();
  quad.positions = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
  quad.indices = [0, 1, 2, 0, 2, 3];
  return quad;
}

const axisX = new Vector3();
const axisY = new Vector3();
const axisZ = new Vector3();
const fire = new Vector4();
const spark = new Vector4();
