import { Constants } from '@babylonjs/core/Engines/constants';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';

import { createQuad } from '../quad';
import { ViewState } from '../ViewState';
import { createNoiseVolume } from './noiseVolume';

/** Clouds drawn at once: the nearest ones. */
const SHOWN = 9;

/** What the view needs to know about a cloud of spores. */
export interface SporePuff {
  readonly id: number;
  readonly position: Vector3;
  readonly radius: number;
  /** 0 is gone, 1 is a wall of green. */
  readonly density: number;
}

const vertexSource = `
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

const fragmentSource = `
precision highp float;
precision highp int;
precision highp sampler3D;
uniform vec3 eye;
uniform mat4 viewProjection;
uniform sampler3D volume;
uniform samplerCube skyLight;
/** centre and radius, sorted from near to far */
uniform vec4 clouds[${String(SHOWN)}];
/** random number, density */
uniform vec4 moods[${String(SHOWN)}];
uniform vec3 toSun;
uniform vec3 sunColor;
uniform float time;
varying vec3 vRay;

float random(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

/** Thickness at a place, measured from the centre in radii. A thin cloud is torn to rags first. */
float thickness(vec3 p, vec3 w, float full, out vec4 fine) {
  fine = vec4(0.0);
  vec4 big = textureLod(volume, w, 0.0);
  float shape = 1.0 - length(p);
  float d = shape * 1.5 + (big.r - 0.5) * 1.7 + big.a * 0.35 - 0.12 - (1.0 - full) * 1.25;
  if (d < -0.45) return 0.0;
  fine = textureLod(volume, w * 3.7 + big.rgb * 0.13, 1.0);
  d += (fine.r - 0.5) * 0.7 + (fine.a - 0.35) * 0.35;
  return smoothstep(0.04, 0.6, d) * smoothstep(1.14, 0.92, length(p));
}

void main() {
  vec3 ray = normalize(vRay);
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  vec2 cell = vec2(pixel & 1);
  float jitter = (cell.x * 2.0 + cell.y + random(vec2(pixel >> 1))) * 0.25;
  vec3 light = vec3(0.0);
  float through = 1.0;
  float first = -1.0;
  vec3 sky = textureLod(skyLight, ray, 5.0).rgb;
  for (int i = 0; i < ${String(SHOWN)}; i++) {
    float radius = clouds[i].w;
    if (radius <= 0.0 || through < 0.03) break;
    float outer = radius * 1.14;
    vec3 way = eye - clouds[i].xyz;
    float b = dot(way, ray);
    float h = b * b - dot(way, way) + outer * outer;
    if (h <= 0.0) continue;
    h = sqrt(h);
    float t0 = max(-b - h, 0.0);
    float t1 = -b + h;
    if (t1 <= t0) continue;
    int steps = i < 3 ? 12 : 6;
    float dt = (t1 - t0) / float(steps);
    float seed = moods[i].x;
    vec3 offset = vec3(seed * 7.0, seed * 3.1, time * 0.013);
    for (int k = 0; k < steps; k++) {
      float t = t0 + (float(k) + jitter) * dt;
      vec3 p = (eye + ray * t - clouds[i].xyz) / radius;
      vec3 w = p * 0.4 + offset;
      vec4 fine;
      float d = thickness(p, w, moods[i].y, fine);
      if (d <= 0.004) continue;
      if (first < 0.0) first = t0 + (float(k) + 0.5) * dt;
      // Lit by the sun on one side, and by its own sick glow from within.
      float side = 0.5 + 0.5 * dot(normalize(p + 1e-4), toSun);
      vec3 color = vec3(0.36, 0.4, 0.13) * (sunColor * side * side * 0.5 + sky * 1.2);
      float core = exp(-dot(p, p) * 3.0);
      float beat = 0.8 + 0.2 * sin(time * 1.7 + seed * 40.0);
      color += mix(vec3(0.2, 0.42, 0.05), vec3(0.42, 0.4, 0.06), fine.b) * (0.1 + 0.62 * core) * beat;
      // Grains of light: this is no weather, it is alive.
      color += vec3(0.6, 1.0, 0.3) * pow(fine.g, 7.0) * 5.0 * (0.4 + core);
      float hidden = 1.0 - exp(-d * dt * 3.4 / radius);
      // Thin around the camera, so the ship of the player stays in sight.
      hidden *= smoothstep(14.0, 120.0, t);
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
  // What stands nearer than the first spores is not covered, and never the ship of the player.
  vec4 clip = viewProjection * vec4(eye + ray * max(first, 45.0), 1.0);
  gl_FragDepth = clamp(clip.z / clip.w * 0.5 + 0.5, 0.0, 1.0);
  gl_FragColor = vec4(max(light, 0.0), opaque);
}`;

/** Clouds of living spores that swell, drift and are torn apart by explosions. */
export class SporeCloudView {
  private readonly view = new ViewState();
  private readonly volume: BaseTexture;
  private readonly material: ShaderMaterial;
  private readonly mesh: Mesh;
  private readonly order: { puff: SporePuff; distance: number }[] = [];
  private readonly places = new Array<number>(SHOWN * 4).fill(0);
  private readonly moods = new Array<number>(SHOWN * 4).fill(0);

  constructor(
    private readonly scene: Scene,
    sun: { direction: Vector3; color: Color3 },
    skyLight: BaseTexture,
  ) {
    this.volume = createNoiseVolume(scene);
    this.material = new ShaderMaterial(
      'sporeClouds',
      scene,
      { vertexSource, fragmentSource },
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
          'toSun',
          'sunColor',
          'time',
        ],
        samplers: ['volume', 'skyLight'],
        needAlphaBlending: true,
      },
    );
    const { material } = this;
    material.alphaMode = Constants.ALPHA_PREMULTIPLIED;
    material.backFaceCulling = false;
    material.disableDepthWrite = true;
    material.setTexture('volume', this.volume);
    material.setTexture('skyLight', skyLight);
    material.setVector3('toSun', sun.direction);
    material.setColor3('sunColor', sun.color.scale(0.5));
    this.mesh = createQuad('sporeClouds', material, scene);
    this.mesh.alphaIndex = 4900;
  }

  /** `time` is the time of the simulation. */
  update(puffs: readonly SporePuff[], time: number): void {
    const { scene, view, material, order, places, moods } = this;
    const camera = scene.activeCamera;
    if (!camera) return;
    camera.computeWorldMatrix();
    view.read(camera, scene.getEngine());
    while (order.length > puffs.length) order.pop();
    puffs.forEach((puff, i) => {
      const distance = Vector3.Distance(puff.position, view.eye) - puff.radius;
      const entry = order[i];
      if (entry) {
        entry.puff = puff;
        entry.distance = distance;
      } else order.push({ puff, distance });
    });
    order.sort(byDistance);
    for (let i = 0; i < SHOWN; i++) {
      const puff = order[i]?.puff;
      const o = i * 4;
      if (!puff) {
        places[o + 3] = 0;
        continue;
      }
      puff.position.toArray(places, o);
      places[o + 3] = puff.radius;
      moods[o] = (puff.id * 0.618034) % 1;
      moods[o + 1] = puff.density;
    }
    this.mesh.setEnabled(puffs.length > 0);
    material.setVector3('rayRight', view.rayRight);
    material.setVector3('rayUp', view.rayUp);
    material.setVector3('forward', view.forward);
    material.setVector3('eye', view.eye);
    material.setArray4('clouds', places);
    material.setArray4('moods', moods);
    material.setFloat('time', time);
  }

  dispose(): void {
    this.mesh.dispose();
    this.material.dispose();
    this.volume.dispose();
  }
}

const byDistance = (a: { distance: number }, b: { distance: number }): number =>
  a.distance - b.distance;
