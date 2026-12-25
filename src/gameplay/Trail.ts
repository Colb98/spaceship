import { Vector3 } from '@babylonjs/core/Maths/math.vector';

const CAPACITY = 512;
const MIN_SPACING = 3;

/** The path something has flown, so that a body can follow its head exactly. */
export class Trail {
  private readonly points = Array.from({ length: CAPACITY }, () => new Vector3());
  private newest = 0;
  private count = 0;
  /** Reading position: the point before it, the metres behind the head, and the place. */
  private cursor = 0;
  private travelled = 0;
  private readonly from = new Vector3();

  /** Starts over with a straight path that ends at `head`. */
  reset(head: Vector3, direction: Vector3, length: number): void {
    this.count = 0;
    const steps = Math.min(CAPACITY - 1, Math.ceil(length / 8));
    for (let i = steps; i >= 0; i--) {
      this.push(direction.scaleToRef(-8 * i, scratch).addInPlace(head));
    }
  }

  /** Call once per step with the place of the head. */
  record(head: Vector3): void {
    const last = this.points[this.newest];
    if (last && Vector3.DistanceSquared(last, head) < MIN_SPACING * MIN_SPACING) return;
    this.push(head);
  }

  /** Begins to read at the head. */
  rewind(head: Vector3): void {
    this.cursor = 0;
    this.travelled = 0;
    this.from.copyFrom(head);
  }

  /** Point `distance` metres behind the head. Distances may only grow until the next rewind. */
  readToRef(distance: number, out: Vector3): Vector3 {
    while (this.cursor < this.count) {
      const next = this.points[(this.newest - this.cursor + CAPACITY) % CAPACITY];
      if (!next) break;
      const gap = Vector3.Distance(this.from, next);
      if (this.travelled + gap >= distance) {
        const share = gap < 1e-6 ? 0 : Math.max(0, (distance - this.travelled) / gap);
        return Vector3.LerpToRef(this.from, next, share, out);
      }
      this.travelled += gap;
      this.from.copyFrom(next);
      this.cursor++;
    }
    return out.copyFrom(this.from);
  }

  private push(point: Vector3): void {
    this.newest = (this.newest + 1) % CAPACITY;
    this.points[this.newest]?.copyFrom(point);
    this.count = Math.min(CAPACITY, this.count + 1);
  }
}

const scratch = new Vector3();
