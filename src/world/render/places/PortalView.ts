import { Constants } from '@babylonjs/core/Engines/constants';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import type { InstancedMesh } from '@babylonjs/core/Meshes/instancedMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';

import { Rng } from '@/core/Rng';
import { InstancedQuads } from '@/vfx/InstancedQuads';
import { HULL_STATE_KIND, HullMaterial } from '@/view/materials/HullMaterial';
import { HullTextures } from '@/view/materials/HullTextures';
import { RING_THICKNESS, turnBetween } from '@/world/gen/places/portal';
import type { PortalPair, PortalRing } from '@/world/gen/places/portal';

import { createQuad } from '../quad';
import { SKY_WINDOW_GLSL, SKY_WINDOW_INPUTS } from '../SkyWindow';
import type { SkyWindow } from '../SkyWindow';
import { ViewState } from '../ViewState';
import { HullMeshBuilder, LIGHT, SURFACE } from './HullMeshBuilder';
import { createNoiseVolume } from './noiseVolume';
import type { PlaceView } from './PlaceView';

/** The rings are built for this radius and scaled. */
export const MODEL_RADIUS = 60;
const SEGMENTS = 36;
const CLAMPS = 6;
const SPARKS = 420;

const discVertex = `
precision highp float;
attribute vec3 position;
uniform mat4 viewProjection;
uniform vec3 center;
uniform vec3 right;
uniform vec3 up;
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = position.xy;
  vWorld = center + right * position.x + up * position.y;
  gl_Position = viewProjection * vec4(vWorld, 1.0);
}`;

const discFragment = `
precision highp float;
precision highp int;
precision highp sampler3D;
${SKY_WINDOW_GLSL}
uniform vec3 eye;
uniform vec3 center;
uniform vec3 right;
uniform vec3 up;
uniform vec3 exit;
/** Rows of the rotation to the other side. */
uniform vec3 turnX;
uniform vec3 turnY;
uniform vec3 turnZ;
uniform vec3 glowColor;
/** time, how far the ring is open, surge after a passage */
uniform vec3 state;
uniform sampler3D volume;
varying vec2 vUv;
varying vec3 vWorld;

vec3 turned(vec3 v) {
  return vec3(dot(turnX, v), dot(turnY, v), dot(turnZ, v));
}

void main() {
  float r = length(vUv);
  if (r > 1.02) discard;
  float time = state.x;
  vec2 way = vUv / max(r, 1e-3);
  vec4 slow = texture(volume, vec3(vUv * 0.45, time * 0.035));
  vec4 quick = texture(volume, vec3(vUv * 1.15 + slow.rg * 0.25, time * 0.09 + 0.4));

  // The surface grows from the rim to the middle; its edge is torn.
  float front = 1.0 - state.y * 1.25 + (quick.r - 0.5) * 0.35 * step(state.y, 0.999);
  if (r < front) discard;
  float tear = exp(-(r - front) * 16.0) * (1.0 - smoothstep(0.92, 1.0, state.y));

  // Space bends towards the rim like the edge of a lens, and ripples a little everywhere.
  float rim = smoothstep(0.5, 1.0, r);
  float ring = sin(r * 26.0 - time * 7.0) * exp(-r * 1.2) * state.z;
  vec2 push = way * (rim * rim * 0.62 + ring * 0.12) + (quick.rb - 0.5) * (0.005 + 0.2 * rim * rim + 0.1 * state.z);
  vec3 u = normalize(right);
  vec3 v = normalize(up);
  vec3 ray = normalize(vWorld - eye);
  vec3 origin = exit + turned(vWorld - center);
  vec3 d = turned(normalize(ray + u * push.x + v * push.y));
  vec3 color = lookInto(origin, d);
  // Colours part where the light bends most.
  vec2 part = way * rim * 0.06;
  vec3 outer = textureLod(windowSky, turned(normalize(ray + u * (push.x + part.x) + v * (push.y + part.y))), 0.0).rgb;
  vec3 inner = textureLod(windowSky, turned(normalize(ray + u * (push.x - part.x) + v * (push.y - part.y))), 0.0).rgb;
  vec3 middle = textureLod(windowSky, d, 0.0).rgb;
  color += vec3(outer.r - middle.r, 0.0, inner.b - middle.b) * 0.9;

  // Threads of energy that run from the rim inwards.
  float angle = atan(vUv.y, vUv.x);
  vec3 p = vec3(cos(angle), sin(angle), 0.0) * 0.62 + vec3(0.0, 0.0, r * 0.55 + time * 0.12);
  float threads = texture(volume, p + slow.rgb * 0.08).g;
  float fine = texture(volume, p * 2.7 + quick.rgb * 0.1).g;
  float plasma = smoothstep(0.35, 0.95, threads + fine * 0.35) * smoothstep(0.76, 1.0, r);
  float halo = pow(r, 17.0);
  vec3 white = mix(glowColor, vec3(1.0), 0.45);
  color *= 1.0 - 0.55 * halo;
  color += glowColor * (plasma * 1.2 + halo * 0.7) + white * (pow(r, 42.0) * 2.4 + plasma * plasma * halo * 2.0);
  color += white * tear * 3.2 + glowColor * state.z * (0.25 + 1.4 * max(ring, 0.0));
  // A film on the surface, seen at a flat angle.
  float flat_ = 1.0 - abs(dot(ray, normalize(cross(u, v))));
  color += glowColor * pow(flat_, 4.0) * 0.35;
  gl_FragColor = vec4(color, 1.0);
}`;

