import { Rng } from '@/core/Rng';

import { createCrystalRoot } from './rockShapes';
import { framePoint, MeshBuffer, plus, times, unit } from './ShapeMesh';
import type { Point, ShapeLevels } from './ShapeMesh';

/** Mask value that tells the shader a vertex belongs to the rocky foot. */
const ROOT_MASK = -1;
const ROOT_SIZE = 0.42;

interface Prism {
  base: Point;
  axis: Point;
  length: number;
  radius: number;
  turn: number;
  lean: Point;
  tone: number;
}

/** Six-sided crystals that grow in bundles out of a rocky foot. */
export function createCrystal(seed: string): ShapeLevels {
  const rng = new Rng(`crystal/${seed}`);
  const root = createCrystalRoot(seed);
  const prisms: Prism[] = [];
  const bundles = rng.int(11, 17);
  const slender = rng.range(0.8, 1.35);
  for (let i = 0; i < bundles; i++) {
    // Golden spiral with jitter: bundles on all sides, so the cluster fills its sphere.
    const y = 1 - (2 * (i + 0.5)) / bundles;
    const phi = i * 2.399963 + rng.range(-0.35, 0.35);
    const r = Math.sqrt(1 - y * y);
    const out = unit([
      r * Math.cos(phi) + rng.range(-0.2, 0.2),
      y + rng.range(-0.2, 0.2),
      r * Math.sin(phi) + rng.range(-0.2, 0.2),
    ]);
    const main = rng.range(0.075, 0.15) * slender;
    prisms.push(grow(rng, out, main, rng.range(0.72, 1.08)));
    const shoots = rng.int(3, 8);
    for (let k = 0; k < shoots; k++) {
      const [u, v] = framePoint(out);
      const angle = rng.range(0, 2 * Math.PI);
      const spread = rng.range(0.2, 0.8);
      const direction = unit(
        plus(out, plus(times(u, Math.cos(angle) * spread), times(v, Math.sin(angle) * spread))),
      );
      const share = rng.range(0.25, 0.8);
      prisms.push(grow(rng, direction, main * share, 0.42 + share * rng.range(0.25, 0.6)));
    }
  }
  // Largest first: coarse levels keep only those.
  prisms.sort((a, b) => b.length * b.radius - a.length * a.radius);
  const counts = [prisms.length, Math.min(prisms.length, 44), Math.min(prisms.length, 17)];
  return counts.map((count, level) => {
    const mesh = new MeshBuffer();
    const foot = root[Math.min(level + 1, 2)];
    if (foot) {
      mesh.append(
        { ...foot, shades: foot.shades.map((shade, i) => (i % 2 === 1 ? ROOT_MASK : shade)) },
        ROOT_SIZE,
      );
    }
    for (const prism of prisms.slice(0, count)) addPrism(mesh, prism, level === 0);
    return mesh.build();
  });
}

function grow(rng: Rng, axis: Point, radius: number, reach: number): Prism {
  const start = 0.16;
  return {
    base: times(axis, start),
    axis,
    length: Math.min(reach, 1.08) - start,
    radius,
    turn: rng.range(0, Math.PI),
    lean: [rng.range(-0.45, 0.45), rng.range(-0.45, 0.45), 0],
    tone: rng.next(),
  };
}

function addPrism(mesh: MeshBuffer, prism: Prism, hasChamfers: boolean): void {
  const { base, axis, length, radius, turn, lean, tone } = prism;
  const [u, v] = framePoint(axis);
  const angles: number[] = [];
  for (let i = 0; i < 6; i++) {
    const a = turn + (i * Math.PI) / 3;
    if (hasChamfers) angles.push(a - 0.075, a + 0.075);
    else angles.push(a);
  }
  const ring = (height: number, size: number): Point[] =>
    angles.map((a) =>
      plus(
        plus(base, times(axis, height)),
        plus(times(u, Math.cos(a) * size), times(v, Math.sin(a) * size)),
      ),
    );
  const shoulder = Math.max(length - radius * 1.5, length * 0.5);
  const foot = ring(0, radius * 0.78);
  const top = ring(shoulder, radius);
  // Real terminations are lopsided: the apex stands off the axis.
  const apex = plus(
    plus(base, times(axis, length)),
    plus(times(u, lean[0] * radius), times(v, lean[1] * radius)),
  );
  const tip = ring(length, 0).map(() => apex);
  const middle = plus(base, times(axis, shoulder * 0.6));
  const share = shoulder / length;
  for (let i = 0; i < angles.length; i++) {
    const j = (i + 1) % angles.length;
    const [a, b, c, d, e] = [foot[i], foot[j], top[j], top[i], tip[i]];
    if (!a || !b || !c || !d || !e) continue;
    mesh.polygon([a, b, c, d], [0, 0, share, share], tone, middle);
    mesh.polygon([d, c, e], [share, share, 1], tone, middle);
  }
}
