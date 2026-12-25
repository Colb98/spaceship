import { Constants } from '@babylonjs/core/Engines/constants';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Scene } from '@babylonjs/core/scene';

import type { ProjectileSystem } from '@/gameplay/ProjectileSystem';
import { InstancedQuads } from '@/vfx/InstancedQuads';

export interface ProjectileLook {
  /** Linear light, values above 1 bloom. */
  color: Color3;
  /** Metres. */
  length: number;
  width: number;
}

const DEFAULT_LOOK: ProjectileLook = { color: new Color3(9, 1.6, 7), length: 14, width: 0.5 };

/** Friendly fire is blue or gold, alien fire violet and pink. Red is kept for telegraphs. */
export const PROJECTILE_LOOKS: Readonly<Record<string, ProjectileLook>> = {
  pulseCannon: { color: new Color3(1.1, 5.2, 11), length: 34, width: 0.75 },
  gatlingRail: { color: new Color3(11, 6.6, 1.7), length: 38, width: 0.4 },
  plasmaScatter: { color: new Color3(1.6, 8, 7), length: 12, width: 1.1 },
  riftLance: { color: new Color3(5, 4, 14), length: 140, width: 1.6 },
  homingMissile: { color: new Color3(10, 7, 3.4), length: 7, width: 0.6 },
};

const vertexSource = `
precision highp float;
attribute vec3 position;
attribute vec3 head;
attribute vec3 tail;
attribute vec4 tint;
uniform mat4 viewProjection;
uniform vec3 eye;
varying vec2 vUv;
varying vec3 vColor;
varying float vRatio;
void main() {
  vec3 along = head - tail;
  float len = max(length(along), 1e-4);
  along /= len;
  vec3 middle = mix(tail, head, position.y * 0.5 + 0.5);
  vec3 side = normalize(cross(along, eye - middle) + vec3(1e-6));
  // Never thinner than a pixel or so, or distant shots flicker.
  float width = max(tint.w, distance(eye, middle) * 0.0011);
  vec3 p = middle + side * position.x * width + along * position.y * width;
  gl_Position = viewProjection * vec4(p, 1.0);
  vUv = position.xy;
  vRatio = width / (len + 2.0 * width);
  vColor = tint.rgb * (tint.w / width);
}`;

const fragmentSource = `
precision highp float;
varying vec2 vUv;
varying vec3 vColor;
varying float vRatio;
void main() {
  // Capsule distance: the ends are round however long the streak is.
  float past = max(abs(vUv.y) - (1.0 - 2.0 * vRatio), 0.0) / (2.0 * vRatio);
  float d = length(vec2(vUv.x, past));
  float core = smoothstep(0.42, 0.0, d);
  float glow = pow(max(1.0 - d, 0.0), 2.6);
  float fade = smoothstep(-1.0, 0.55, vUv.y);
  vec3 color = vColor * glow * 0.55 + (vColor * 0.35 + vec3(dot(vColor, vec3(0.33)))) * core;
  gl_FragColor = vec4(color * fade, 1.0);
}`;

/** Draws every shot as a glowing streak along its path, all in one draw call. */
export class ProjectileView {
  private readonly material: ShaderMaterial;
  private readonly quads: InstancedQuads<'head' | 'tail' | 'tint'>;

  constructor(
    private readonly projectiles: ProjectileSystem,
    private readonly scene: Scene,
  ) {
    this.material = new ShaderMaterial(
      'projectiles',
      scene,
      { vertexSource, fragmentSource },
      {
        attributes: ['position', 'head', 'tail', 'tint'],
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
      { head: 3, tail: 3, tint: 4 },
      this.material,
      scene,
    );
  }

  update(blend: number): void {
    const { data, stride } = this.quads;
    let count = 0;
    for (const shot of this.projectiles.pool) {
      if (!shot.isActive) continue;
      const look = PROJECTILE_LOOKS[shot.weapon.id] ?? DEFAULT_LOOK;
      Vector3.LerpToRef(shot.previousPosition, shot.position, blend, head);
      const speed = shot.velocity.length();
      // Grow out of the muzzle instead of popping in at full length behind it.
      const length = Math.min(look.length, speed * shot.age);
      const s = length / Math.max(speed, 1e-6);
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
      count++;
    }
    this.quads.upload(count);
    const eye = this.scene.activeCamera?.globalPosition;
    if (eye) this.material.setVector3('eye', eye);
  }

  dispose(): void {
    this.quads.dispose();
    this.material.dispose();
  }
}

const head = new Vector3();
