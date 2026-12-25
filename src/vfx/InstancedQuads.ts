import { Buffer } from '@babylonjs/core/Buffers/buffer';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Material } from '@babylonjs/core/Materials/material';
import type { Scene } from '@babylonjs/core/scene';

/**
 * A batch of quads drawn in one call. Every instance has `stride` floats that the vertex
 * shader reads through the named attributes. The corner is in `position.xy`, from -1 to 1.
 * Another shape can take the place of the quad.
 */
export class InstancedQuads<Name extends string> {
  readonly mesh: Mesh;
  readonly data: Float32Array;
  readonly stride: number;
  private readonly buffer: Buffer;

  /** `layout` gives the number of floats of each instance attribute, in order. */
  constructor(
    name: string,
    readonly capacity: number,
    layout: Readonly<Record<Name, 1 | 2 | 3 | 4>>,
    material: Material,
    scene: Scene,
    geometry?: VertexData,
  ) {
    const sizes = Object.entries<number>(layout);
    this.stride = sizes.reduce((sum, [, size]) => sum + size, 0);
    this.data = new Float32Array(capacity * this.stride);

    this.mesh = new Mesh(name, scene);
    (geometry ?? createQuad()).applyToMesh(this.mesh);

    this.buffer = new Buffer(scene.getEngine(), this.data, true, this.stride, false, true);
    let offset = 0;
    for (const [attribute, size] of sizes) {
      this.mesh.setVerticesBuffer(
        this.buffer.createVertexBuffer(attribute, offset, size, this.stride, true),
      );
      offset += size;
    }

    this.mesh.material = material;
    this.mesh.alwaysSelectAsActiveMesh = true;
    this.mesh.doNotSyncBoundingInfo = true;
    this.mesh.isPickable = false;
    this.mesh.forcedInstanceCount = 0;
    this.mesh.setEnabled(false);
  }

  /** Uploads the first `count` instances, or only the changed range, and draws them. */
  upload(count: number, from = 0, to = count): void {
    this.mesh.forcedInstanceCount = count;
    this.mesh.setEnabled(count > 0);
    if (count === 0 || to <= from) return;
    const range = this.data.subarray(from * this.stride, to * this.stride);
    this.buffer.updateDirectly(range, from * this.stride);
  }

  /**
   * Draws one instance of zeros, which every shader treats as gone. Shaders are compiled at
   * the first draw: doing it while loading spares the first explosion a long stutter.
   */
  warmUp(): void {
    this.data.fill(0, 0, this.stride);
    this.upload(1);
  }

  dispose(): void {
    this.mesh.dispose();
    this.buffer.dispose();
  }
}

function createQuad(): VertexData {
  const quad = new VertexData();
  quad.positions = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
  quad.indices = [0, 1, 2, 0, 2, 3];
  return quad;
}
