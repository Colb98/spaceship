import { Constants } from '@babylonjs/core/Engines/constants';
import type { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';

import { InstancedQuads } from '@/vfx/InstancedQuads';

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

/** The solid part of missiles and torpedoes, all in one call. The flame is up to the owner. */
export class MissileBodies {
  private readonly material: ShaderMaterial;
  private readonly bodies: InstancedQuads<'place' | 'way' | 'tint'>;
  private count = 0;

  constructor(
    private readonly scene: Scene,
    private readonly capacity: number,
  ) {
    this.material = new ShaderMaterial(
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
    this.material.alphaMode = Constants.ALPHA_DISABLE;
    this.material.disableDepthWrite = true;
    this.bodies = new InstancedQuads(
      'missiles',
      capacity,
      { place: 3, way: 3, tint: 4 },
      this.material,
      scene,
      createMissile(),
    );
    this.bodies.mesh.alphaIndex = 1;
  }

  begin(): void {
    this.count = 0;
  }

  /** `way` has unit length. The body is about 3.4 times `scale` metres long. */
  add(position: Vector3, way: Vector3, color: Color3, scale: number): void {
    if (this.count >= this.capacity) return;
    const { data, stride } = this.bodies;
    const i = this.count++ * stride;
    data[i] = position.x;
    data[i + 1] = position.y;
    data[i + 2] = position.z;
    data[i + 3] = way.x;
    data[i + 4] = way.y;
    data[i + 5] = way.z;
    data[i + 6] = color.r;
    data[i + 7] = color.g;
    data[i + 8] = color.b;
    data[i + 9] = scale;
  }

  end(): void {
    this.bodies.upload(this.count);
    const eye = this.scene.activeCamera?.globalPosition;
    if (eye) this.material.setVector3('eye', eye);
  }

  /** Draws one body without a trace, so that the shader compiles while loading. */
  warmUp(): void {
    this.bodies.warmUp();
  }

  dispose(): void {
    this.bodies.dispose();
    this.material.dispose();
  }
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
