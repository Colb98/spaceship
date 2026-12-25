import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';

import { Rng } from '@/core/Rng';
import { InstancedQuads } from '@/vfx/InstancedQuads';
import type { GravityWell } from '@/world/gen/places/portal';

import { createQuad } from '../quad';
import { SKY_WINDOW_GLSL, SKY_WINDOW_INPUTS } from '../SkyWindow';
import type { SkyWindow } from '../SkyWindow';
import { ViewState } from '../ViewState';
import type { PlaceView } from './PlaceView';

/** The lens is drawn up to this many core radii. */
const LENS = 5;
const STREAKS = 900;

const lensVertex = `
precision highp float;
attribute vec3 position;
uniform mat4 viewProjection;
uniform vec3 eye;
/** centre, radius of the core */
uniform vec4 well;
varying vec3 vWorld;
void main() {
  vec3 look = well.xyz - eye;
  float far = length(look);
  look /= far;
  vec3 right = normalize(cross(abs(look.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), look));
  vec3 up = cross(look, right);
  float size = well.w * ${LENS.toFixed(1)};
  // Nearer than the sphere itself, or its front half would be cut off.
  float lead = min(size * 0.5, far * 0.5);
  vec3 middle = well.xyz - look * lead;
  // Up to the lines of sight that just touch the lens; from inside of it, all around.
  float grow = (far - lead) / sqrt(max(far * far - size * size, size * size * 0.002)) * 1.1;
  vWorld = middle + (right * position.x + up * position.y) * size * grow;
  gl_Position = viewProjection * vec4(vWorld, 1.0);
}`;

const lensFragment = `
precision highp float;
precision highp int;
${SKY_WINDOW_GLSL}
uniform vec3 eye;
uniform vec4 well;
uniform vec3 glowColor;
uniform vec2 state;
varying vec3 vWorld;
void main() {
  vec3 d = normalize(vWorld - eye);
  vec3 to = well.xyz - eye;
  float along = dot(to, d);
  vec3 near = d * along - to;
  // Closest distance of the ray to the centre, in core radii.
  float b = length(near) / well.w;
  if (along < 0.0 || b > ${LENS.toFixed(1)}) discard;
  vec3 out_ = near / max(length(near), 1e-4);
  // Next to the well nothing is bent any more, or a ship passing by would see a seam in the sky.
  float edge = smoothstep(${LENS.toFixed(1)}, ${(LENS * 0.62).toFixed(1)}, b) * smoothstep(0.0, 0.55, along / length(to));
  // Light bends towards the core, so the sky behind it folds over into a ring.
  float bend = 1.35 / max(b - 0.55, 0.12) * edge;
  vec3 bent = normalize(d * cos(bend) - out_ * sin(bend));
  vec3 color = lookInto(eye + d * along, bent);
  // The ring of light at the edge of the core.
  float ring = exp(-abs(b - 1.12) * 17.0);
  float breath = 0.85 + 0.15 * sin(state.x * 1.7);
  color = color * (1.0 + 0.7 * exp(-abs(b - 1.6) * 3.0)) + mix(glowColor, vec3(1.0), 0.45) * ring * 2.6 * breath;
  color += glowColor * 0.22 * exp(-(b - 1.0) * 1.1);
  float dark = smoothstep(0.98, 1.08, b);
  color *= dark;
  float cover = max(edge, 1.0 - dark) * state.y;
  gl_FragColor = vec4(color * cover, cover);
}`;

const streakVertex = `
precision highp float;
attribute vec3 position;
/** two angles of the orbit, phase, speed, each from 0 to 1 */
attribute vec4 seed;
uniform mat4 viewProjection;
uniform vec3 eye;
uniform vec4 well;
uniform float reach;
uniform vec2 state;
uniform float pixel;
/** 1 for a well that pulls, -1 for one that pushes */
uniform float sense;
varying vec2 vUv;
varying float vHeat;
vec3 orbit(float age) {
  // A thick disc that thins towards the core.
  float tilt = (seed.y - 0.5) * 0.55;
  float a = seed.x * 6.2831853;
  vec3 axis = normalize(vec3(0.34 + tilt * cos(a * 3.0), 1.0, 0.18 + tilt * sin(a * 3.0)));
  vec3 u = normalize(cross(axis, vec3(0.31, 0.2, 0.93)));
  vec3 v = cross(axis, u);
  float r = mix(reach * 0.62, well.w * 1.15, pow(age, 0.72));
  // Faster the closer it gets.
  float angle = a + 2.6 * pow(age, 2.0) + 5.5 * pow(age, 7.0);
  return well.xyz + (u * cos(angle) + v * sin(angle)) * r;
}
void main() {
  float age = fract(seed.z + sense * state.x * mix(0.045, 0.1, seed.w));
  vec3 p = orbit(age);
  vec3 ahead = orbit(min(age + 0.006 + 0.007 * age, 1.0));
  vec3 look = p - eye;
  float far = length(look);
  vec3 across = normalize(cross(ahead - p, look) + vec3(1e-5));
  float base = mix(0.1, 0.34, fract(seed.w * 11.3)) * well.w / 40.0;
  float width = max(base, far * pixel * 0.8);
  vec3 q = mix(p, ahead, position.y * 0.5 + 0.5) + across * position.x * width;
  vHeat = smoothstep(0.0, 0.3, age) * smoothstep(1.0, 0.96, age) * (0.2 + 1.1 * age * age) * state.y * base / width;
  vUv = position.xy;
  gl_Position = vHeat > 0.004 ? viewProjection * vec4(q, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
}`;

