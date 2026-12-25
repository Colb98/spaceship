import type { Quaternion } from '@babylonjs/core/Maths/math.vector';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { SurfaceKind } from '@/contracts/surfaces';

import { Contact, overlapShapes, sweepShapes, sweepSphere } from './collision';
import type { ColliderShape } from './collision';

/** Rock, ice, crystal or wreck piece that floats in place. */
export interface Obstacle {
  id: number;
  position: Vector3;
  rotation: Quaternion;
  /** Radius of the collision sphere, or of the bounding sphere when `shapes` is set. */
  radius: number;
  /** Detailed volumes in local space. Without them the obstacle is a sphere. */
  shapes: readonly ColliderShape[] | null;
  surface: SurfaceKind;
  /** Which base model to draw. */
  variant: number;
  /** Damage it takes before breaking. Infinity for the big ones. */
  toughness: number;
}

const CELL_SIZE = 500;

/** Static obstacles with a uniform grid, so thousands of them cost nothing when far away. */
export class ObstacleField {
  readonly all = new Map<number, Obstacle>();
  private readonly cells = new Map<number, Obstacle[]>();
  private readonly visited = new Set<number>();

  add(obstacle: Obstacle): void {
    this.all.set(obstacle.id, obstacle);
    this.forEachCell(obstacle.position, obstacle.radius, (key) => {
      const cell = this.cells.get(key);
      if (cell) cell.push(obstacle);
      else this.cells.set(key, [obstacle]);
    });
  }

  remove(id: number): void {
    const obstacle = this.all.get(id);
    if (!obstacle) return;
    this.all.delete(id);
    this.forEachCell(obstacle.position, obstacle.radius, (key) => {
      const cell = this.cells.get(key);
      const index = cell?.indexOf(obstacle) ?? -1;
      if (cell && index >= 0) cell.splice(index, 1);
    });
  }

  /** Obstacles whose cells touch the sphere. The array is reused by the next call. */
  near(center: Vector3, radius: number): readonly Obstacle[] {
    found.length = 0;
    this.visited.clear();
    this.forEachCell(center, radius, (key) => {
      for (const obstacle of this.cells.get(key) ?? []) {
        if (this.visited.has(obstacle.id)) continue;
        this.visited.add(obstacle.id);
        found.push(obstacle);
      }
    });
    return found;
  }

  /** First obstacle touched by a sphere moving from `start` to `end`. */
  sweep(start: Vector3, end: Vector3, radius: number, out: Contact): Obstacle | null {
    Vector3.LerpToRef(start, end, 0.5, middle);
    const reach = Vector3.Distance(start, end) / 2 + radius;
    let hit: Obstacle | null = null;
    let best = Infinity;
    for (const obstacle of this.near(middle, reach)) {
      const t = sweepSphere(start, end, obstacle.position, obstacle.radius + radius, normal);
      if (t < 0 || t >= best) continue;
      if (obstacle.shapes) {
        if (!sweepShapes(start, end, radius, obstacle.shapes, obstacle, contact)) continue;
        if (contact.distance >= best) continue;
        best = contact.distance;
        out.normal.copyFrom(contact.normal);
        out.point.copyFrom(contact.point);
        out.part = contact.part;
      } else {
        best = t;
        out.normal.copyFrom(normal);
        Vector3.LerpToRef(start, end, t, out.point);
        out.point.subtractInPlace(normal.scaleToRef(radius, scratch));
        out.part = 'hull';
      }
      out.distance = best;
      hit = obstacle;
    }
    return hit;
  }

  /** Deepest overlap between a sphere and an obstacle. */
  overlap(center: Vector3, radius: number, out: Contact): Obstacle | null {
    let hit: Obstacle | null = null;
    let deepest = 0;
    for (const obstacle of this.near(center, radius)) {
      center.subtractToRef(obstacle.position, normal);
      const distance = normal.length();
      const depth = obstacle.radius + radius - distance;
      if (depth <= deepest) continue;
      if (obstacle.shapes) {
        if (!overlapShapes(center, radius, obstacle.shapes, obstacle, contact)) continue;
        if (contact.distance <= deepest) continue;
        deepest = contact.distance;
        out.normal.copyFrom(contact.normal);
        out.point.copyFrom(contact.point);
        out.part = contact.part;
      } else {
        deepest = depth;
        if (distance > 1e-6) normal.scaleInPlace(1 / distance);
        else normal.set(0, 1, 0);
        out.normal.copyFrom(normal);
        obstacle.position.addToRef(normal.scaleToRef(obstacle.radius, scratch), out.point);
        out.part = 'hull';
      }
      out.distance = deepest;
      hit = obstacle;
    }
    return hit;
  }

  private forEachCell(center: Vector3, radius: number, visit: (key: number) => void): void {
    const x0 = Math.floor((center.x - radius) / CELL_SIZE);
    const x1 = Math.floor((center.x + radius) / CELL_SIZE);
    const y0 = Math.floor((center.y - radius) / CELL_SIZE);
    const y1 = Math.floor((center.y + radius) / CELL_SIZE);
    const z0 = Math.floor((center.z - radius) / CELL_SIZE);
    const z1 = Math.floor((center.z + radius) / CELL_SIZE);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) visit(cellKey(x, y, z));
  }
}

/** Unique within 512 cells (256 km) of the origin, far beyond any mission area. */
function cellKey(x: number, y: number, z: number): number {
  return ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
}

const found: Obstacle[] = [];
const contact = new Contact();
const normal = new Vector3();
const middle = new Vector3();
const scratch = new Vector3();
