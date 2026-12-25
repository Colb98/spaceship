import { Constants } from '@babylonjs/core/Engines/constants';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';

import { Rng } from '@/core/Rng';
import { InstancedQuads } from '@/vfx/InstancedQuads';
import { cloudPositionToRef } from '@/world/gen/places/lightning';
import type { StormCloud } from '@/world/gen/places/lightning';

import { createQuad } from '../quad';
import { ViewState } from '../ViewState';
import { BOLT_SEGMENTS, growBolt } from './boltPath';
import { blockerGlsl, NearBlockers } from './NearBlockers';
import { createNoiseVolume } from './noiseVolume';
import type { PlaceView, Shelter } from './PlaceView';

/** Clouds drawn at once: the nearest ones. */
const SHOWN = 10;
const BOLTS = 5;
/** Seconds until the last glow of a bolt is gone. */
const BOLT_LIFE = 1.1;
const FLASHES = 4;
const BLOCKERS = 8;

const cloudVertex = `
precision highp float;
attribute vec3 position;
uniform vec3 rayRight;
uniform vec3 rayUp;
uniform vec3 forward;
varying vec3 vRay;
varying vec2 vScreen;
void main() {
  vRay = forward + rayRight * position.x + rayUp * position.y;
  vScreen = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const cloudFragment = `
