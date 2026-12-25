import { Constants } from '@babylonjs/core/Engines/constants';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';

import { STEP_SECONDS } from '@/core/FixedLoop';
import type { Projectile, ProjectileSystem } from '@/gameplay/ProjectileSystem';
import { MATH_GLSL } from '@/vfx/glsl';
import { InstancedQuads } from '@/vfx/InstancedQuads';

/** How a shot is drawn. The numbers are used by the shader. */
export const ProjectileStyle = {
  /** Glowing streak with a hot front. */
  Bolt: 0,
  /** Churning ball of plasma with a short tail. */
  Ball: 1,
  /** Solid body with a flame. */
  Missile: 2,
  /** Long beam wrapped in a spiral. */
  Lance: 3,
} as const;
export type ProjectileStyle = (typeof ProjectileStyle)[keyof typeof ProjectileStyle];

export interface ProjectileLook {
  /** Linear light, values above 1 bloom. */
  color: Color3;
  /** Metres. */
  length: number;
  width: number;
  /** Default: a bolt. */
  style?: ProjectileStyle;
}

/** Friendly fire is blue or gold, alien fire violet and pink. Red is kept for telegraphs. */
export const PROJECTILE_LOOKS: Readonly<Record<string, ProjectileLook>> = {
  pulseCannon: { color: new Color3(1, 4.6, 11), length: 34, width: 0.62 },
  gatlingRail: { color: new Color3(11, 6, 1.5), length: 40, width: 0.3 },
  plasmaScatter: {
    color: new Color3(0.8, 7, 5.6),
    length: 9,
    width: 0.95,
    style: ProjectileStyle.Ball,
  },
  riftLance: {
    color: new Color3(4.6, 3, 14),
    length: 150,
    width: 1.9,
    style: ProjectileStyle.Lance,
  },
  homingMissile: {
    color: new Color3(12, 7, 2.8),
    length: 6,
    width: 0.75,
    style: ProjectileStyle.Missile,
  },
};

const ALIEN_BOLT: ProjectileLook = { color: new Color3(9, 1.7, 7.4), length: 18, width: 0.6 };
const ALIEN_BALL: ProjectileLook = {
  color: new Color3(7, 1.5, 9),
  length: 7,
  width: 1.7,
  style: ProjectileStyle.Ball,
};
const ALIEN_LANCE: ProjectileLook = {
  color: new Color3(10, 2.2, 9),
  length: 110,
  width: 1.8,
  style: ProjectileStyle.Lance,
};
const ALIEN_MISSILE: ProjectileLook = {
  color: new Color3(9, 2.6, 8),
  length: 6,
  width: 0.85,
  style: ProjectileStyle.Missile,
};

/** Slower than this, a shot is a floating ball rather than a bolt. */
const BALL_SPEED = 330;
const LANCE_SPEED = 2400;
const MISSILE_CAPACITY = 64;

const vertexSource = `
precision highp float;
attribute vec3 position;
attribute vec3 head;
attribute vec3 tail;
attribute vec4 tint;
attribute vec2 style;
uniform mat4 viewProjection;
uniform vec3 eye;
varying vec2 vUv;
varying vec3 vColor;
varying float vRatio;
varying float vMetres;
varying vec2 vStyle;
void main() {
  vec3 along = head - tail;
  float len = max(length(along), 1e-4);
  along /= len;
  vec3 middle = mix(tail, head, position.y * 0.5 + 0.5);
  vec3 toEye = eye - middle;
  vec3 side = normalize(cross(along, toEye) + vec3(1e-6));
  float far = length(toEye);
  // Never thinner than a pixel or so, or distant shots flicker.
  float width = max(tint.w * 2.0, far * 0.0014);
  // The round ends lie in the plane of the picture: shots that come straight at the camera or
  // fly away from it are discs of light, not slivers.
  vec3 forward = toEye / far;
  vec3 up = along - forward * dot(along, forward);
  float across = length(up);
  up = across > 1e-3 ? up / across : cross(forward, side);
  vec3 p = middle + side * position.x * width + up * position.y * width;
  gl_Position = viewProjection * vec4(p, 1.0);
  vUv = position.xy;
  vRatio = width / (len * across + 2.0 * width);
  vColor = tint.rgb * pow(tint.w * 2.0 / width, 0.7);
  vMetres = (position.y * 0.5 + 0.5) * (len + 2.0 * width) / (tint.w * 2.0);
  vStyle = style;
}`;