const sparkVertex = `
precision highp float;
attribute vec3 position;
/** turn, distance along the axis, speed, size, each from 0 to 1 */
attribute vec4 seed;
uniform mat4 viewProjection;
uniform vec3 eye;
uniform vec3 center;
uniform vec3 right;
uniform vec3 up;
uniform vec3 state;
uniform float pixel;
varying vec2 vUv;
varying float vHeat;
vec3 path(float age, float angle, float side) {
  // Dust spirals along the ring and falls into the opening from both sides.
  vec3 axis = normalize(cross(right, up)) * length(right);
  float a = angle + age * age * 3.4;
  float r = mix(1.75, 0.97, smoothstep(0.0, 0.85, age));
  return center + (right * cos(a) + up * sin(a)) * r + axis * side * (1.0 - age) * (1.0 - age) * 0.8;
}
void main() {
  float age = fract(seed.y + state.x * mix(0.1, 0.24, seed.z));
  float side = seed.w > 0.5 ? 1.0 : -1.0;
  float angle = seed.x * 6.2831853;
  vec3 p = path(age, angle, side);
  vec3 ahead = path(min(age + 0.03 + 0.03 * age, 1.0), angle, side);
  vec3 along = ahead - p;
  vec3 look = p - eye;
  float far = length(look);
  vec3 across = normalize(cross(along, look) + vec3(1e-5));
  float base = mix(0.12, 0.42, fract(seed.w * 13.7)) * length(right) / 60.0;
  float width = max(base, far * pixel * 0.8);
  vec3 q = mix(p, ahead, position.y * 0.5 + 0.5) + across * position.x * width;
  vHeat = smoothstep(0.0, 0.25, age) * smoothstep(1.0, 0.93, age) * state.y * base / width;
  vUv = position.xy;
  gl_Position = vHeat > 0.004 ? viewProjection * vec4(q, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
}`;

const sparkFragment = `
precision highp float;
uniform vec3 glowColor;
varying vec2 vUv;
varying float vHeat;
void main() {
  float tail = smoothstep(-1.0, 0.7, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
  float d = (1.0 - vUv.x * vUv.x) * tail;
  gl_FragColor = vec4(mix(glowColor, vec3(1.0), 0.5 * tail) * d * vHeat * 3.4, 1.0);
}`;

interface Gate {
  ring: PortalRing;
  other: PortalRing;
  body: InstancedMesh;
  disc: { mesh: Mesh; material: ShaderMaterial };
  sparks: { quads: InstancedQuads<'seed'>; material: ShaderMaterial };
  /** Per-instance data of the ring; z is the strength of its lights. */
  hull: Vector4;
  state: Vector3;
  surge: number;
}

