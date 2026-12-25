import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateSphereVertexData } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { Scene } from '@babylonjs/core/scene';

import { InstancedQuads } from '@/vfx/InstancedQuads';

import { LANTERN_VERTEX } from '../glsl/flesh';
import { createNoiseVolume } from './noiseVolume';

/** A sac of tissue with a fire inside: seen from close by, where a plain glow looks like a lamp. */
const fragmentSource = `
precision highp float;
precision highp sampler3D;
uniform sampler3D volume;
uniform vec3 eye;
uniform vec3 glowColor;
uniform float time;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLocal;
varying float vBeat;
void main() {
  vec3 v = normalize(eye - vWorld);
  vec3 n = normalize(vNormal);
  vec4 big = texture(volume, vLocal * 0.17);
  vec4 middle = texture(volume, vLocal * 0.43 + big.rgb * 0.12);
  vec4 fine = texture(volume, vLocal * 1.5 + middle.rgb * 0.1);
  // Wrinkles catch the light at the edge of the sac.
  vec3 bump = (middle.rgb - 0.5) * 0.9 + (fine.rgb - 0.5) * 0.5;
  n = normalize(n + bump - v * dot(bump, v));
  float facing = max(dot(n, v), 0.0);
  // The fire lies deep: it shows where the skin is thin, and flickers slowly.
  float thin = smoothstep(0.3, 0.75, big.r * 0.6 + middle.r * 0.5);
  float beat = 0.6 + 0.4 * vBeat;
  vec3 color = glowColor * (0.05 + 1.5 * thin * pow(facing, 1.6)) * beat;
  color += mix(glowColor, vec3(1.0, 0.9, 0.65), 0.45) * pow(thin, 3.0) * pow(facing, 5.0) * 2.1 * beat;
  // Dark vessels over it, and a few that carry light.
  float slope = max(length(vec2(dFdx(middle.g), dFdy(middle.g))), 1e-4);
  float vessel = smoothstep(2.4, 0.6, abs(middle.g - 0.5) / slope * 0.5);
  color *= 1.0 - 0.7 * max(vessel, smoothstep(0.62, 0.8, middle.b));
  float spark = smoothstep(0.035, 0.0, abs(big.g - 0.5));
  color += glowColor * spark * (0.35 + 0.9 * vBeat) * facing;
  // Wet skin.
  vec3 skin = mix(vec3(0.16, 0.05, 0.05), vec3(0.32, 0.17, 0.12), middle.r);
  color += skin * (0.2 + 0.5 * facing) * (1.0 - 0.6 * thin);
  color += vec3(0.5, 0.42, 0.34) * pow(facing, 30.0) * (0.25 + fine.r) * 0.5;
  color += vec3(0.42, 0.2, 0.12) * pow(1.0 - facing, 3.0) * 0.45;
  gl_FragColor = vec4(color, 1.0);
}`;

/** Glowing organs that live and die: nodes, knots, growths, hearts. Filled anew every frame. */
export class OrganView {
  private readonly volume: BaseTexture;
  private readonly material: ShaderMaterial;
  private readonly quads: InstancedQuads<'place' | 'look'>;
  private count = 0;

  constructor(
    private readonly scene: Scene,
    capacity: number,
    glow: Color3,
  ) {
    this.volume = createNoiseVolume(scene);
    this.material = new ShaderMaterial(
      'organs',
      scene,
      { vertexSource: LANTERN_VERTEX, fragmentSource },
      {
        attributes: ['position', 'place', 'look'],
        uniforms: ['world', 'viewProjection', 'time', 'eye', 'glowColor'],
        samplers: ['volume'],
      },
    );
    this.material.backFaceCulling = false;
    this.material.setTexture('volume', this.volume);
    this.material.setColor3('glowColor', glow);
    const geometry = CreateSphereVertexData({ segments: 16, diameter: 2 });
    const layout = { place: 4, look: 4 } as const;
    this.quads = new InstancedQuads('organs', capacity, layout, this.material, scene, geometry);
  }

  begin(): void {
    this.count = 0;
  }

  /** `out` points away from the surface the organ sits on. */
  add(position: Vector3, out: Vector3, size: number, phase: number): void {
    if (this.count >= this.quads.capacity || size <= 0.01) return;
    const { data, stride } = this.quads;
    const o = this.count * stride;
    position.toArray(data, o);
    data[o + 3] = size;
    out.toArray(data, o + 4);
    data[o + 7] = phase;
    this.count++;
  }

  /** `time` is the time of the simulation. */
  end(time: number): void {
    this.quads.upload(this.count);
    const camera = this.scene.activeCamera;
    if (camera) this.material.setVector3('eye', camera.globalPosition);
    this.material.setFloat('time', time);
  }

  dispose(): void {
    this.quads.dispose();
    this.material.dispose();
    this.volume.dispose();
  }
}

/** Embers under a skin: far from the green of the lanterns, and from the red of the warnings. */
export const ORGAN_AMBER = new Color3(1, 0.5, 0.12);
export const ORGAN_GREEN = new Color3(0.2, 1, 0.32);
