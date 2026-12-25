import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';

import { InstancedQuads } from '@/vfx/InstancedQuads';

import { ViewState } from '../ViewState';

const vertexSource = `
precision highp float;
attribute vec3 position;
/** centre and radius */
attribute vec4 place;
/** colour, and 0 for a ball of light or 1 for a ring */
attribute vec4 look;
uniform mat4 viewProjection;
uniform vec3 right;
uniform vec3 up;
uniform vec3 eye;
varying vec2 vUv;
varying vec4 vLook;
void main() {
  vUv = position.xy;
  // Right in front of the camera a ball of light would only blind.
  float far = length(place.xyz - eye) / max(place.w, 0.01);
  vLook = vec4(look.rgb * mix(smoothstep(1.2, 6.0, far), 1.0, look.w), look.w);
  vec3 p = place.xyz + (right * position.x + up * position.y) * place.w;
  gl_Position = place.w > 0.0 ? viewProjection * vec4(p, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
}`;

const fragmentSource = `
precision highp float;
uniform float time;
varying vec2 vUv;
varying vec4 vLook;
void main() {
  float d = length(vUv);
  if (d > 1.0) discard;
  float ball = pow(1.0 - d, 2.6) * 1.1 + pow(max(1.0 - d * 2.6, 0.0), 2.0) * 2.4;
  // Four arcs that turn slowly, so the ring reads as a tool and not as a thing.
  float px = fwidth(d);
  float line = smoothstep(0.018 + px, 0.006, abs(d - 0.96));
  float turn = atan(vUv.y, vUv.x) / 1.5707963 + time * 0.12;
  float arcs = smoothstep(0.08, 0.12, abs(fract(turn) - 0.5));
  float ring = line * arcs + 0.05 * smoothstep(0.7, 1.0, d) * step(d, 0.96);
  gl_FragColor = vec4(vLook.rgb * mix(ball, ring * 1.6, vLook.w), 1.0);
}`;

/** Soft balls of light and thin rings that face the camera. Filled anew every frame. */
export class MarkLights {
  private readonly view = new ViewState();
  private readonly material: ShaderMaterial;
  private readonly quads: InstancedQuads<'place' | 'look'>;
  private count = 0;

  constructor(
    private readonly scene: Scene,
    capacity: number,
  ) {
    this.material = new ShaderMaterial(
      'markLights',
      scene,
      { vertexSource, fragmentSource },
      {
        attributes: ['position', 'place', 'look'],
        uniforms: ['viewProjection', 'eye', 'right', 'up', 'time'],
        needAlphaBlending: true,
      },
    );
    this.material.alphaMode = Constants.ALPHA_ONEONE;
    this.material.backFaceCulling = false;
    this.material.disableDepthWrite = true;
    const layout = { place: 4, look: 4 } as const;
    this.quads = new InstancedQuads('markLights', capacity, layout, this.material, scene);
    this.quads.mesh.alphaIndex = 5100;
  }

  begin(): void {
    this.count = 0;
  }

  add(kind: 'ball' | 'ring', position: Vector3, radius: number, color: Color3, power = 1): void {
    if (this.count >= this.quads.capacity) return;
    const { data, stride } = this.quads;
    const o = this.count * stride;
    position.toArray(data, o);
    data[o + 3] = radius;
    data[o + 4] = color.r * power;
    data[o + 5] = color.g * power;
    data[o + 6] = color.b * power;
    data[o + 7] = kind === 'ring' ? 1 : 0;
    this.count++;
  }

  /** `time` is the time of the simulation. */
  end(time: number): void {
    const { scene, view, material } = this;
    this.quads.upload(this.count);
    const camera = scene.activeCamera;
    if (!camera) return;
    view.read(camera, scene.getEngine());
    material.setVector3('eye', view.eye);
    material.setVector3('right', view.right);
    material.setVector3('up', view.up);
    material.setFloat('time', time);
  }

  dispose(): void {
    this.quads.dispose();
    this.material.dispose();
  }
}
