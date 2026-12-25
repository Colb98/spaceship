import { Constants } from '@babylonjs/core/Engines/constants';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';

import { FRAME_GLSL, MATH_GLSL } from './glsl';
import { InstancedQuads } from './InstancedQuads';
import { EFFECT_GROUP, EFFECT_ORDER } from './VfxFrame';
import type { VfxFrame } from './VfxFrame';

const CAPACITY = 24;
/** Share of the cruise that copies keep: they stay beside the ship and fall back a little. */
const FOLLOW = 0.94;

const vertexSource = `
${FRAME_GLSL}
attribute vec3 position;
attribute vec3 normal;
attribute vec4 rowX;
attribute vec4 rowY;
attribute vec4 rowZ;
attribute vec4 tint;
varying vec3 vNormal;
varying vec3 vToEye;
varying vec3 vLocal;
varying vec4 vTint;
void main() {
  vec4 local = vec4(position, 1.0);
  vec3 p = vec3(dot(rowX, local), dot(rowY, local), dot(rowZ, local));
  vNormal = vec3(dot(rowX.xyz, normal), dot(rowY.xyz, normal), dot(rowZ.xyz, normal));
  vToEye = eye - p;
  vLocal = position;
  vTint = tint;
  gl_Position = viewProjection * vec4(p, 1.0);
}`;

const fragmentSource = `
precision highp float;
${MATH_GLSL}
varying vec3 vNormal;
varying vec3 vToEye;
varying vec3 vLocal;
varying vec4 vTint;
void main() {
  float facing = abs(dot(normalize(vNormal), normalize(vToEye)));
  float rim = pow(1.0 - facing, 2.2);
  // Falls apart into thin slices from nose to tail as it fades.
  float slice = hash1(floor(vLocal.z * 6.0) + 100.0);
  float left = vTint.a;
  float kept = smoothstep(0.0, 0.12, left * 1.3 - slice * 0.6);
  // A copy right in front of the camera would fill the screen with its rims.
  float clear = smoothstep(7.0, 19.0, length(vToEye));
  gl_FragColor = vec4(vTint.rgb * (rim * 0.75 + 0.035) * left * kept * clear, 1.0);
}`;

interface Ghost {
  birth: number;
  life: number;
  readonly matrix: Matrix;
  readonly drift: Vector3;
  readonly color: { r: number; g: number; b: number };
}

/** Fading copies of one ship, left behind where it was: dodges and phasing. */
export class AfterImages {
  private readonly copies: InstancedQuads<'rowX' | 'rowY' | 'rowZ' | 'tint'>;
  private readonly ghosts: Ghost[] = Array.from({ length: CAPACITY }, () => ({
    birth: -1,
    life: 1,
    matrix: new Matrix(),
    drift: new Vector3(),
    color: { r: 1, g: 1, b: 1 },
  }));
  private cursor = 0;
  private until = -1;
  private nextAt = 0;
  private readonly cruise = new Vector3();
  private readonly tint: Color3;

  constructor(
    private readonly frame: VfxFrame,
    readonly root: TransformNode,
    material: ShaderMaterial,
    color: Color3,
  ) {
    this.tint = color.clone();
    this.copies = new InstancedQuads(
      'afterImages',
      CAPACITY,
      { rowX: 4, rowY: 4, rowZ: 4, tint: 4 },
      material,
      frame.scene,
      mergeMeshes(root),
    );
    this.copies.mesh.renderingGroupId = EFFECT_GROUP;
    this.copies.mesh.alphaIndex = EFFECT_ORDER.ghosts;
  }

  static createMaterial(frame: VfxFrame): ShaderMaterial {
    return frame.createMaterial('afterImages', {
      vertexSource,
      fragmentSource,
      attributes: ['position', 'normal', 'rowX', 'rowY', 'rowZ', 'tint'],
      alphaMode: Constants.ALPHA_ONEONE,
    });
  }

  /**
   * Leaves copies behind for the next `seconds`. `cruise` is the velocity without the leap: the
   * copies go on with it, or the camera would fly right through them.
   */
  start(seconds: number, cruise: Vector3): void {
    cruise.scaleToRef(FOLLOW, this.cruise);
    this.until = this.frame.now + seconds;
    this.nextAt = this.frame.now;
  }

  update(): void {
    const { now } = this.frame;
    if (now < this.until && now >= this.nextAt) {
      this.nextAt = now + 0.035;
      const ghost = this.ghosts[this.cursor];
      this.cursor = (this.cursor + 1) % CAPACITY;
      if (ghost) {
        ghost.birth = now;
        ghost.life = 0.34;
        ghost.matrix.copyFrom(this.root.getWorldMatrix());
        ghost.drift.copyFrom(this.cruise);
        ghost.color.r = this.tint.r;
        ghost.color.g = this.tint.g;
        ghost.color.b = this.tint.b;
      }
    }
    const { data, stride } = this.copies;
    let count = 0;
    for (const ghost of this.ghosts) {
      if (ghost.birth < 0) continue;
      const x = (now - ghost.birth) / ghost.life;
      if (x >= 1 || x < 0) {
        ghost.birth = -1;
        continue;
      }
      const { m } = ghost.matrix;
      const i = count++ * stride;
      for (let row = 0; row < 3; row++) {
        for (let column = 0; column < 4; column++) {
          data[i + row * 4 + column] = m[column * 4 + row] ?? 0;
        }
      }
      const age = now - ghost.birth;
      data[i + 3] = (m[12] ?? 0) + ghost.drift.x * age;
      data[i + 7] = (m[13] ?? 0) + ghost.drift.y * age;
      data[i + 11] = (m[14] ?? 0) + ghost.drift.z * age;
      data[i + 12] = ghost.color.r;
      data[i + 13] = ghost.color.g;
      data[i + 14] = ghost.color.b;
      data[i + 15] = (1 - x) * (1 - x);
    }
    this.copies.upload(count);
  }

  dispose(): void {
    this.copies.dispose();
  }
}

/** All meshes under `root` as one, in the space of the root. */
function mergeMeshes(root: TransformNode): VertexData {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  root.computeWorldMatrix(true);
  const toRoot = Matrix.Invert(root.getWorldMatrix());
  const matrix = new Matrix();
  const point = new Vector3();
  const include = (mesh: AbstractMesh): void => {
    const from = mesh.getVerticesData(VertexBuffer.PositionKind);
    const directions = mesh.getVerticesData(VertexBuffer.NormalKind);
    const faces = mesh.getIndices();
    if (!from || !directions || !faces) return;
    mesh.computeWorldMatrix(true).multiplyToRef(toRoot, matrix);
    const first = positions.length / 3;
    for (let i = 0; i < from.length; i += 3) {
      point.set(from[i] ?? 0, from[i + 1] ?? 0, from[i + 2] ?? 0);
      Vector3.TransformCoordinatesToRef(point, matrix, point);
      positions.push(point.x, point.y, point.z);
      point.set(directions[i] ?? 0, directions[i + 1] ?? 0, directions[i + 2] ?? 0);
      Vector3.TransformNormalToRef(point, matrix, point);
      point.normalize();
      normals.push(point.x, point.y, point.z);
    }
    for (const index of faces) indices.push(first + index);
  };
  for (const mesh of root.getChildMeshes(false)) if (mesh.isEnabled()) include(mesh);
  const data = new VertexData();
  data.positions = positions;
  data.normals = normals;
  data.indices = indices;
  return data;
}
