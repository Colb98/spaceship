import { Constants } from '@babylonjs/core/Engines/constants';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';

import { Rng } from '@/core/Rng';
import { InstancedQuads } from '@/vfx/InstancedQuads';
import { discFlowToRef } from '@/world/gen/places/accretionStorm';
import type { AccretionDisc } from '@/world/gen/places/accretionStorm';

import { createQuad } from '../quad';
import { ViewState } from '../ViewState';
import { blockerGlsl, NearBlockers } from './NearBlockers';
import { createNoiseVolume } from './noiseVolume';
import type { PlaceView, Shelter } from './PlaceView';

const STREAKS = 3200;
/** Side of the cube of streaks that travels with the camera, in metres. */
const CUBE = 1100;
const BLOCKERS = 10;
/** The noise of the streams repeats after this many metres along the flow. */
const REPEAT = 23_040;

const dustVertex = `
precision highp float;
attribute vec3 position;
uniform vec3 rayRight;
uniform vec3 rayUp;
uniform vec3 forward;
varying vec3 vRay;
void main() {
  vRay = forward + rayRight * position.x + rayUp * position.y;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const dustFragment = `
precision highp float;
precision highp int;
precision highp sampler3D;
uniform vec3 eye;
uniform mat4 viewProjection;
uniform sampler3D volume;
/** Along the stream, across it in the disc, and out of the disc. */
uniform vec3 flow;
uniform vec3 radial;
uniform vec3 normal;
/** Place of the camera in the noise, and in w its distance from the black hole. */
uniform vec4 place;
/** density, height of the camera above the plane, thickness of the disc, strength of the light */
uniform vec4 state;
uniform vec3 hot;
uniform vec3 cool;
uniform vec3 toHole;
varying vec3 vRay;
${blockerGlsl(BLOCKERS)}
float random(vec2 p) {
  // Spread more evenly than chance: neighbouring blocks never look at the same depth.
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

void main() {
  vec3 ray = normalize(vRay);
  vec2 rock = hideBehind(eye, ray);
  const int STEPS = 20;
  const float REACH = 3200.0;
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  vec2 cell = vec2(pixel & 1);
  float jitter = (cell.x * 2.0 + cell.y + random(vec2(pixel >> 1))) * 0.25;
  vec3 local = vec3(dot(ray, flow), dot(ray, radial), dot(ray, normal));
  float ahead = max(dot(ray, toHole), 0.0);
  vec3 light = vec3(0.0);
  float through = 1.0;
  float before = 0.0;
  for (int i = 0; i < STEPS; i++) {
    float x = (float(i) + jitter) / float(STEPS);
    float t = REACH * x * (0.12 + 0.88 * x);
    float dt = t - before;
    before = t;
    vec3 p = local * t;
    // The streams bend around the black hole.
    p.y += p.x * p.x / (2.0 * place.w);
    float height = (state.y + p.z) / state.z;
    float layer = exp(-height * height * 5.0);
    if (layer < 0.01) continue;
    vec3 q = vec3(place.x + p.x, place.y + p.y, place.z + p.z);
    // Stretched along the flow: broad lanes, then threads inside them.
    vec4 lane = textureLod(volume, q * vec3(1.0 / 11520.0, 1.0 / 1500.0, 1.0 / 900.0), 0.0);
    vec4 thread = textureLod(volume, q * vec3(1.0 / 3840.0, 1.0 / 330.0, 1.0 / 240.0) + vec3(0.0, lane.rg * 0.3), 1.0 + 2.0 * smoothstep(200.0, 1800.0, t));
    float lanes = smoothstep(0.47, 0.76, lane.r * 0.72 + thread.r * 0.34);
    float threads = smoothstep(0.28, 0.85, thread.g) * smoothstep(0.4, 0.62, lane.b + lanes * 0.2);
    float density = layer * (0.025 + lanes * 0.75 + threads * 0.6);
    float hidden = 1.0 - exp(-density * dt * 0.00105 * state.x);
    hidden *= smoothstep(25.0, 320.0, t);
    hidden *= 1.0 - rock.x * smoothstep(rock.y, rock.y + 60.0, t);
    float heat = clamp(threads * 1.05 + lanes * 0.12, 0.0, 1.0);
    // Deep embers in the lanes, white heat only in the threads, lit from behind near the hole.
    vec3 color = mix(cool * vec3(0.8, 0.62, 0.5), hot * vec3(1.0, 0.68, 0.4), heat * heat * heat) * (0.09 + 2.3 * heat * heat * heat + 0.42 * pow(ahead, 6.0));
    // Dark lanes of cold dust between the glowing ones.
    color *= 0.2 + 1.0 * smoothstep(0.3, 0.62, lane.b);
    light += through * hidden * color;
    through *= 1.0 - hidden;
  }
  light -= dFdx(light) * (cell.x - 0.5);
  light -= dFdy(light) * (cell.y - 0.5);
  through -= dFdx(through) * (cell.x - 0.5);
  through -= dFdy(through) * (cell.y - 0.5);
  float opaque = clamp(1.0 - through, 0.0, 1.0);
  if (opaque < 0.002) discard;
  // Only what is close stands before the dust.
  vec4 clip = viewProjection * vec4(eye + ray * 160.0, 1.0);
  gl_FragDepth = clamp(clip.z / clip.w * 0.5 + 0.5, 0.0, 1.0);
  gl_FragColor = vec4(max(light, 0.0) * state.w, opaque * 0.92);
}`;

const streakVertex = `
precision highp float;
attribute vec3 position;
attribute vec4 seed;
uniform mat4 viewProjection;
uniform vec3 eye;
uniform vec3 flow;
uniform vec3 radial;
uniform vec3 normal;
/** Way the matter has gone since the start, in metres, wrapped to the cube. */
uniform float gone;
uniform vec4 state;
uniform float pixel;
varying vec2 vUv;
varying vec2 vLight;
void main() {
  float cube = ${CUBE.toFixed(1)};
  // Whole numbers of cubes, so the wrap of the way does not show.
  float pace = seed.w < 0.4 ? 1.0 : 2.0;
  vec3 p = mod(seed.xyz * cube + flow * gone * pace - eye, cube) - cube * 0.5;
  float far = length(p);
  float rare = fract(seed.w * 37.7);
  float shown = step(fract(seed.w * 11.9), 0.1 + state.x * 0.9) * step(0.001, state.x);
  float height = (state.y + dot(p, normal)) / state.z;
  float heat = shown * exp(-height * height * 5.0) * smoothstep(cube * 0.5, cube * 0.3, far) * smoothstep(7.0, 45.0, far);
  float len = mix(3.0, 26.0, rare * rare) * pace;
  vec3 side = normalize(cross(flow, p) + vec3(1e-5));
  float base = mix(0.05, 0.36, pow(fract(seed.w * 5.3), 4.0));
  float width = max(base, far * pixel * 0.8);
  vec3 q = p + eye + flow * position.y * len + side * position.x * width;
  vUv = position.xy;
  vLight = vec2(heat * base / width, fract(seed.w * 23.1));
  gl_Position = heat > 0.004 ? viewProjection * vec4(q, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
}`;

const streakFragment = `
precision highp float;
uniform vec3 hot;
uniform vec3 cool;
uniform vec4 state;
varying vec2 vUv;
varying vec2 vLight;
void main() {
  float tail = smoothstep(-1.0, 0.75, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
  float d = (1.0 - vUv.x * vUv.x) * tail;
  vec3 color = mix(cool, mix(hot, vec3(1.0), 0.35), vLight.y);
  gl_FragColor = vec4(color * d * vLight.x * (1.5 + 5.0 * vLight.y * vLight.y) * state.w, 1.0);
}`;

export interface AccretionLook {
  /** Colours of the matter: from the hot inner edge and the cool outside. */
  hot: Color3;
  cool: Color3;
}

/** Glowing dust and sparks that stream past a ship crossing the disc of a black hole. */
export class AccretionStormView implements PlaceView {
  /** 0 is empty space, 1 the full storm. Take it from `discDensity` or set it by hand. */
  density = 0;
  /** Brightness of dust and sparks. */
  strength = 1;
  readonly shelter: Shelter = { sun: 1, sky: 1, glow: new Color3(0, 0, 0) };

  private readonly view = new ViewState();
  private readonly volume: BaseTexture;
  private readonly dust: { mesh: Mesh; material: ShaderMaterial };
  private readonly streaks: { quads: InstancedQuads<'seed'>; material: ShaderMaterial };
  private readonly near: NearBlockers;
  private readonly flow = new Vector3(1, 0, 0);
  private readonly radial = new Vector3(0, 0, 1);
  private readonly toHole = new Vector3();
  private readonly last = new Vector3();
  private readonly place = new Vector4();
  private readonly state = new Vector4();
  private gone = 0;
  private hasStarted = false;

  constructor(
    private readonly scene: Scene,
    readonly disc: AccretionDisc,
    /** Large rocks and planets that stand in the dust. */
    blockers: readonly { position: Vector3; radius: number }[],
    private readonly look: AccretionLook,
  ) {
    this.volume = createNoiseVolume(scene);
    this.near = new NearBlockers(blockers, BLOCKERS);
    const shared = ['viewProjection', 'eye', 'flow', 'radial', 'normal', 'state', 'hot', 'cool'];
    const material = new ShaderMaterial(
      'accretionDust',
      scene,
      { vertexSource: dustVertex, fragmentSource: dustFragment },
      {
        attributes: ['position'],
        uniforms: [...shared, 'rayRight', 'rayUp', 'forward', 'place', 'toHole', 'blockers'],
        samplers: ['volume'],
        needAlphaBlending: true,
      },
    );
    material.alphaMode = Constants.ALPHA_PREMULTIPLIED;
    material.setTexture('volume', this.volume);
    const mesh = createQuad('accretionDust', material, scene);
    mesh.alphaIndex = 5000;
    this.dust = { mesh, material };

    const spark = new ShaderMaterial(
      'accretionStreaks',
      scene,
      { vertexSource: streakVertex, fragmentSource: streakFragment },
      {
        attributes: ['position', 'seed'],
        uniforms: [...shared, 'gone', 'pixel'],
        needAlphaBlending: true,
      },
    );
    spark.alphaMode = Constants.ALPHA_ONEONE;
    const quads = new InstancedQuads('accretionStreaks', STREAKS, { seed: 4 }, spark, scene);
    const rng = new Rng('accretion-streaks');
    for (let i = 0; i < quads.data.length; i++) quads.data[i] = rng.next();
    quads.upload(STREAKS);
    quads.mesh.alphaIndex = 5001;
    this.streaks = { quads, material: spark };
    // Materials keep these vectors and read them again each frame.
    for (const m of [material, spark]) {
      m.backFaceCulling = false;
      m.disableDepthWrite = true;
      m.setVector3('flow', this.flow);
      m.setVector3('radial', this.radial);
      m.setVector3('normal', disc.normal);
      m.setVector4('state', this.state);
      m.setColor3('hot', look.hot);
      m.setColor3('cool', look.cool);
    }
    material.setVector4('place', this.place);
    material.setVector3('toHole', this.toHole);
  }

  update(dt: number, _focus: Vector3): void {
    const { view, scene, disc, dust, streaks, flow, radial, state, look, shelter } = this;
    const camera = scene.activeCamera;
    const isActive = this.density > 0.002;
    dust.mesh.setEnabled(isActive);
    streaks.quads.mesh.setEnabled(isActive);
    const share = Math.min(1, Math.max(0, this.density));
    shelter.sun = 1 - 0.35 * share;
    look.hot.scaleToRef(0.16 * share * this.strength, shelter.glow);
    if (!camera) return;
    camera.computeWorldMatrix();
    view.read(camera, scene.getEngine());
    const { eye } = view;
    discFlowToRef(disc, eye, flow);
    Vector3.CrossToRef(flow, disc.normal, radial);
    disc.center.subtractToRef(eye, this.toHole);
    const distance = Math.max(2000, this.toHole.length());
    this.toHole.scaleInPlace(1 / distance);
    // `radial` has to point outwards, or the streams would bend the wrong way.
    if (Vector3.Dot(radial, this.toHole) > 0) radial.scaleInPlace(-1);
    this.move(dt, distance);
    state.set(share, -this.heightBelow(eye), disc.thickness, this.strength);
    if (!isActive) return;
    this.near.update(eye);
    dust.material.setArray4('blockers', this.near.list);
    dust.material.setVector3('rayRight', view.rayRight);
    dust.material.setVector3('rayUp', view.rayUp);
    dust.material.setVector3('forward', view.forward);
    dust.material.setVector3('eye', eye);
    streaks.material.setVector3('eye', eye);
    streaks.material.setFloat('gone', this.gone);
    streaks.material.setFloat('pixel', view.pixel);
  }

  dispose(): void {
    this.dust.mesh.dispose();
    this.dust.material.dispose();
    this.streaks.quads.dispose();
    this.streaks.material.dispose();
    this.volume.dispose();
  }

  private heightBelow(eye: Vector3): number {
    const { center, normal } = this.disc;
    return (
      (center.x - eye.x) * normal.x + (center.y - eye.y) * normal.y + (center.z - eye.z) * normal.z
    );
  }

  /**
   * The place in the noise follows from the steps of the camera, not from angles around the
   * black hole: far out, a tiny change of the angle would throw the pattern by kilometres.
   */
  private move(dt: number, distance: number): void {
    const { view, last, place, flow, radial, disc } = this;
    if (!this.hasStarted) {
      last.copyFrom(view.eye);
      this.hasStarted = true;
    }
    view.eye.subtractToRef(last, step);
    last.copyFrom(view.eye);
    this.gone = (this.gone + disc.speed * 0.6 * dt) % CUBE;
    place.x = (place.x + Vector3.Dot(step, flow) - disc.speed * dt) % REPEAT;
    place.y += Vector3.Dot(step, radial);
    place.z = -this.heightBelow(view.eye);
    place.w = distance;
  }
}

const step = new Vector3();
