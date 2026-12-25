import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { closestOnSegmentToRef } from './collision';
import type { Hazard } from './Hazard';
import { clamp } from './mathUtils';

/** Where something is in a passage. */
export interface PassagePlace {
  /** Metres from the entrance along the middle line. */
  along: number;
  /** Metres from the middle line. */
  offset: number;
  /** Free radius of the passage there. */
  radius: number;
  /** Nearest point of the middle line, and the way the line runs there. */
  readonly middle: Vector3;
  readonly direction: Vector3;
}

export function createPassagePlace(): PassagePlace {
  return {
    along: 0,
    offset: Infinity,
    radius: 0,
    middle: new Vector3(),
    direction: new Vector3(0, 0, 1),
  };
}

/** Something that shuts a passage from time to time. */
export interface PassageGate {
  /** Metres from the entrance. */
  along: number;
  /** Whether a ship gets through at that simulation time. */
  isOpenAt: (time: number) => boolean;
}

/** Middle line of a narrow way through something large, in world space. */
export class Passage {
  readonly length: number;
  /** Metres from the entrance at each point. */
  private readonly marks: number[] = [];

  constructor(
    readonly points: readonly Vector3[],
    /** Free radius at each point. */
    private readonly radii: readonly number[],
  ) {
    let along = 0;
    points.forEach((point, i) => {
      const before = points[i - 1];
      if (before) along += Vector3.Distance(before, point);
      this.marks.push(along);
    });
    this.length = along;
  }

  /** Nearest place of the middle line. `near` keeps to that part of a line that doubles back. */
  locate(point: Vector3, out: PassagePlace, near?: { along: number; reach: number }): PassagePlace {
    const { points, marks, radii } = this;
    out.offset = Infinity;
    for (let i = 1; i < points.length; i++) {
      const [from, to] = [points[i - 1], points[i]];
      const start = marks[i - 1] ?? 0;
      const end = marks[i] ?? 0;
      if (!from || !to) continue;
      if (near && (end < near.along - near.reach || start > near.along + near.reach)) continue;
      closestOnSegmentToRef(point, from, to, foot);
      const offset = Vector3.Distance(foot, point);
      if (offset >= out.offset) continue;
      out.offset = offset;
      out.along = start + Vector3.Distance(from, foot);
      const share = (out.along - start) / Math.max(end - start, 1e-3);
      out.radius = (radii[i - 1] ?? 0) * (1 - share) + (radii[i] ?? 0) * share;
      out.middle.copyFrom(foot);
      to.subtractToRef(from, out.direction).normalize();
    }
    return out;
  }

  /** Point of the middle line that many metres from the entrance. */
  pointToRef(along: number, out: Vector3): Vector3 {
    const { points, marks } = this;
    const at = clamp(along, 0, this.length);
    let i = 1;
    while (i < points.length - 1 && (marks[i] ?? 0) < at) i++;
    const [from, to] = [points[i - 1], points[i]];
    if (!from || !to) return out;
    const start = marks[i - 1] ?? 0;
    const share = (at - start) / Math.max((marks[i] ?? 0) - start, 1e-3);
    return Vector3.LerpToRef(from, to, clamp(share, 0, 1), out);
  }
}

/** A hazard that ships fly through: a tunnel in a living thing, the spine of a wreck. */
export interface NarrowPlace extends Hazard {
  readonly passage: Passage;
  /** Gates in order along the passage. */
  readonly gates: readonly PassageGate[];
}

export function isNarrowPlace(hazard: Hazard): hazard is NarrowPlace {
  return 'passage' in hazard && 'gates' in hazard;
}

/** Whether a place found by `Passage.locate` lies inside the walls. */
export function isInside({ along, offset, radius }: PassagePlace, { length }: Passage): boolean {
  return offset < radius + 6 && along > 1 && along < length - 1;
}

const foot = new Vector3();