const fragmentSource = `
precision highp float;
${MATH_GLSL}
varying vec2 vUv;
varying vec3 vColor;
varying float vRatio;
varying float vMetres;
varying vec2 vStyle;
void main() {
  // Capsule distance: the ends are round however long the streak is.
  float past = max(abs(vUv.y) - (1.0 - 2.0 * vRatio), 0.0) / (2.0 * vRatio);
  float d = length(vec2(vUv.x, past));
  if (d >= 1.0) discard;
  float along = vUv.y * 0.5 + 0.5;
  float white = dot(vColor, vec3(0.33));
  vec3 color;
  if (vStyle.x < 0.5) {
    // Thin at the back, full at the front, with energy running through.
    float taper = mix(0.3, 1.0, smoothstep(0.0, 0.75, along));
    float q = d / taper;
    float core = exp(-q * q * 26.0);
    float body = exp(-q * q * 7.0);
    float glow = pow(1.0 - d, 3.0);
    float run = 0.8 + 0.35 * noise2(vec2(vMetres * 0.9 - vStyle.y * 70.0, vStyle.y));
    float fade = smoothstep(0.0, 0.7, along);
    color = (vColor * (body * 0.55 + glow * 0.16) + (vColor * 0.25 + white * 1.1) * core) * run * fade;
  } else if (vStyle.x < 1.5) {
    float front = 1.0 - vRatio;
    vec2 p = vec2(vUv.x, (along - front) / vRatio);
    float r = length(p);
    float a = atan(p.y, p.x);
    float churn = noise2(vec2(a * 1.4 + vStyle.y * 9.0, r * 5.0 - vStyle.y * 11.0)) * 0.6
      + noise2(p * 7.0 + vStyle.y * 17.0) * 0.4;
    float ball = smoothstep(0.62, 0.3, r + (churn - 0.5) * 0.34);
    float heart = exp(-r * r * 16.0);
    float halo = pow(max(1.0 - r, 0.0), 2.4) * 0.35;
    float wake = pow(1.0 - d, 2.4) * smoothstep(0.0, front, along)
      * smoothstep(1.0, front * 0.9, along) * 0.22;
    color = vColor * (ball * (0.1 + 0.6 * churn * churn) + halo * 0.7 + wake) + white * heart * 0.5;
  } else if (vStyle.x < 2.5) {
    // Flame behind the solid body.
    float lick = 0.7 + 0.5 * noise2(vec2(vUv.x * 3.0, vMetres * 2.0 + vStyle.y * 50.0));
    float flame = exp(-vUv.x * vUv.x * 14.0 / max(along, 0.05)) * smoothstep(0.0, 0.7, along);
    float nozzle = exp(-pow((along - 0.69) / max(vRatio, 0.05), 2.0) * 22.0 - vUv.x * vUv.x * 30.0);
    color = vColor * flame * lick * 0.5 * smoothstep(1.0, 0.7, along)
      + (vColor * 0.4 + white * 0.8) * nozzle;
  } else {
    float fade = smoothstep(0.0, 0.85, along);
    float turn = vMetres * 1.7 - vStyle.y * 40.0;
    float coil = exp(-pow((vUv.x - 0.42 * sin(turn)) * 9.0, 2.0)) * (0.6 + 0.4 * cos(turn))
      + exp(-pow((vUv.x + 0.42 * sin(turn)) * 9.0, 2.0)) * (0.6 - 0.4 * cos(turn));
    float core = exp(-vUv.x * vUv.x * 90.0) * 1.2;
    float glow = pow(1.0 - d, 2.5) * 0.3;
    color = (vColor * (coil * 0.4 + glow) + (vColor * 0.2 + white) * core) * fade * step(past, 0.9);
  }
  gl_FragColor = vec4(color, 1.0);
}`;

const bodyVertex = `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec3 place;
attribute vec3 way;
attribute vec4 tint;
uniform mat4 viewProjection;
uniform vec3 eye;
varying vec3 vNormal;
varying vec3 vToEye;
varying vec3 vLocal;
varying vec4 vTint;
void main() {
  vec3 side = normalize(cross(way, abs(way.y) < 0.95 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
  vec3 up = cross(way, side);
  vec3 p = place + (side * position.x + up * position.y + way * position.z) * tint.w;
  vNormal = side * normal.x + up * normal.y + way * normal.z;
  vToEye = eye - p;
  vLocal = position;
  vTint = tint;
  gl_Position = viewProjection * vec4(p, 1.0);
}`;

