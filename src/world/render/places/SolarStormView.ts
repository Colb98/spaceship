import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';

import { Rng } from '@/core/Rng';
import { InstancedQuads } from '@/vfx/InstancedQuads';
import { stormFront, stormHeat, WAKE_LENGTH } from '@/world/gen/places/solarStorm';
import type { SolarStorm, StormBlocker } from '@/world/gen/places/solarStorm';

import { createQuad } from '../quad';
import { ViewState } from '../ViewState';
import { blockerGlsl, NearBlockers } from './NearBlockers';
import { createNoiseVolume } from './noiseVolume';
import type { PlaceView, Shelter } from './PlaceView';

/** Blockers that shape the fire on screen: those that look largest from the camera. */
const BLOCKER_COUNT = 14;
const EMBERS = 2200;
/** Side of the cube of embers that travels with the camera, in metres. */
const CUBE = 1500;
const EMBER_SPEED = 1500;

/** Shared by the fire and the embers, and the same as `stormHeat` in the simulation. */
const STORM_GLSL = `
uniform vec3 way;
/** front along the way, thickness, time, strength */
uniform vec4 wave;
${blockerGlsl(BLOCKER_COUNT)}float profile(float depth) {
  float x = depth / wave.y;
  if (x <= 0.0) return 0.0;
  return smoothstep(0.0, 0.12, x) * (x < 0.6 ? 1.0 : exp(-(x - 0.6) * 1.5));
}
/** x: share of the wave that gets here, y: extra glow where it breaks on a blocker. */
vec2 passBlockers(vec3 p) {
  float free = 1.0;
  float surge = 0.0;
  for (int i = 0; i < ${String(BLOCKER_COUNT)}; i++) {
    float radius = blockers[i].w;
    if (radius <= 0.0) break;
    vec3 d = p - blockers[i].xyz;
    float behind = dot(d, way);
    float len = radius * ${WAKE_LENGTH.toFixed(1)};
    if (behind < -radius * 2.2 || behind > len) continue;
    float away = sqrt(max(dot(d, d) - behind * behind, 0.0)) / radius;
    if (away > 2.2) continue;
    float t = max(behind, 0.0) / len;
    float width = 1.05 - 0.75 * t;
    if (behind > -radius) {
      free = min(free, 1.0 - smoothstep(width, width * 0.72, away) * smoothstep(1.0, 0.8, t));
    }
    // Gas piles up in front of a rock and streams around its rim.
    float bow = exp(-abs(length(d) / radius - 1.12) * 7.0) * smoothstep(0.5, -0.4, behind / radius);
    float rim = exp(-abs(away - width) * 9.0) * exp(-t * 9.0) * step(0.0, behind);
    surge = max(surge, max(bow, rim * 1.3));
  }
  return vec2(free, surge);
}
`;

const fireVertex = `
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

const fireFragment = `
precision highp float;
precision highp int;
precision highp sampler3D;
${STORM_GLSL}
uniform vec3 eye;
uniform vec3 middle;
uniform mat4 viewProjection;
uniform sampler3D volume;
varying vec3 vRay;

