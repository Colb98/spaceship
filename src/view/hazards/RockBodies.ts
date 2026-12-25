import { Buffer } from '@babylonjs/core/Buffers/buffer';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Material } from '@babylonjs/core/Materials/material';
import type { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';

import { Rng } from '@/core/Rng';
import type { Obstacle } from '@/gameplay/ObstacleField';
import { OBSTACLE_VARIANTS } from '@/world/gen/limits';

/** Floats per rock: place, turn, look, as the shader of the obstacles reads them. */
const STRIDE = 12;

interface Batch {
  readonly mesh: Mesh;
  readonly buffer: Buffer;
  readonly data: Float32Array;
  count: number;
}

/**
 * Rocks that are written anew every frame: thrown ones, and those seen through a portal. They
 * borrow the shapes and the material of the rocks of the star system, so nobody can tell them
 * from the ones that float in the belt.
 */
export class RockBodies {
  private readonly batches: (Batch | null)[] = [];
  private readonly sources: readonly Mesh[];
  readonly material: Material | null;

  /** `level` 0 is the finest shape. `capacity` counts rocks of one shape. */
  constructor(
    private readonly scene: Scene,
    private readonly level: 0 | 1 | 2,
    private readonly capacity: number,
    private readonly layerMask?: number,
  ) {
    // The names are given by ObstacleView: shape and level of detail, once per material.
    const pattern = new RegExp(`^obstacle-\\d+-${String(level)}$`);
    const shapes = scene.meshes.filter(({ name }) => pattern.test(name));
    const materials = [...new Set(shapes.map(({ material }) => material))];
    this.material =
      materials.find((material) => material?.name === 'obstacle-rock') ?? materials[0] ?? null;
    this.sources = shapes.filter(
      (mesh): mesh is Mesh => mesh instanceof Mesh && mesh.material === this.material,
    );
  }

  /** What is drawn, for passes of their own. */
  get meshes(): readonly Mesh[] {
    return this.batches.flatMap((batch) => (batch ? [batch.mesh] : []));
  }

  begin(): void {
    for (const batch of this.batches) if (batch) batch.count = 0;
  }

  /** `seed` from 0 to 1 varies the surface, `spin` is the turning speed in radians per second. */
  add(
    position: Vector3,
    rotation: Quaternion,
    radius: number,
    variant: number,
    seed: number,
    spin = 0,
  ): void {
    const batch = this.batchOf(variant % OBSTACLE_VARIANTS);
    if (!batch || batch.count >= this.capacity) return;
    const { data } = batch;
    const i = batch.count++ * STRIDE;
    data[i] = position.x;
    data[i + 1] = position.y;
    data[i + 2] = position.z;
    data[i + 3] = radius;
    data[i + 4] = rotation.x;
    data[i + 5] = rotation.y;
    data[i + 6] = rotation.z;
    data[i + 7] = rotation.w;
    data[i + 8] = seed;
    data[i + 9] = spin;
    data[i + 10] = 1;
    data[i + 11] = 0;
  }

  /** The twin of a rock in the belt. It draws the same random numbers as ObstacleView does. */
  addObstacle({ id, position, rotation, radius, shapes, variant }: Obstacle): void {
    const rng = new Rng(`obstacle/${String(id)}`);
    const speed = shapes
      ? 0
      : (rng.range(0.1, 0.55) / Math.sqrt(Math.max(radius, 6) / 6)) * (rng.chance(0.5) ? 1 : -1);
    this.add(position, rotation, radius, variant, rng.next(), radius > 120 ? speed * 0.15 : speed);
  }

  end(): void {
    for (const batch of this.batches) {
      if (!batch) continue;
      batch.mesh.forcedInstanceCount = batch.count;
      batch.mesh.setEnabled(batch.count > 0);
      if (batch.count > 0) batch.buffer.updateDirectly(batch.data, 0, batch.count);
    }
  }

  dispose(): void {
    for (const batch of this.batches) {
      batch?.mesh.dispose(false, false);
      batch?.buffer.dispose();
    }
    this.batches.length = 0;
  }

  private batchOf(variant: number): Batch | null {
    const known = this.batches[variant];
    if (known !== undefined) return known;
    const name = `obstacle-${String(variant)}-${String(this.level)}`;
    const source = this.sources.find((mesh) => mesh.name === name);
    const batch = source ? this.createBatch(source) : null;
    this.batches[variant] = batch;
    return batch;
  }

  private createBatch(source: Mesh): Batch {
    const { scene } = this;
    // Not named like the rocks of the belt: those are looked up by name.
    const mesh = new Mesh(`loose-${source.name}`, scene);
    const shape = new VertexData();
    shape.positions = source.getVerticesData(VertexBuffer.PositionKind);
    shape.normals = source.getVerticesData(VertexBuffer.NormalKind);
    shape.indices = source.getIndices();
    shape.applyToMesh(mesh);
    const shades = source.getVerticesData('shade');
    if (shades) mesh.setVerticesData('shade', shades, false, 2);
    const data = new Float32Array(this.capacity * STRIDE);
    const buffer = new Buffer(scene.getEngine(), data, true, STRIDE, false, true);
    for (const [index, attribute] of ['place', 'turn', 'look'].entries()) {
      mesh.setVerticesBuffer(buffer.createVertexBuffer(attribute, index * 4, 4, STRIDE, true));
    }
    mesh.material = this.material;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.doNotSyncBoundingInfo = true;
    mesh.isPickable = false;
    mesh.forcedInstanceCount = 0;
    if (this.layerMask !== undefined) mesh.layerMask = this.layerMask;
    mesh.setEnabled(false);
    return { mesh, buffer, data, count: 0 };
  }
}