const bodyFragment = `
precision highp float;
varying vec3 vNormal;
varying vec3 vToEye;
varying vec3 vLocal;
varying vec4 vTint;
const vec3 SUN = vec3(0.6, 0.35, -0.7);
void main() {
  vec3 n = normalize(vNormal);
  float sun = max(dot(n, normalize(SUN)), 0.0);
  float rim = pow(1.0 - max(dot(n, normalize(vToEye)), 0.0), 3.0);
  vec3 paint = mix(vec3(0.2, 0.21, 0.24), vec3(0.05), step(1.1, vLocal.z));
  // A lit ring tells friend from foe before the colour of the flame does.
  float ring = smoothstep(0.1, 0.05, abs(vLocal.z - 0.55));
  vec3 flame = vTint.rgb * smoothstep(-0.6, -1.6, vLocal.z) * 0.12;
  gl_FragColor = vec4(paint * (sun * 1.8 + 0.12 + rim * 0.4) + vTint.rgb * ring * 0.35 + flame, 1.0);
}`;

/** Draws every shot in one call, plus one for the bodies of missiles. */
export class ProjectileView {
  private readonly material: ShaderMaterial;
  private readonly bodyMaterial: ShaderMaterial;
  private readonly quads: InstancedQuads<'head' | 'tail' | 'tint' | 'style'>;
  /** By place in the pool: portals the shot has flown through, and its age at the last one. */
  private readonly hops: { count: number; age: number }[] = [];
  private readonly bodies: InstancedQuads<'place' | 'way' | 'tint'>;

  constructor(
    private readonly projectiles: ProjectileSystem,
    private readonly scene: Scene,
  ) {
    this.material = new ShaderMaterial(
      'projectiles',
      scene,
      { vertexSource, fragmentSource },
      {
        attributes: ['position', 'head', 'tail', 'tint', 'style'],
        uniforms: ['viewProjection', 'eye'],
        needAlphaBlending: true,
      },
    );
    this.material.alphaMode = Constants.ALPHA_ONEONE;
    this.material.backFaceCulling = false;
    this.material.disableDepthWrite = true;
    this.quads = new InstancedQuads(
      'projectiles',
      projectiles.pool.length,
      { head: 3, tail: 3, tint: 4, style: 2 },
      this.material,
      scene,
    );
    this.bodyMaterial = new ShaderMaterial(
      'missiles',
      scene,
      { vertexSource: bodyVertex, fragmentSource: bodyFragment },
      {
        attributes: ['position', 'normal', 'place', 'way', 'tint'],
        uniforms: ['viewProjection', 'eye'],
        needAlphaBlending: true,
      },
    );
    // Drawn with the transparent things and hidden from the depth map of the effects, which
    // does not know how the shader places the bodies.
    this.bodyMaterial.alphaMode = Constants.ALPHA_DISABLE;
    this.bodyMaterial.disableDepthWrite = true;
    this.bodies = new InstancedQuads(
      'missiles',
      MISSILE_CAPACITY,
      { place: 3, way: 3, tint: 4 },
      this.bodyMaterial,
      scene,
      createMissile(),
    );
    // Bodies first, then the flames over them.
    this.bodies.mesh.alphaIndex = 1;
    this.quads.mesh.alphaIndex = 2;
  }

  update(blend: number): void {
    const { data, stride } = this.quads;
    let count = 0;
    let missiles = 0;
    for (let index = 0; index < this.projectiles.pool.length; index++) {
      const shot = this.projectiles.pool[index];
      if (!shot?.isActive) continue;
      const look = lookOf(shot);
      const style = look.style ?? ProjectileStyle.Bolt;
      Vector3.LerpToRef(shot.previousPosition, shot.position, blend, head);
      const speed = Math.max(shot.velocity.length(), 1e-6);
      if (style === ProjectileStyle.Missile && missiles < MISSILE_CAPACITY) {
        this.addBody(missiles++, shot, speed, look);
      }
      // Grow out of the muzzle instead of popping in at full length behind it. The picture lags
      // the simulation by up to one step, and so does the age that counts here.
      const age = Math.max(0, shot.age - (1 - blend) * STEP_SECONDS);
      const length = Math.min(look.length, speed * Math.max(0, age - this.ageAtHop(index, shot)));
      const s = length / speed;
      const i = count * stride;
      data[i] = head.x;
      data[i + 1] = head.y;
      data[i + 2] = head.z;
      data[i + 3] = head.x - shot.velocity.x * s;
      data[i + 4] = head.y - shot.velocity.y * s;
      data[i + 5] = head.z - shot.velocity.z * s;
      data[i + 6] = look.color.r;
      data[i + 7] = look.color.g;
      data[i + 8] = look.color.b;
      data[i + 9] = look.width;
      data[i + 10] = style;
      data[i + 11] = shot.age + (index % 37) * 0.31;
      count++;
    }
    this.quads.upload(count);
    this.bodies.upload(missiles);
    const eye = this.scene.activeCamera?.globalPosition;
    if (!eye) return;
    this.material.setVector3('eye', eye);
    this.bodyMaterial.setVector3('eye', eye);
  }