float random(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

/** Colour of the fire: embers of deep orange, a yellow body, white only in the hottest cores. */
vec3 fireColor(float heat) {
  vec3 c = mix(vec3(0.42, 0.055, 0.01), vec3(1.0, 0.235, 0.03), smoothstep(0.0, 0.4, heat));
  c = mix(c, vec3(1.0, 0.45, 0.09), smoothstep(0.35, 0.8, heat));
  return mix(c, vec3(1.0, 0.8, 0.5), smoothstep(0.85, 1.2, heat));
}

void main() {
  vec3 ray = normalize(vRay);
  float pace = dot(ray, way);
  float along = dot(eye - middle, way);
  // The fire lies behind the front: walk only where the ray is inside it.
  float depth = wave.x - along;
  float edge = 420.0;
  float t0 = 0.0;
  if (depth < -edge) {
    if (pace >= -1e-3) discard;
    t0 = (depth + edge) / pace;
  }
  // Inside the wave only its surroundings matter: short steps show the tongues rushing past.
  float inside = smoothstep(-900.0, 300.0, depth);
  float reach = mix(wave.y * 2.4, 1500.0, inside);
  float t1 = t0 + reach;
  // Leaves the wave again on the side of the front.
  if (pace > 1e-3) t1 = min(t1, (depth + edge) / pace);
  if (t0 > 26000.0 || t1 <= t0) discard;

  vec2 rock = hideBehind(eye, ray);

  const int STEPS = 11;
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  vec2 cell = vec2(pixel & 1);
  float jitter = (cell.x * 2.0 + cell.y + random(vec2(pixel >> 1))) * 0.25;
  vec3 light = vec3(0.0);
  float through = 1.0;
  float before = t0;
  for (int i = 0; i < STEPS; i++) {
    float x = (float(i) + jitter) / float(STEPS);
    float t = t0 + (t1 - t0) * x * mix(0.25 + 0.75 * x, x, inside);
    float dt = t - before;
    before = t;
    vec3 p = eye + ray * t;
    // The gas rushes along with the wave, stretched in its direction.
    vec3 q = p - way * (wave.z * 620.0);
    q -= way * dot(q, way) * 0.68;
    // Fixed mip levels: neighbouring pixels look at different depths, so slopes mean nothing.
    float blur = clamp(log2(t / 2600.0), 0.0, 3.0);
    vec4 big = textureLod(volume, q / 3400.0, 0.0);
    vec4 fine = textureLod(volume, q / 820.0 + big.rgb * 0.2, blur * 0.5);
    vec4 near = textureLod(volume, q / 190.0 + fine.rgb * 0.22 - way * wave.z * 0.35, 1.0 + blur + inside);
    float front = (big.r - 0.5) * 1300.0 + (fine.g - 0.4) * 320.0;
    float depthHere = wave.x - dot(p - middle, way) + front - 120.0;
    float body = profile(depthHere);
    // Glowing rests drift on for a while after the wave has gone.
    float x2 = depthHere / wave.y;
    float rest = x2 > 0.9 ? 0.3 * exp(-(x2 - 0.9) * 0.55) : 0.0;
    if (body + rest <= 0.001) continue;
    vec2 pass = passBlockers(p);
    float mass = big.r * 0.42 + fine.r * 0.3 + fine.g * 0.2 + near.r * 0.2;
    float billows = smoothstep(mix(0.42, 0.5, inside), mix(0.8, 0.7, inside), mass);
    float threads = near.g * smoothstep(0.35, 0.75, fine.r + 0.2);
    float density = body * (mix(0.05, 0.02, inside) + billows * 1.1 + threads * 0.45 + pass.y * 1.1) + rest * billows * (0.3 + threads);
    density *= pass.x;
    float heat = clamp(billows * 0.62 + threads * 0.42 + pass.y * 0.55 - 0.1, 0.0, 1.2) * mix(0.42, 1.0, body);
    float hidden = 1.0 - exp(-density * dt * mix(0.00085, 0.0026, inside));
    // Close to the ship the fire thins, or the player would see nothing but light.
    hidden *= smoothstep(25.0, 260.0, t) * 0.96;
    hidden *= 1.0 - rock.x * smoothstep(rock.y, rock.y + 60.0, t);
    light += through * hidden * fireColor(heat) * (0.22 + heat * heat * 2.7);
    through *= 1.0 - hidden;
  }
  light -= dFdx(light) * (cell.x - 0.5);
  light -= dFdy(light) * (cell.y - 0.5);
  through -= dFdx(through) * (cell.x - 0.5);
  through -= dFdy(through) * (cell.y - 0.5);
  float opaque = clamp(1.0 - through, 0.0, 1.0) * wave.w;
  if (opaque < 0.002) discard;
  // Things nearer than this stand in front of the fire.
  vec4 clip = viewProjection * vec4(eye + ray * (t0 + edge), 1.0);
  gl_FragDepth = clamp(clip.z / clip.w * 0.5 + 0.5, 0.0, 1.0);
  gl_FragColor = vec4(max(light, 0.0) * wave.w, opaque);
}`;

const emberVertex = `
precision highp float;
attribute vec3 position;
attribute vec4 seed;
${STORM_GLSL}
uniform mat4 viewProjection;
uniform vec3 eye;
uniform vec3 middle;
uniform float pixel;
varying vec2 vUv;
varying float vHeat;
void main() {
  float cube = ${CUBE.toFixed(1)};
  float speed = ${EMBER_SPEED.toFixed(1)} * (0.7 + 0.6 * seed.w);
  vec3 p = mod(seed.xyz * cube + way * wave.z * speed - eye, cube) - cube * 0.5;
  float far = length(p);
  vec3 at = p + eye;
  float depth = wave.x - dot(at - middle, way) + 200.0;
  float heat = max(profile(depth), 0.22 * step(0.0, depth) * exp(-depth / wave.y * 0.45));
  heat *= passBlockers(at).x;
  heat *= smoothstep(cube * 0.5, cube * 0.3, far) * smoothstep(8.0, 50.0, far);
  float len = mix(10.0, 46.0, seed.w * seed.w);
  vec3 side = normalize(cross(way, p) + vec3(1e-5));
  float base = mix(0.12, 0.5, fract(seed.w * 7.3));
  float width = max(base, far * pixel * 0.8);
  vec3 q = at + way * position.y * len + side * position.x * width;
  gl_Position = heat > 0.01 ? viewProjection * vec4(q, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
  vUv = position.xy;
  vHeat = heat * base / width;
}`;

const emberFragment = `
precision highp float;
uniform vec4 wave;
varying vec2 vUv;
varying float vHeat;
void main() {
  // A bright head with a tail that cools behind it.
  float tail = smoothstep(-1.0, 0.8, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
  float d = (1.0 - vUv.x * vUv.x) * tail;
  vec3 color = mix(vec3(1.0, 0.24, 0.03), vec3(1.0, 0.75, 0.4), tail * tail);
  gl_FragColor = vec4(color * d * vHeat * 5.0 * wave.w, 1.0);
}`;

/** Draws the wave of fire, its embers, and the light it throws on ships. */
export class SolarStormView implements PlaceView {
  /** 0 before, 1 after the storm. The mission moves it. */
  progress = 0;
  /** Fades the whole storm in and out. */
  strength = 1;
  /** Heat at the ship of the player, for sound, shake and the picture. */
  heat = 0;
  /** Place of the front along the direction, from the world origin. For `SystemView.setWave`. */
  front = 0;
  /** 0 to 1: the star flares up before the wave sets off. For `SystemView.glareScale`. */
  flare = 0;
  readonly shelter: Shelter = { sun: 1, sky: 1, glow: new Color3(0, 0, 0) };

  private readonly view = new ViewState();
  private readonly fire: { mesh: Mesh; material: ShaderMaterial };
  private readonly embers: { quads: InstancedQuads<'seed'>; material: ShaderMaterial };
  private readonly materials: readonly ShaderMaterial[];
  private readonly volume: BaseTexture;
  private readonly wave = [0, 0, 0, 1];
  private readonly near: NearBlockers;
  private time = 0;

  constructor(
    private readonly scene: Scene,
    readonly storm: SolarStorm,
    /** Everything that gives shelter, see `findShelter`. Read each frame. */
    private readonly blockers: readonly StormBlocker[],
  ) {
    this.volume = createNoiseVolume(scene);
    this.near = new NearBlockers(blockers, BLOCKER_COUNT);
    const shared = ['way', 'wave', 'blockers', 'eye', 'middle', 'viewProjection'];
    const material = new ShaderMaterial(
      'stormFire',
      scene,
      { vertexSource: fireVertex, fragmentSource: fireFragment },
      {
        attributes: ['position'],
        uniforms: [...shared, 'rayRight', 'rayUp', 'forward'],
        samplers: ['volume'],
        needAlphaBlending: true,
      },
    );
    material.alphaMode = Constants.ALPHA_PREMULTIPLIED;
    material.setTexture('volume', this.volume);
    const mesh = createQuad('stormFire', material, scene);
    // Over haze, air and rings; below the glare of the lens.
    mesh.alphaIndex = 5000;
    this.fire = { mesh, material };

    const spark = new ShaderMaterial(
      'stormEmbers',
      scene,
      { vertexSource: emberVertex, fragmentSource: emberFragment },
      {
        attributes: ['position', 'seed'],
        uniforms: [...shared, 'pixel'],
        needAlphaBlending: true,
      },
    );
    spark.alphaMode = Constants.ALPHA_ONEONE;
    const quads = new InstancedQuads('stormEmbers', EMBERS, { seed: 4 }, spark, scene);
    const rng = new Rng('storm-embers');
    for (let i = 0; i < quads.data.length; i++) quads.data[i] = rng.next();
    quads.upload(EMBERS);
    quads.mesh.alphaIndex = 5001;
    this.embers = { quads, material: spark };
    this.materials = [material, spark];
    for (const m of this.materials) {
      m.backFaceCulling = false;
      m.disableDepthWrite = true;
      m.setVector3('way', storm.direction);
      m.setVector3('middle', storm.center);
    }
  }

  update(dt: number, focus: Vector3): void {
    this.time += dt;
    const { storm, wave, view, scene } = this;
    const camera = scene.activeCamera;
    const isActive = this.progress > 0 && this.progress < 1 && this.strength > 0;
    this.fire.mesh.setEnabled(isActive);
    this.embers.quads.mesh.setEnabled(isActive);
    this.flare = Math.max(0, 1 - Math.abs(this.progress - 0.04) / 0.07) * this.strength;
    this.heat = isActive
      ? stormHeat(storm, this.progress, this.blockers, focus) * this.strength
      : 0;
    this.front = stormFront(storm, this.progress) + Vector3.Dot(storm.center, storm.direction);
    this.light(focus, isActive);
    if (!isActive || !camera) return;
    // The camera may still move this frame; the fire is far enough away not to show it.
    camera.computeWorldMatrix();
    view.read(camera, scene.getEngine());
    this.near.update(view.eye);
    wave[0] = stormFront(storm, this.progress);
    wave[1] = storm.thickness;
    wave[2] = this.time;
    wave[3] = this.strength;
    for (const material of this.materials) {
      material.setArray4('wave', wave);
      material.setArray4('blockers', this.near.list);
      material.setVector3('eye', view.eye);
    }
    this.fire.material.setVector3('rayRight', view.rayRight);
    this.fire.material.setVector3('rayUp', view.rayUp);
    this.fire.material.setVector3('forward', view.forward);
    this.embers.material.setFloat('pixel', view.pixel);
  }

  dispose(): void {
    this.fire.mesh.dispose();
    this.fire.material.dispose();
    this.embers.quads.dispose();
    this.embers.material.dispose();
    this.volume.dispose();
  }

  /** The wave outshines the star; behind a rock only its reflection arrives. */
  private light(focus: Vector3, isActive: boolean): void {
    const { shelter, storm } = this;
    let near = 0;
    if (isActive) {
      focus.subtractToRef(storm.center, toFocus);
      const depth = stormFront(storm, this.progress) - Vector3.Dot(toFocus, storm.direction);
      // Seen coming from afar, gone soon after it passed.
      const x = depth / storm.thickness;
      near = x < 0 ? Math.exp(x * 0.55) : Math.exp(-Math.max(x - 1, 0) * 0.9);
      near *= this.strength;
    }
    shelter.sun = 1 + near * 0.9 + this.heat * 1.4;
    shelter.glow.set(0.5 * near, 0.17 * near, 0.045 * near);
    shelter.glow.scaleInPlace(0.35 + this.heat);
  }
}

const toFocus = new Vector3();