export interface PortalLook {
  /** Light of the energy. Red belongs to the telegraphs. */
  color: Color3;
  /** Textures of the model library. Without them the view loads its own. */
  textures?: HullTextures;
}

/** Two rings of old metal. Each shows the sky on the other side, bent at the rim. */
export class PortalView implements PlaceView {
  /** 0 is an empty ring, 1 an open portal. */
  openness = 1;

  private readonly gates: Gate[];
  private readonly model: { mesh: Mesh; material: HullMaterial };
  private readonly volume: BaseTexture;
  private readonly textures: HullTextures;
  private readonly ownsTextures: boolean;
  private readonly view = new ViewState();
  private time = 0;

  constructor(
    private readonly scene: Scene,
    readonly pair: PortalPair,
    window: SkyWindow,
    { color, textures }: PortalLook,
  ) {
    this.textures = textures ?? new HullTextures(scene);
    this.ownsTextures = !textures;
    this.volume = createNoiseVolume(scene);
    this.model = createPortalRing(scene, this.textures, color);
    const { a, b } = pair;
    this.gates = [this.buildGate(a, b, window, color), this.buildGate(b, a, window, color)];
    this.model.mesh.isVisible = false;
  }

  /** A wave runs over both surfaces, for the moment in which a ship passes. */
  ripple(): void {
    for (const gate of this.gates) gate.surge = 1;
  }

  update(dt: number, _focus: Vector3): void {
    this.time += dt;
    const { view, scene, model } = this;
    const camera = scene.activeCamera;
    if (!camera) return;
    camera.computeWorldMatrix();
    view.read(camera, scene.getEngine());
    model.material.time = this.time;
    for (const gate of this.gates) {
      gate.surge *= Math.exp(-dt * 2.2);
      gate.state.set(this.time, this.openness, gate.surge);
      gate.disc.mesh.setEnabled(this.openness > 0.01);
      gate.disc.material.setVector3('eye', view.eye);
      gate.sparks.quads.mesh.setEnabled(this.openness > 0.01);
      gate.sparks.material.setVector3('eye', view.eye);
      gate.sparks.material.setFloat('pixel', view.pixel);
      // The emitters glow faintly while the ring sleeps.
      gate.hull.z = 0.12 + 0.88 * this.openness;
    }
  }

  dispose(): void {
    for (const { body, disc, sparks } of this.gates) {
      body.dispose();
      disc.mesh.dispose();
      disc.material.dispose();
      sparks.quads.dispose();
      sparks.material.dispose();
    }
    this.model.mesh.dispose();
    this.model.material.dispose();
    this.volume.dispose();
    if (this.ownsTextures) this.textures.dispose();
  }

