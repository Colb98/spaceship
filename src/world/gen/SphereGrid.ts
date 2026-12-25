import type { Vec3 } from './types';

const CELL = 400;

/** Finds spheres that overlap, for placing thousands of them quickly. */
export class SphereGrid {
  private readonly cells = new Map<number, { position: Vec3; radius: number }[]>();

  add(position: Vec3, radius: number): void {
    const sphere = { position, radius };
    this.visit(position, radius, (key) => {
      const cell = this.cells.get(key);
      if (cell) cell.push(sphere);
      else this.cells.set(key, [sphere]);
      return false;
    });
  }

  overlaps(position: Vec3, radius: number): boolean {
    return this.visit(position, radius, (key) => {
      for (const other of this.cells.get(key) ?? []) {
        const dx = other.position.x - position.x;
        const dy = other.position.y - position.y;
        const dz = other.position.z - position.z;
        const reach = other.radius + radius;
        if (dx * dx + dy * dy + dz * dz < reach * reach) return true;
      }
      return false;
    });
  }

  /** Calls `test` for each cell the sphere touches until one returns true. */
  private visit(p: Vec3, radius: number, test: (key: number) => boolean): boolean {
    const x1 = Math.floor((p.x + radius) / CELL);
    const y1 = Math.floor((p.y + radius) / CELL);
    const z1 = Math.floor((p.z + radius) / CELL);
    for (let x = Math.floor((p.x - radius) / CELL); x <= x1; x++)
      for (let y = Math.floor((p.y - radius) / CELL); y <= y1; y++)
        for (let z = Math.floor((p.z - radius) / CELL); z <= z1; z++)
          if (test(((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512))) return true;
    return false;
  }
}