const streakFragment = `
precision highp float;
uniform vec3 glowColor;
varying vec2 vUv;
varying float vHeat;
void main() {
  float tail = smoothstep(-1.0, 0.8, vUv.y) * smoothstep(1.0, 0.8, vUv.y);
  float d = (1.0 - vUv.x * vUv.x) * tail;
  gl_FragColor = vec4(mix(glowColor, vec3(1.0), 0.35) * d * vHeat * 2.2, 1.0);
}`;

/** A knot of gravity: a dark core that bends the sky around it, with dust falling in. */
export class GravityWellView implements PlaceView {
  /** 0 is invisible, 1 full. */
  strength = 1;
  /** False leaves only the falling dust, for a well in which something else can be seen. */
  hasLens = true;

  private readonly lens: { mesh: Mesh; material: ShaderMaterial };
  private readonly streaks: { quads: InstancedQuads<'seed'>; material: ShaderMaterial };
  private readonly materials: readonly ShaderMaterial[];
  private readonly view = new ViewState();
  private readonly well = [0, 0, 0, 0];
  private readonly state = [0, 1];
  private time = 0;

  constructor(
    private readonly scene: Scene,
    /** Read each frame, so a mission may move it. */
    readonly source: GravityWell,
    window: SkyWindow,
    color: Color3,
  ) {
    const material = new ShaderMaterial(
      'gravityLens',
      scene,
      { vertexSource: lensVertex, fragmentSource: lensFragment },
      {
        attributes: ['position'],
        uniforms: [
          ...SKY_WINDOW_INPUTS.uniforms,
          'viewProjection',
          'eye',
          'well',
          'glowColor',
          'state',
        ],
        samplers: SKY_WINDOW_INPUTS.samplers,
        needAlphaBlending: true,
      },
    );
    material.alphaMode = Constants.ALPHA_PREMULTIPLIED;
    window.bind(material, source.position, 0.0011);
    const mesh = createQuad('gravityLens', material, scene);
    const dust = new ShaderMaterial(
      'gravityStreaks',
      scene,
      { vertexSource: streakVertex, fragmentSource: streakFragment },
      {
        attributes: ['position', 'seed'],
        uniforms: [
          'viewProjection',
          'eye',
          'well',
          'reach',
          'state',
          'pixel',
          'sense',
          'glowColor',
        ],
        needAlphaBlending: true,
      },
    );
    dust.alphaMode = Constants.ALPHA_ONEONE;
    dust.setFloat('reach', source.reach);
    dust.setFloat('sense', source.strength < 0 ? -1 : 1);
    this.materials = [material, dust];
    for (const m of this.materials) {
      m.backFaceCulling = false;
      m.disableDepthWrite = true;
      m.setColor3('glowColor', color);
    }
    const quads = new InstancedQuads('gravityStreaks', STREAKS, { seed: 4 }, dust, scene);
    const rng = new Rng('gravity-streaks');
    for (let i = 0; i < quads.data.length; i++) quads.data[i] = rng.next();
    quads.upload(STREAKS);
    // The dust is drawn over the lens.
    mesh.alphaIndex = 4000;
    quads.mesh.alphaIndex = 4001;
    this.lens = { mesh, material };
    this.streaks = { quads, material: dust };
  }

  update(dt: number, _focus: Vector3): void {
    this.time += dt;
    const { view, scene, well, state, source, lens, streaks } = this;
    const camera = scene.activeCamera;
    const isVisible = this.strength > 0;
    lens.mesh.setEnabled(isVisible && this.hasLens);
    streaks.quads.mesh.setEnabled(isVisible);
    if (!camera || !isVisible) return;
    camera.computeWorldMatrix();
    view.read(camera, scene.getEngine());
    well[0] = source.position.x;
    well[1] = source.position.y;
    well[2] = source.position.z;
    well[3] = source.core;
    state[0] = this.time;
    state[1] = this.strength;
    for (const material of this.materials) {
      material.setArray4('well', well);
      material.setArray2('state', state);
      material.setVector3('eye', view.eye);
    }
    streaks.material.setFloat('pixel', view.pixel);
  }

  dispose(): void {
    this.lens.mesh.dispose();
    this.lens.material.dispose();
    this.streaks.quads.dispose();
    this.streaks.material.dispose();
  }
}
