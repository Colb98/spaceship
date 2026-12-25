import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';

import type { Rng } from '@/core/Rng';

import { SPOT_COUNT } from './glsl/star';

/** Two spots of opposite polarity and the loops of gas between them. */
export interface SpotPair {
  /** Directions from the middle of the star, unit length. */
  readonly from: Vector3;
  readonly to: Vector3;
  /** Angular radius of the larger spot. */
  readonly size: number;
}

/** How restless a star is. */
export interface Activity {
  pairs: number;
  /** Range of the spot sizes, angular radius. */
  sizes: readonly [number, number];
  /** Strands per pair of spots, 0 for a star without loops. */
  strands: number;
  /** Height of the loops against the gap between their feet. */
  height: number;
}

const PIECES = 26;

/**
 * Chooses where a star is active. It always shows the player the same side, `front`: some spots
 * have to lie well inside of that disc, and some at its edge, where their loops stand out.
 */
export function placeSpots(activity: Activity, front: Vector3, rng: Rng): SpotPair[] {
  const pairs: SpotPair[] = [];
  const side = Vector3.Cross(Vector3.Up(), front).normalize();
  const up = Vector3.Cross(front, side);
  for (let i = 0; i < activity.pairs; i++) {
    const isAtEdge = i % 2 === 0;
    // Active regions keep to two belts north and south of the equator.
    const belt = (i % 4 < 2 ? 1 : -1) * rng.range(0.14, 0.55);
    const away = isAtEdge ? rng.range(1.42, 1.66) : rng.range(0.25, 1.05);
    const hand = Math.floor(i / 2) % 2 === 0 ? 1 : -1;
    const from = front
      .scale(Math.cos(away) * Math.cos(belt))
      .addInPlace(side.scale(hand * Math.sin(away) * Math.cos(belt)))
      .addInPlace(up.scale(Math.sin(belt)))
      .normalize();
    const size = rng.range(...activity.sizes);
    const east = Vector3.Cross(up, from).normalize();
    const gap = size * rng.range(2.6, 4.2);
    const tilt = rng.range(-0.5, 0.5) + (isAtEdge ? rng.range(0.4, 1.2) * hand : 0);
    const to = from
      .add(east.scale(gap * Math.cos(tilt)))
      .addInPlace(Vector3.Cross(from, east).scale(gap * Math.sin(tilt)))
      .normalize();
    pairs.push({ from, to, size });
  }
  return pairs;
}

/** The spots as the shader wants them: direction and angular radius, four numbers each. */
export function spotList(pairs: readonly SpotPair[]): Float32Array {
  const list = new Float32Array(SPOT_COUNT * 4);
  let at = 0;
  for (const { from, to, size } of pairs) {
    for (const [spot, share] of [
      [from, 1],
      [to, 0.68],
    ] as const) {
      if (at >= list.length) return list;
      list.set([spot.x, spot.y, spot.z, size * share], at);
      at += 4;
    }
  }
  return list;
}

/** Bands along the field lines of all pairs. The shader turns them to the camera. */
export function createLoops(
  pairs: readonly SpotPair[],
  { strands, height }: Activity,
  rng: Rng,
): { shape: VertexData; traits: number[] } {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const traits: number[] = [];
  const indices: number[] = [];
  const line = Array.from({ length: PIECES + 1 }, () => new Vector3());
  for (const { from, to, size } of pairs) {
    const gap = Vector3.Distance(from, to);
    const across = Vector3.Cross(from, to).normalize();
    const shear = rng.range(-0.4, 0.4);
    for (let k = 0; k < strands; k++) {
      // Low loops are many and bright, few reach far out.
      const lift = rng.next() ** 1.5;
      // Nested like the arches of a roof: outer loops start further out, and none cross.
      const out = size * (0.25 + 1.5 * lift) + rng.range(-0.12, 0.12) * size;
      const aside = size * rng.range(-1, 1) * (0.5 + 0.9 * lift);
      const away = Vector3.Cross(across, from).normalize();
      const beyond = Vector3.Cross(across, to).normalize();
      const a = from.subtract(away.scale(out)).addInPlace(across.scale(aside)).normalize();
      const b = to
        .add(beyond.scale(out))
        .addInPlace(across.scale(aside * rng.range(0.8, 1.3)))
        .normalize();
      const top = gap * height * (0.3 + 1.05 * lift) * rng.range(0.95, 1.05);
      const lean = (shear + (aside / size) * 0.45) * top;
      line.forEach((point, i) => {
        const s = i / PIECES;
        const arch = Math.sin(Math.PI * s);
        Vector3.LerpToRef(a, b, 0.5 - 0.5 * Math.cos(Math.PI * s), point);
        // Field lines leave the surface upright and widen towards their top.
        point.normalize().scaleInPlace(1 + top * arch ** 0.85 - 0.004);
        across.scaleAndAddToRef(lean * arch, point);
      });
      const first = positions.length / 3;
      const power = (1.25 - 0.85 * lift) * rng.range(0.35, 1.3);
      const seed = rng.range(0, 40);
      const speed = rng.range(0.05, 0.16) * (rng.next() < 0.5 ? 1 : -1);
      for (let i = 0; i <= PIECES; i++) {
        const here = line[i];
        const before = line[Math.max(i - 1, 0)];
        const after = line[Math.min(i + 1, PIECES)];
        if (!here || !before || !after) continue;
        const along = after.subtract(before).normalize();
        for (const edge of [-1, 1]) {
          positions.push(here.x, here.y, here.z);
          normals.push(along.x, along.y, along.z);
          uvs.push(edge, i / PIECES);
          traits.push(power, seed, speed, top);
        }
        if (i === PIECES) continue;
        const v = first + i * 2;
        indices.push(v, v + 1, v + 3, v, v + 3, v + 2);
      }
    }
  }
  const shape = new VertexData();
  shape.positions = positions;
  shape.normals = normals;
  shape.uvs = uvs;
  shape.indices = indices;
  return { shape, traits };
}