  private buildGate(ring: PortalRing, other: PortalRing, window: SkyWindow, color: Color3): Gate {
    const { scene, volume } = this;
    const right = Vector3.Right().applyRotationQuaternion(ring.rotation).scale(ring.radius);
    const up = Vector3.Up().applyRotationQuaternion(ring.rotation).scale(ring.radius);
    const state = new Vector3();
    const material = new ShaderMaterial(
      'portalDisc',
      scene,
      { vertexSource: discVertex, fragmentSource: discFragment },
      {
        attributes: ['position'],
        uniforms: [
          ...SKY_WINDOW_INPUTS.uniforms,
          'viewProjection',
          'eye',
          'center',
          'right',
          'up',
          'exit',
          'turnX',
          'turnY',
          'turnZ',
          'glowColor',
          'state',
        ],
        samplers: [...SKY_WINDOW_INPUTS.samplers, 'volume'],
      },
    );
    const turn = turnBetween(ring, other);
    // Columns of the rotation are where the axes go; the shader wants its rows.
    const x = Vector3.Right().applyRotationQuaternion(turn);
    const y = Vector3.Up().applyRotationQuaternion(turn);
    const z = Vector3.Forward().applyRotationQuaternion(turn);
    material.setVector3('turnX', new Vector3(x.x, y.x, z.x));
    material.setVector3('turnY', new Vector3(x.y, y.y, z.y));
    material.setVector3('turnZ', new Vector3(x.z, y.z, z.z));
    material.setVector3('exit', other.position);
    material.setTexture('volume', volume);
    window.bind(material, other.position, 0.0011);
    material.backFaceCulling = false;

    const spark = new ShaderMaterial(
      'portalSparks',
      scene,
      { vertexSource: sparkVertex, fragmentSource: sparkFragment },
      {
        attributes: ['position', 'seed'],
        uniforms: ['viewProjection', 'eye', 'center', 'right', 'up', 'state', 'pixel', 'glowColor'],
        needAlphaBlending: true,
      },
    );
    spark.alphaMode = Constants.ALPHA_ONEONE;
    spark.disableDepthWrite = true;
    spark.backFaceCulling = false;
    for (const m of [material, spark]) {
      m.setVector3('center', ring.position);
      m.setVector3('right', right);
      m.setVector3('up', up);
      m.setColor3('glowColor', color);
      m.setVector3('state', state);
    }
    const quads = new InstancedQuads('portalSparks', SPARKS, { seed: 4 }, spark, scene);
    const rng = new Rng('portal-sparks');
    for (let i = 0; i < quads.data.length; i++) quads.data[i] = rng.next();
    quads.upload(SPARKS);

    const body = this.model.mesh.createInstance('portalRing');
    const hull = new Vector4(0, 0.5, 1, 1);
    body.instancedBuffers[HULL_STATE_KIND] = hull;
    body.position.copyFrom(ring.position);
    body.rotationQuaternion = ring.rotation.clone();
    body.scaling.setAll(ring.radius / MODEL_RADIUS);
    body.isPickable = false;
    return {
      ring,
      other,
      body,
      disc: { mesh: createQuad('portalDisc', material, scene), material },
      sparks: { quads, material: spark },
      hull,
      state,
      surge: 0,
    };
  }
}

/**
 * A ring of old alien metal, built for a radius of 60: scale instances of the mesh. Each of them
 * carries `HULL_STATE_KIND`; its third number is the strength of the lights.
 */
export function createPortalRing(
  scene: Scene,
  textures: HullTextures,
  color: Color3,
): { mesh: Mesh; material: HullMaterial } {
  const material = new HullMaterial('portalRing', scene, textures, {
    ...PAINT,
    strip: color,
    stripIntensity: 9,
    lamp: color,
    lampIntensity: 5,
  });
  const builder = new HullMeshBuilder();
  const thick = MODEL_RADIUS * RING_THICKNESS;
  const rng = new Rng('portal-ring');
  const frameAt = (angle: number): { u: Vector3; v: Vector3; n: Vector3 } => ({
    u: new Vector3(-Math.sin(angle), Math.cos(angle), 0),
    v: new Vector3(Math.cos(angle), Math.sin(angle), 0),
    n: new Vector3(0, 0, 1),
  });
  const step = (2 * Math.PI) / SEGMENTS;
  for (let i = 0; i < SEGMENTS; i++) {
    const angle = (i + 0.5) * step;
    const frame = frameAt(angle);
    const out = (r: number, z = 0): Vector3 => frame.v.scale(r).addInPlace(frame.n.scale(z));
    const isRaised = i % 3 === 1;
    const long = Math.tan(step / 2);
    // Core, then armour on the front, the back and the outside, then the emitters inside.
    const core = MODEL_RADIUS + thick * 0.5;
    builder.box(out(core), frame, new Vector3(long * (core + 4), thick * 0.38, 5.4), 0.4, {
      code: SURFACE.machinery,
      tone: 4,
      open: 0.55,
    });
    const plate = MODEL_RADIUS + thick * 0.56;
    for (const side of [-1, 1]) {
      const face = { u: frame.u.scale(side), v: frame.v, n: frame.n.scale(side) };
      const tone = 5 + rng.int(0, 4);
      builder.plate(
        out(plate, side * 5.2),
        face,
        long * plate * 0.94,
        thick * (isRaised ? 0.44 : 0.36),
        isRaised ? 2 : 1.2,
        0.35,
        { code: isRaised ? SURFACE.secondary : SURFACE.primary, tone },
      );
      if (isRaised) {
        builder.box(
          out(MODEL_RADIUS + thick * 0.56, side * 7.35),
          face,
          new Vector3(0.35, thick * 0.3, 0.16),
          0,
          { code: LIGHT.lamp, light: 0.8 },
        );
      }
    }
    const back = MODEL_RADIUS + thick * 0.9;
    const outside = { u: frame.u, v: frame.n, n: frame.v };
    builder.plate(out(back), outside, long * back * 0.95, 4.6, 1.3, 0.35, {
      code: SURFACE.primary,
      tone: 6 + rng.int(0, 3),
    });
    const lip = MODEL_RADIUS + 0.7;
    const inward = { u: frame.u.negate(), v: frame.n, n: frame.v.negate() };
    for (const side of [-1, 1]) {
      builder.box(out(lip + 0.6, side * 3.4), inward, new Vector3(long * lip * 0.97, 0.5, 0.7), 0, {
        code: LIGHT.strip,
        light: 1,
      });
    }
  }
  for (let i = 0; i < CLAMPS; i++) addClamp(builder, frameAt((i / CLAMPS) * 2 * Math.PI));
  for (const [r, z, size] of [
    [MODEL_RADIUS + thick * 1.12, 3.4, 0.7],
    [MODEL_RADIUS + thick * 1.12, -3.4, 0.7],
    [MODEL_RADIUS + thick * 1.18, 0, 0.45],
  ] as const) {
    const points = Array.from({ length: 97 }, (_, i) => {
      const angle = (i / 96) * 2 * Math.PI;
      return new Vector3(Math.cos(angle) * r, Math.sin(angle) * r, z);
    });
    builder.tube(points, size, 7, { code: SURFACE.metal, tone: 6, open: 0.8 });
  }
  const mesh = builder.build('portalRing', scene);
  mesh.material = material;
  mesh.isPickable = false;
  mesh.registerInstancedBuffer(HULL_STATE_KIND, 4);
  mesh.instancedBuffers[HULL_STATE_KIND] = new Vector4(0, 0, 1, 1);
  return { mesh, material };
}

