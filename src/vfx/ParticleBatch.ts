import type { Material } from '@babylonjs/core/Materials/material';
import type { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';

import { InstancedQuads } from './InstancedQuads';

/**
 * Ring buffer of particles that never change after their birth: the vertex shader computes
 * where each one is from the time. The processor only writes new ones, and a particle may be
 * written before its birth, which is how trails and delayed bursts are made.
 */
export class ParticleBatch<Name extends string> {
  readonly quads: InstancedQuads<Name>;
  private cursor = 0;
  /** Particles written since the last upload. */
  private pending = 0;
  /** Slots in use since the batch was last empty. */
  private used = 0;
  private lastDeath = -Infinity;

  constructor(
    name: string,
    capacity: number,
    layout: Readonly<Record<Name, 1 | 2 | 3 | 4>>,
    material: Material,
    scene: Scene,
    geometry?: VertexData,
  ) {
    this.quads = new InstancedQuads(name, capacity, layout, material, scene, geometry);
  }

  /** Slots the graphics card goes through at the moment. */
  get activeCount(): number {
    return this.used;
  }

  /** Reserves the next slot and returns its offset in `quads.data`. The oldest particle gives way. */
  allocate(deathTime: number): number {
    const { capacity, stride } = this.quads;
    const slot = this.cursor;
    this.cursor = (slot + 1) % capacity;
    this.pending = Math.min(this.pending + 1, capacity);
    this.used = Math.max(this.used, slot + 1);
    this.lastDeath = Math.max(this.lastDeath, deathTime);
    return slot * stride;
  }

  /** Uploads what is new. Once everything has faded, the batch costs nothing at all. */
  flush(now: number): void {
    const { quads, cursor, pending } = this;
    if (now > this.lastDeath) {
      if (this.used === 0) return;
      this.clear();
      return;
    }
    const { capacity } = quads;
    this.pending = 0;
    if (pending === capacity) quads.upload(this.used);
    else if (pending <= cursor) quads.upload(this.used, cursor - pending, cursor);
    else {
      // The new particles run over the end of the ring.
      quads.upload(this.used, 0, cursor);
      quads.upload(this.used, capacity - (pending - cursor), capacity);
    }
  }

  /** See `InstancedQuads.warmUp`. Ended by `coolDown`. */
  warmUp(): void {
    if (this.used === 0) this.quads.warmUp();
  }

  /** Hides an idle batch again. */
  coolDown(): void {
    if (this.used === 0) this.quads.upload(0);
  }

  clear(): void {
    this.cursor = 0;
    this.pending = 0;
    this.used = 0;
    this.lastDeath = -Infinity;
    this.quads.upload(0);
  }

  dispose(): void {
    this.quads.dispose();
  }
}