precision highp float;
precision highp int;
precision highp sampler3D;
uniform vec3 eye;
uniform vec3 forward;
uniform mat4 viewProjection;
uniform sampler3D volume;
uniform samplerCube skyLight;
/** centre and radius, sorted from near to far */
uniform vec4 clouds[${String(SHOWN)}];
/** random number, light of the discharge inside */
uniform vec4 moods[${String(SHOWN)}];
uniform vec4 flashes[${String(FLASHES)}];
uniform vec4 flashColors[${String(FLASHES)}];
uniform vec3 toSun;
uniform vec3 sunColor;
uniform vec3 tone;
uniform vec3 spark;
uniform float time;
#ifdef DEPTH
uniform sampler2D sceneDepth;
#endif
varying vec3 vRay;
varying vec2 vScreen;
${blockerGlsl(BLOCKERS)}
float random(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

/**
 * Density of one cloud. p is measured from its centre in radii, w in noise space. The mip levels
 * are fixed: neighbouring pixels look at different depths, so their slopes mean nothing.
 */
float density(vec3 p, vec3 w, float isFine) {
  vec4 big = textureLod(volume, w, 0.0);
  float shape = 1.0 - length(p * vec3(1.0, 1.35, 1.0));
  float billows = (big.r - 0.5) * 1.9 + big.a * 0.5 - 0.16;
  float d = shape * 1.15 + billows * 0.85;
  // Below this even the strongest detail adds nothing.
  if (isFine > 0.0 && d > -0.5) {
    vec4 fine = textureLod(volume, w * 4.3 + big.rgb * 0.1, 1.0);
    d += (fine.r - 0.5) * 0.62 + (fine.a - 0.35) * 0.3;
  }
  return smoothstep(0.05, 0.62, d) * smoothstep(1.32, 1.02, length(p));
}

void main() {
  vec3 ray = normalize(vRay);
  float limit = 1e9;
#ifdef DEPTH
  float solid = textureLod(sceneDepth, vScreen, 0.0).r;
  if (solid > 0.0) limit = solid / dot(ray, normalize(forward));
#endif
  vec2 rock = hideBehind(eye, ray);

  ivec2 pixel = ivec2(gl_FragCoord.xy);
  vec2 cell = vec2(pixel & 1);
  float jitter = (cell.x * 2.0 + cell.y + random(vec2(pixel >> 1))) * 0.25;
  vec3 light = vec3(0.0);
  float through = 1.0;
  float first = -1.0;
  vec3 above = textureLod(skyLight, vec3(0.0, 1.0, 0.0), 6.0).rgb;
  vec3 below = textureLod(skyLight, vec3(0.0, -1.0, 0.0), 6.0).rgb;
  for (int i = 0; i < ${String(SHOWN)}; i++) {
    float radius = clouds[i].w;
    if (radius <= 0.0 || through < 0.03) break;
    float outer = radius * 1.32;
    vec3 way = eye - clouds[i].xyz;
    float b = dot(way, ray);
    float h = b * b - dot(way, way) + outer * outer;
    if (h <= 0.0) continue;
    h = sqrt(h);
    float t0 = max(-b - h, 0.0);
    float t1 = min(-b + h, limit);
    if (t1 <= t0) continue;
    // The same number for all pixels: neighbours share their samples and must agree on it.
    int steps = i < 3 ? 14 : 6;
    float dt = (t1 - t0) / float(steps);
    float turn = moods[i].x * 6.2831853;
    vec3 offset = vec3(moods[i].x * 7.0, turn, time * 0.0021);
    for (int k = 0; k < steps; k++) {
      float t = t0 + (float(k) + jitter) * dt;
      vec3 at = eye + ray * t;
      vec3 p = (at - clouds[i].xyz) / radius;
      vec3 w = p * 0.44 + offset;
      float d = density(p, w, 1.0);
      if (d <= 0.004) continue;
      if (first < 0.0) first = t0 + (float(k) + 0.5) * dt;
      // How much cloud lies towards the sun: one look is enough for dark bellies.
      float shade = density(p + toSun * 0.42, w + toSun * 0.15, 0.0);
      vec3 lit = sunColor * exp(-shade * 3.6 - d * 0.9) * (0.75 + 0.9 * pow(max(dot(ray, toSun), 0.0), 6.0));
      lit += mix(below, above, 0.5 + 0.5 * p.y) * (1.15 - 0.75 * d);
      vec3 color = tone * lit;
      // Discharges deep inside, and the bolts outside.
      color += spark * moods[i].y * exp(-dot(p - moods[i].zww * 0.4, p - moods[i].zww * 0.4) * 5.5) * 1.5;
      for (int f = 0; f < ${String(FLASHES)}; f++) {
        float reach = flashes[f].w;
        if (reach <= 0.0) continue;
        vec3 l = flashes[f].xyz - at;
        float fall = max(1.0 - dot(l, l) / (reach * reach), 0.0);
        color += flashColors[f].rgb * fall * fall * fall * (0.1 + 0.32 * exp(-d * 1.4 - shade));
      }
      float hidden = 1.0 - exp(-d * dt * 0.0075);
      // Thin around the camera, so the ship of the player stays in sight.
      hidden *= smoothstep(22.0, 210.0, t);
      hidden *= 1.0 - rock.x * smoothstep(rock.y, rock.y + 40.0, t);
      light += through * hidden * color;
      through *= 1.0 - hidden;
    }
  }
  light -= dFdx(light) * (cell.x - 0.5);
  light -= dFdy(light) * (cell.y - 0.5);
  through -= dFdx(through) * (cell.x - 0.5);
  through -= dFdy(through) * (cell.y - 0.5);
  float opaque = clamp(1.0 - through, 0.0, 1.0);
  if (opaque < 0.003) discard;
  // What stands nearer than the first gas is not covered, and never the ship of the player.
  vec4 clip = viewProjection * vec4(eye + ray * max(first, 70.0), 1.0);
  gl_FragDepth = clamp(clip.z / clip.w * 0.5 + 0.5, 0.0, 1.0);
  gl_FragColor = vec4(max(light, 0.0), opaque);
}`;

const boltVertex = `
precision highp float;
attribute vec3 position;
/** start and width */
attribute vec4 from;
/** end and order */
attribute vec4 to;
/** moment of the strike, random number */
attribute vec2 birth;
uniform mat4 viewProjection;
uniform vec3 eye;
uniform float time;
uniform float pixel;
varying vec2 vUv;
varying vec2 vLight;
void main() {
  float age = time - birth.x;
  // A flash that runs along the channel, then return strokes that light all of it.
  float leader = step(to.w * 0.05, age) * exp(-age * 9.0);
  float strokes = 0.0;
  for (int i = 0; i < 4; i++) {
    float at = 0.05 + float(i) * 0.085 + 0.05 * fract(birth.y * 13.7 + float(i) * 0.37);
    float a = age - at;
    if (a > 0.0) strokes += exp(-a * mix(26.0, 11.0, fract(birth.y * 7.3 + float(i) * 0.61))) * (1.0 - 0.18 * float(i));
  }
  float rest = 0.09 * exp(-age * 3.4);
  float power = (leader * 0.5 + strokes + rest) * smoothstep(${BOLT_LIFE.toFixed(1)}, ${(BOLT_LIFE * 0.6).toFixed(2)}, age);
  vec3 a = from.xyz;
  vec3 b = to.xyz;
  vec3 along = b - a;
  vec3 look = (a + b) * 0.5 - eye;
  float far = length(look);
  vec3 across = normalize(cross(along, look) + vec3(1e-4));
  // Wide enough for the glow; the bright channel is a tenth of it.
  float want = 16.0 * from.w;
  float width = max(want, far * pixel * 9.0);
  vec3 dir = normalize(along);
  float cap = width * 0.1;
  vec3 p = position.y < 0.0 ? a - dir * cap : b + dir * cap;
  p += across * position.x * width;
  vUv = position.xy;
  vLight = vec2(power * sqrt(want / width) * (0.35 + 0.65 * from.w), power * from.w);
  gl_Position = power > 0.002 && age >= 0.0 ? viewProjection * vec4(p, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
}`;

const boltFragment = `
precision highp float;
uniform vec3 spark;
varying vec2 vUv;
varying vec2 vLight;
void main() {
  float x = abs(vUv.x);
  float core = smoothstep(0.1, 0.035, x);
  float halo = exp(-x * 7.5) * (1.0 - x);
  vec3 color = mix(spark, vec3(1.0), 0.72) * core * 9.0 * vLight.x + spark * halo * 1.15 * vLight.y;
  gl_FragColor = vec4(color, 1.0);
}`;

/** Light of a strike on everything around it. For `SystemView.setFlash`. */
export interface StormFlash {
  position: Vector3;
  color: Color3;
  range: number;
}

interface Bolt {
  born: number;
  seed: number;
  from: Vector3;
  to: Vector3;
}

export interface StormLook {
  /** Colour of the clouds in white light. */
  tone: Color3;
  /** Colour of the electric light. */
  spark: Color3;
  sun: { direction: Vector3; color: Color3 };
  skyLight: BaseTexture;
  /** Distances of ships from `SceneDepth`. Without it, ships inside a cloud are hidden by all of it. */
  depth?: BaseTexture;
}

/** Storm clouds one can fly through, and the bolts between them. */
export class LightningView implements PlaceView {
  readonly shelter: Shelter = { sun: 1, sky: 1, glow: new Color3(0, 0, 0) };
  /** Time of the simulation, so clouds are where the strikes start. Set it each frame. */
  time = 0;
  readonly flashes: readonly StormFlash[];

  private readonly view = new ViewState();
  private readonly materials: readonly ShaderMaterial[];
  private readonly volume: BaseTexture;
  private readonly fog: { mesh: Mesh; material: ShaderMaterial };
  private readonly channel: {
    quads: InstancedQuads<'from' | 'to' | 'birth'>;
    material: ShaderMaterial;
  };
  private readonly bolts: Bolt[] = Array.from({ length: BOLTS }, () => ({
    born: -100,
    seed: 0,
    from: new Vector3(),
    to: new Vector3(),
  }));
  private readonly order: { cloud: StormCloud; place: Vector3; distance: number; glow: number }[];
  private readonly rocks: NearBlockers;
  private readonly cloudList = new Array<number>(SHOWN * 4).fill(0);
  private readonly moodList = new Array<number>(SHOWN * 4).fill(0);
  private readonly flashList = new Array<number>(FLASHES * 4).fill(0);
  private readonly flashColorList = new Array<number>(FLASHES * 4).fill(0);
  private readonly rng = new Rng('storm-view');
  private next = 0;

  constructor(
    private readonly scene: Scene,
    clouds: readonly StormCloud[],
    /** Large rocks in and around the clouds. */
    blockers: readonly { position: Vector3; radius: number }[],
    private readonly look: StormLook,
  ) {
    this.volume = createNoiseVolume(scene);
    this.order = clouds.map((cloud) => ({ cloud, place: new Vector3(), distance: 0, glow: 0 }));
    this.rocks = new NearBlockers(blockers, BLOCKERS);
    this.flashes = Array.from({ length: FLASHES }, () => ({
      position: new Vector3(),
      color: new Color3(),
      range: 0,
    }));

    const material = new ShaderMaterial(
      'stormClouds',
      scene,
      { vertexSource: cloudVertex, fragmentSource: cloudFragment },
      {
        attributes: ['position'],
        uniforms: [
          'rayRight',
          'rayUp',
          'forward',
          'eye',
          'viewProjection',
          'clouds',
          'moods',
          'flashes',
          'flashColors',
          'blockers',
          'toSun',
          'sunColor',
          'tone',
          'spark',
          'time',
        ],
        samplers: ['volume', 'skyLight', 'sceneDepth'],
        defines: look.depth ? ['#define DEPTH'] : [],
        needAlphaBlending: true,
      },
    );
    material.alphaMode = Constants.ALPHA_PREMULTIPLIED;
    material.setTexture('volume', this.volume);
    material.setTexture('skyLight', look.skyLight);
    if (look.depth) material.setTexture('sceneDepth', look.depth);
    material.setVector3('toSun', look.sun.direction);
    material.setColor3('sunColor', look.sun.color.scale(0.42));
    material.setColor3('tone', look.tone);
    const mesh = createQuad('stormClouds', material, scene);
    mesh.alphaIndex = 5000;
    this.fog = { mesh, material };

    const bolt = new ShaderMaterial(
      'stormBolts',
      scene,
      { vertexSource: boltVertex, fragmentSource: boltFragment },
      {
        attributes: ['position', 'from', 'to', 'birth'],
        uniforms: ['viewProjection', 'eye', 'time', 'pixel', 'spark'],
        needAlphaBlending: true,
      },
    );
    bolt.alphaMode = Constants.ALPHA_ONEONE;
    const quads = new InstancedQuads(
      'stormBolts',
      BOLTS * BOLT_SEGMENTS,
      { from: 4, to: 4, birth: 2 },
      bolt,
      scene,
    );
    for (let i = 0; i < quads.capacity; i++) quads.data[i * quads.stride + 8] = -100;
    quads.upload(quads.capacity);
    // Seen through the clouds: their gas glows around a bolt anyway.
    quads.mesh.alphaIndex = 5001;
    this.channel = { quads, material: bolt };
    this.materials = [material, bolt];
    for (const m of this.materials) {
      m.backFaceCulling = false;
      m.disableDepthWrite = true;
      m.setColor3('spark', look.spark);
    }
  }

  /** Lets a bolt jump. Call it when the strike lands. */
  strike(from: Vector3, to: Vector3): void {
    const index = this.next;
    this.next = (this.next + 1) % BOLTS;
    const bolt = this.bolts[index];
    if (!bolt) return;
    bolt.born = this.time;
    bolt.seed = this.rng.next();
    bolt.from.copyFrom(from);
    bolt.to.copyFrom(to);
    const { data, stride } = this.channel.quads;
    const segments = growBolt(this.rng, from, to);
    const first = index * BOLT_SEGMENTS;
    for (let i = 0; i < BOLT_SEGMENTS; i++) {
      const o = (first + i) * stride;
      const segment = segments[i];
      if (!segment) {
        data[o + 8] = -100;
        continue;
      }
      segment.from.toArray(data, o);
      data[o + 3] = segment.width;
      segment.to.toArray(data, o + 4);
      data[o + 7] = segment.order;
      data[o + 8] = bolt.born;
      data[o + 9] = bolt.seed;
    }
    this.channel.quads.upload(BOLTS * BOLT_SEGMENTS, first, first + BOLT_SEGMENTS);
  }

  update(dt: number, focus: Vector3): void {
    const { view, scene, fog, channel } = this;
    const camera = scene.activeCamera;
    if (!camera) return;
    camera.computeWorldMatrix();
    view.read(camera, scene.getEngine());
    this.updateFlashes(focus);
    this.updateClouds(dt, focus);
    this.rocks.update(view.eye);
    const { material } = fog;
    material.setVector3('rayRight', view.rayRight);
    material.setVector3('rayUp', view.rayUp);
    material.setVector3('forward', view.forward);
    material.setArray4('clouds', this.cloudList);
    material.setArray4('moods', this.moodList);
    material.setArray4('flashes', this.flashList);
    material.setArray4('flashColors', this.flashColorList);
    material.setArray4('blockers', this.rocks.list);
    channel.material.setFloat('pixel', view.pixel);
    for (const m of this.materials) {
      m.setVector3('eye', view.eye);
      m.setFloat('time', this.time);
    }
  }

  dispose(): void {
    this.fog.mesh.dispose();
    this.fog.material.dispose();
    this.channel.quads.dispose();
    this.channel.material.dispose();
    this.volume.dispose();
  }

  private updateFlashes(focus: Vector3): void {
    const { flashes, bolts, look, flashList, flashColorList, shelter } = this;
    let near = 0;
    for (let i = 0; i < FLASHES; i++) {
      const flash = flashes[i];
      // The latest bolt lights the scene from two places along it, the one before it as well.
      const bolt = bolts[(this.next - 1 - (i >> 1) + BOLTS) % BOLTS];
      if (!flash || !bolt) continue;
      const age = this.time - bolt.born;
      const power = age < 0 || age > BOLT_LIFE ? 0 : flicker(age, bolt.seed);
      flash.range = power > 0.004 ? 1500 : 0;
      Vector3.LerpToRef(bolt.from, bolt.to, (i & 1) === 0 ? 0.28 : 0.72, flash.position);
      look.spark.scaleToRef(power * 2.4, flash.color);
      flash.position.toArray(flashList, i * 4);
      flashList[i * 4 + 3] = flash.range;
      flashColorList[i * 4] = flash.color.r;
      flashColorList[i * 4 + 1] = flash.color.g;
      flashColorList[i * 4 + 2] = flash.color.b;
      near += power / (1 + (Vector3.DistanceSquared(flash.position, focus) / 400 ** 2) * 1.5);
    }
    look.spark.scaleToRef(near * 0.7, shelter.glow);
  }

  private updateClouds(dt: number, focus: Vector3): void {
    const { order, cloudList, moodList, view, rng, shelter } = this;
    let depth = 0;
    for (const entry of order) {
      cloudPositionToRef(entry.cloud, this.time, entry.place);
      entry.distance = Vector3.Distance(entry.place, view.eye) - entry.cloud.radius;
      // Discharges inside a cloud, a few times a minute, in short stutters.
      if (rng.chance(dt * 0.16)) entry.glow = rng.range(0.5, 1.3);
      else if (entry.glow > 0.15 && rng.chance(dt * 7)) entry.glow *= 1.7;
      entry.glow = Math.min(1.6, entry.glow * Math.exp(-dt * 6.5));
      depth = Math.max(depth, 1 - Vector3.Distance(entry.place, focus) / entry.cloud.radius);
    }
    order.sort(byDistance);
    for (let i = 0; i < SHOWN; i++) {
      const entry = order[i];
      const o = i * 4;
      if (!entry) {
        cloudList[o + 3] = 0;
        continue;
      }
      entry.place.toArray(cloudList, o);
      cloudList[o + 3] = entry.cloud.radius;
      moodList[o] = entry.cloud.seed;
      moodList[o + 1] = entry.glow;
      moodList[o + 2] = Math.sin(entry.cloud.seed * 91);
      moodList[o + 3] = Math.cos(entry.cloud.seed * 57);
    }
    const dark = Math.min(1, Math.max(0, depth * 2));
    shelter.sun = 1 - 0.8 * dark;
    shelter.sky = 1 - 0.35 * dark;
  }
}

/** Brightness of a bolt over its age, the same strokes as in its shader. */
function flicker(age: number, seed: number): number {
  let sum = 0.09 * Math.exp(-age * 3.4);
  for (let i = 0; i < 4; i++) {
    const at = 0.05 + i * 0.085 + 0.05 * fract(seed * 13.7 + i * 0.37);
    const since = age - at;
    if (since <= 0) continue;
    const fall = 26 - 15 * fract(seed * 7.3 + i * 0.61);
    sum += Math.exp(-since * fall) * (1 - 0.18 * i);
  }
  return sum;
}

const fract = (x: number): number => x - Math.floor(x);
const byDistance = (a: { distance: number }, b: { distance: number }): number =>
  a.distance - b.distance;