/** A claw that holds the ring, with a fin that points away from it. */
function addClamp(builder: HullMeshBuilder, frame: { u: Vector3; v: Vector3; n: Vector3 }): void {
  const thick = MODEL_RADIUS * RING_THICKNESS;
  const out = (r: number, z = 0, s = 0): Vector3 =>
    frame.v.scale(r).addInPlace(frame.n.scale(z)).addInPlace(frame.u.scale(s));
  const middle = MODEL_RADIUS + thick * 0.62;
  builder.box(out(middle), frame, new Vector3(5.4, thick * 0.58, 9.4), 0.7, {
    code: SURFACE.secondary,
    tone: 7,
  });
  for (const s of [-1, 1]) {
    builder.box(out(middle + 1, 0, s * 6.4), frame, new Vector3(0.9, thick * 0.42, 8), 0.3, {
      code: SURFACE.accent,
      tone: 8,
    });
    builder.box(out(middle, s * 9.6), frame, new Vector3(1.1, thick * 0.4, 0.3), 0, {
      code: LIGHT.strip,
      light: 1,
    });
    // The fin: two blades with a gap for a line of light.
    const root = MODEL_RADIUS + thick * 1.2;
    const blade = { u: frame.v, v: frame.n, n: frame.u.scale(s) };
    builder.box(out(root + 9, 0, s * 1.7), blade, new Vector3(10, 4.4, 0.7), 0.3, {
      code: SURFACE.primary,
      tone: 7,
    });
    builder.box(out(root + 20, 0, s * 1.4), blade, new Vector3(4, 2.2, 0.5), 0.2, {
      code: SURFACE.metal,
      tone: 7,
    });
  }
  builder.box(out(MODEL_RADIUS + thick * 1.2 + 9), frame, new Vector3(0.7, 9.4, 3.2), 0, {
    code: LIGHT.strip,
    light: 0.8,
  });
}

const PAINT = {
  // Old brass: the default accent is close to the red of the warnings.
  accent: new Color3(0.42, 0.25, 0.09),
  detailScale: 3,
  wear: 0.55,
  grime: 0.55,
};
