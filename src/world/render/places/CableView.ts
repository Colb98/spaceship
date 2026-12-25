import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';

import { InstancedQuads } from '@/vfx/InstancedQuads';

const SEGMENTS = 18;

const vertexSource = `
precision highp float;
attribute vec3 position;
/** first and last share of this piece */
attribute vec2 piece;
uniform mat4 viewProjection;
uniform vec3 eye;
uniform vec3 from;
uniform vec3 to;
uniform float slack;
varying vec2 vUv;
varying float vShare;
vec3 at(float s) {
  return mix(from, to, s) - vec3(0.0, 4.0 * s * (1.0 - s) * slack, 0.0);
}
void main() {
  float s = mix(piece.x, piece.y, position.y * 0.5 + 0.5);
  vec3 p = at(s);
  vec3 along = at(min(s + 0.02, 1.0)) - at(max(s - 0.02, 0.0));
  vec3 across = normalize(cross(along, p - eye) + vec3(1e-5));
  float far = length(p - eye);
  vUv = position.xy;
  vShare = s;
  gl_Position = viewProjection * vec4(p + across * position.x * max(0.1, far * 0.0011), 1.0);
}`;

const fragmentSource = `
precision highp float;
uniform float time;
varying vec2 vUv;
varying float vShare;
void main() {
  float round_ = sqrt(max(1.0 - vUv.x * vUv.x, 0.0));
  // Twisted steel, with a light that runs along it towards the load.
  float twist = 0.75 + 0.25 * sin(vShare * 260.0 + vUv.x * 2.5);
  float pulse = pow(0.5 + 0.5 * cos((vShare - time * 0.9) * 12.566), 12.0);
  vec3 color = vec3(0.22, 0.24, 0.27) * round_ * twist + vec3(0.3, 0.8, 1.0) * (0.12 + 1.5 * pulse) * round_;
  gl_FragColor = vec4(color, 1.0);
}`;

/** The cable between the ship and what it tows. */
export class CableView {
  private readonly material: ShaderMaterial;
  private readonly quads: InstancedQuads<'piece'>;
  private readonly from = new Vector3();
  private readonly to = new Vector3();

  constructor(private readonly scene: Scene) {
    this.material = new ShaderMaterial(
      'towCable',
      scene,
      { vertexSource, fragmentSource },
      {
        attributes: ['position', 'piece'],
        uniforms: ['viewProjection', 'eye', 'from', 'to', 'slack', 'time'],
      },
    );
    this.material.backFaceCulling = false;
    this.quads = new InstancedQuads('towCable', SEGMENTS, { piece: 2 }, this.material, scene);
    for (let i = 0; i < SEGMENTS; i++) {
      this.quads.data.set([i / SEGMENTS, (i + 1) / SEGMENTS], i * 2);
    }
    this.quads.upload(SEGMENTS);
    this.quads.mesh.setEnabled(false);
  }

  hide(): void {
    this.quads.mesh.setEnabled(false);
  }

  /** `slack` is how many metres the middle hangs through. */
  show(from: Vector3, to: Vector3, slack: number, time: number): void {
    const camera = this.scene.activeCamera;
    if (!camera) return;
    this.quads.mesh.setEnabled(true);
    this.material.setVector3('eye', camera.globalPosition);
    // The material keeps the vectors themselves, and the caller reuses his.
    this.material.setVector3('from', this.from.copyFrom(from));
    this.material.setVector3('to', this.to.copyFrom(to));
    this.material.setFloat('slack', slack);
    this.material.setFloat('time', time);
  }

  dispose(): void {
    this.quads.dispose();
    this.material.dispose();
  }
}
