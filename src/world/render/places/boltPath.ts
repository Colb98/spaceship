import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Rng } from '@/core/Rng';

/** One straight piece of a bolt. */
export interface BoltSegment {
  from: Vector3;
  to: Vector3;
  /** Share of the full width, thinner in branches. */
  width: number;
  /** Place along the bolt from 0 to 1: the first flash runs along it. */
  order: number;
}

const TRUNK_LEVELS = 6;
const BRANCHES = 9;
const BRANCH_LEVELS = 4;
/** Most segments a bolt can have. */
export const BOLT_SEGMENTS = 2 ** TRUNK_LEVELS + BRANCHES * 2 ** BRANCH_LEVELS;

/** A crooked line between two points with branches that lose their way. */
export function growBolt(rng: Rng, from: Vector3, to: Vector3): BoltSegment[] {
  const trunk = crooked(rng, from, to, TRUNK_LEVELS, 0.16);
  const segments: BoltSegment[] = [];
  addLine(segments, trunk, 1, 1, 0, 1);
  const length = Vector3.Distance(from, to);
  for (let i = 0; i < BRANCHES; i++) {
    const share = rng.range(0.08, 0.86);
    const at = Math.floor(share * (trunk.length - 2));
    const start = trunk[at];
    const next = trunk[at + 1];
    if (!start || !next) continue;
    const away = next.subtract(start).normalize().scaleInPlace(0.8);
    away.addInPlaceFromFloats(
      rng.range(-0.75, 0.75),
      rng.range(-0.75, 0.75),
      rng.range(-0.75, 0.75),
    );
    const reach = length * rng.range(0.07, 0.24) * (1.1 - share * 0.5);
    const end = start.add(away.normalize().scaleInPlace(reach));
    const branch = crooked(rng, start, end, BRANCH_LEVELS, 0.22);
    addLine(segments, branch, 0.5, 0.08, share, Math.min(1, share + 0.25));
  }
  return segments;
}

/** Halves every piece again and again and pushes the new points aside. */
function crooked(rng: Rng, from: Vector3, to: Vector3, levels: number, bend: number): Vector3[] {
  let points = [from.clone(), to.clone()];
  let size = Vector3.Distance(from, to) * bend;
  for (let level = 0; level < levels; level++) {
    const finer: Vector3[] = [];
    points.forEach((point, i) => {
      finer.push(point);
      const next = points[i + 1];
      if (!next) return;
      const middle = Vector3.Center(point, next);
      middle.addInPlaceFromFloats(
        rng.gaussian() * size * 0.5,
        rng.gaussian() * size * 0.5,
        rng.gaussian() * size * 0.5,
      );
      finer.push(middle);
    });
    points = finer;
    size *= 0.54;
  }
  return points;
}

function addLine(
  segments: BoltSegment[],
  points: readonly Vector3[],
  widthFrom: number,
  widthTo: number,
  orderFrom: number,
  orderTo: number,
): void {
  points.forEach((from, i) => {
    const to = points[i + 1];
    if (!to) return;
    const t = i / (points.length - 1);
    segments.push({
      from,
      to,
      width: widthFrom + (widthTo - widthFrom) * t,
      order: orderFrom + (orderTo - orderFrom) * t,
    });
  });
}