  /** Out of a portal the streak starts anew, or it would stick out of the back of the mouth. */
  private ageAtHop(index: number, { hops, age }: Projectile): number {
    const known = (this.hops[index] ??= { count: 0, age: 0 });
    if (hops !== known.count) {
      known.count = hops;
      known.age = hops > 0 ? age : 0;
    }
    // A new shot in the same place of the pool.
    if (known.age > age) known.age = 0;
    return known.age;
  }

  dispose(): void {
    this.quads.dispose();
    this.bodies.dispose();
    this.material.dispose();
    this.bodyMaterial.dispose();
  }

  private addBody(index: number, shot: Projectile, speed: number, look: ProjectileLook): void {
    const { data, stride } = this.bodies;
    const i = index * stride;
    data[i] = head.x;
    data[i + 1] = head.y;
    data[i + 2] = head.z;
    data[i + 3] = shot.velocity.x / speed;
    data[i + 4] = shot.velocity.y / speed;
    data[i + 5] = shot.velocity.z / speed;
    data[i + 6] = look.color.r;
    data[i + 7] = look.color.g;
    data[i + 8] = look.color.b;
    data[i + 9] = look.width * 1.1;
  }
}

/** Alien weapons need no entry of their own: how a shot behaves decides how it looks. */
function lookOf(shot: Projectile): ProjectileLook {
  const { weapon } = shot;
  if (shot.faction === 'player') {
    const own = PROJECTILE_LOOKS[weapon.id];
    if (own) return own;
  }
  if (weapon.blastRadius > 0 && weapon.homing > 0) {
    return shot.faction === 'player' ? MISSILE : ALIEN_MISSILE;
  }
  if (weapon.speed >= LANCE_SPEED) return ALIEN_LANCE;
  return weapon.speed <= BALL_SPEED || weapon.blastRadius > 0 ? ALIEN_BALL : ALIEN_BOLT;
}

/** Body of a missile along +Z, about 3 units long and centred behind its tip. */
function createMissile(): VertexData {
  const sides = 10;
  const rings: readonly (readonly [number, number])[] = [
    [-1.7, 0],
    [-1.7, 0.2],
    [-1.35, 0.26],
    [1.05, 0.26],
    [1.45, 0.17],
    [1.75, 0],
  ];
  const positions: number[] = [];
  const indices: number[] = [];
  for (const [z, radius] of rings) {
    for (let i = 0; i < sides; i++) {
      const angle = (i / sides) * Math.PI * 2;
      positions.push(Math.cos(angle) * radius, Math.sin(angle) * radius, z);
    }
  }
  for (let ring = 0; ring < rings.length - 1; ring++) {
    for (let i = 0; i < sides; i++) {
      const a = ring * sides + i;
      const b = ring * sides + ((i + 1) % sides);
      indices.push(a, b, b + sides, a, b + sides, a + sides);
    }
  }
  for (let fin = 0; fin < 4; fin++) {
    const angle = (fin / 4) * Math.PI * 2;
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    const first = positions.length / 3;
    positions.push(x * 0.24, y * 0.24, -0.7, x * 0.72, y * 0.72, -1.5, x * 0.72, y * 0.72, -1.75);
    positions.push(x * 0.24, y * 0.24, -1.65);
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  return data;
}

const MISSILE: ProjectileLook = {
  color: new Color3(12, 7, 2.8),
  length: 6,
  width: 0.75,
  style: ProjectileStyle.Missile,
};
const head = new Vector3();
