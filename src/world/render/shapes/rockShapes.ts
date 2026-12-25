import { Rng } from '@/core/Rng';

import { fbm3, noise3 } from './noise3';
import type { ShapeLevels, ShapeMesh } from './ShapeMesh';
import { SphereLattice } from './SphereLattice';

type RadiusOf = (x: number, y: number, z: number) => number;

/** Largest and mean radius of the finished shapes; the collision sphere has radius 1. */
const LARGEST = 1.1;
const MEAN = 0.95;
/** Flat triangles cut into the body, so coarse levels are drawn slightly larger. */
const LEVEL_SCALE = [1, 1.01, 1.08] as const;

let lattice: SphereLattice | null = null;

/** A boulder: fracture planes, a lumpy body, craters and grit, in a mix of its own. */
export function createRock(seed: string): ShapeLevels {
  const rng = new Rng(`rock/${seed}`);
  // From sharp blocks broken off something larger to old rounded lumps full of craters.
  const sharpness = rng.next();
  const planes = createPlanes(rng, rng.int(9, 17), 0.8, 1.06);
  const blend = 0.008 + 0.08 * (1 - sharpness);
  const pits = Array.from({ length: rng.int(4, 14) }, () => {
    const direction = randomUnit(rng);
    const size = 0.1 + 0.42 * rng.next() ** 2.2;
    return { direction, size, depth: size * rng.range(0.2, 0.36) * (1.15 - sharpness * 0.7) };
  });
  const lump = rng.range(0.1, 0.3) * (1.15 - sharpness * 0.75);
  const o = rng.range(-40, 40);
  return buildLevels((x, y, z) => {
    let r = cut(planes, x, y, z, blend, 1.16);
    r += lump * fbm3(x * 1.25 + o, y * 1.25 - o, z * 1.25 + 3, 3);
    // Ridges and steps where layers broke at different depths.
    const ridge = 1 - Math.abs(noise3(x * 2.7 - o, y * 2.7, z * 2.7 + o)) * 2;
    r += 0.05 * ridge;
    const fold = 1 - Math.abs(noise3(x * 6.1 + o, y * 6.1 - o, z * 6.1)) * 2;
    r += 0.02 * fold * Math.abs(fold);
    r += 0.055 * fbm3(x * 6.4 + o, y * 6.4, z * 6.4 - o, 4);
    for (const { direction, size, depth } of pits) {
      const dx = x - direction[0];
      const dy = y - direction[1];
      const dz = z - direction[2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) / size;
      if (d > 1.9) continue;
      r += depth * ((d < 1 ? d * d - 1 : 0) + 0.32 * Math.exp(-((d - 1) ** 2) * 14));
    }
    return r;
  });
}

/** A block of ice: large clean cleavage faces with chipped edges. */
export function createIceBlock(seed: string): ShapeLevels {
  const rng = new Rng(`ice/${seed}`);
  const planes = createPlanes(rng, rng.int(8, 13), 0.76, 1.02);
  const chips = createPlanes(rng, 26, 0.94, 1.1);
  const o = rng.range(-40, 40);
  return buildLevels((x, y, z) => {
    let r = cut(planes, x, y, z, 0.012, 1.15);
    r = Math.min(r, cut(chips, x, y, z, 0.01, 1.2));
    r += 0.035 * fbm3(x * 3 + o, y * 3, z * 3, 3);
    r += 0.012 * noise3(x * 11, y * 11 + o, z * 11);
    return r;
  });
}

/** The rough foot that crystals grow from. */
export function createCrystalRoot(seed: string): ShapeLevels {
  const rng = new Rng(`root/${seed}`);
  const planes = createPlanes(rng, 12, 0.8, 1.05);
  const o = rng.range(-40, 40);
  return buildLevels((x, y, z) => {
    const r = cut(planes, x, y, z, 0.03, 1.15);
    return r + 0.2 * fbm3(x * 2.2 + o, y * 2.2, z * 2.2, 4);
  });
}

interface Plane {
  normal: readonly [number, number, number];
  distance: number;
}

function createPlanes(rng: Rng, count: number, near: number, far: number): Plane[] {
  const planes: Plane[] = [];
  for (let i = 0; i < count; i++) {
    // Best of a few candidates, so the faces spread around the body.
    let best = randomUnit(rng);
    let widest = -1;
    for (let k = 0; k < 6; k++) {
      const candidate = randomUnit(rng);
      let closest = 2;
      for (const { normal } of planes) {
        const cosine =
          normal[0] * candidate[0] + normal[1] * candidate[1] + normal[2] * candidate[2];
        closest = Math.min(closest, 1 - cosine);
      }
      if (closest > widest) {
        widest = closest;
        best = candidate;
      }
    }
    planes.push({ normal: best, distance: rng.range(near, far) });
  }
  return planes;
}

function randomUnit(rng: Rng): readonly [number, number, number] {
  const y = rng.range(-1, 1);
  const angle = rng.range(0, 2 * Math.PI);
  const r = Math.sqrt(1 - y * y);
  return [r * Math.cos(angle), y, r * Math.sin(angle)];
}

/** Radius of the body left when the planes have cut off everything outside them. */
function cut(
  planes: readonly Plane[],
  x: number,
  y: number,
  z: number,
  blend: number,
  limit: number,
): number {
  let r = limit;
  for (const { normal, distance } of planes) {
    const cosine = normal[0] * x + normal[1] * y + normal[2] * z;
    if (cosine < 0.3) continue;
    const reach = distance / cosine;
    // Smooth minimum: rounds the edge between two faces.
    const h = Math.max(blend - Math.abs(r - reach), 0) / blend;
    r = Math.min(r, reach) - h * h * blend * 0.25;
  }
  return r;
}

function buildLevels(radiusOf: RadiusOf): ShapeLevels {
  lattice ??= new SphereLattice();
  const { directions, count, neighbours, triangles } = lattice;
  const radii = new Float32Array(count);
  let sum = 0;
  let largest = 0;
  for (let i = 0; i < count; i++) {
    const r = radiusOf(
      directions[i * 3] ?? 0,
      directions[i * 3 + 1] ?? 0,
      directions[i * 3 + 2] ?? 0,
    );
    radii[i] = r;
    sum += r;
    largest = Math.max(largest, r);
  }
  const scale = Math.min(LARGEST / largest, (MEAN * count) / sum);
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = (radii[i] ?? 0) * scale;
    positions[i * 3] = (directions[i * 3] ?? 0) * r;
    positions[i * 3 + 1] = (directions[i * 3 + 1] ?? 0) * r;
    positions[i * 3 + 2] = (directions[i * 3 + 2] ?? 0) * r;
  }
  const normals = smoothNormals(positions, triangles[0] ?? new Uint32Array());

  // Ground lower than its surroundings gets less light from the sky; edges stand free.
  let blurred = radii;
  const shades = new Float32Array(count * 2);
  for (let pass = 0; pass < 9; pass++) {
    const next = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      let total = blurred[i] ?? 0;
      let parts = 1;
      for (let slot = i * 6; slot < i * 6 + 6; slot++) {
        const other = neighbours[slot] ?? -1;
        if (other < 0) continue;
        total += blurred[other] ?? 0;
        parts++;
      }
      next[i] = total / parts;
    }
    blurred = next;
    if (pass === 1) {
      for (let i = 0; i < count; i++) {
        shades[i * 2 + 1] = clamp01(0.5 + ((radii[i] ?? 0) - (blurred[i] ?? 0)) * 45);
      }
    }
  }
  for (let i = 0; i < count; i++) {
    shades[i * 2] = clamp01(0.74 + ((radii[i] ?? 0) - (blurred[i] ?? 0)) * 9);
  }

  return triangles.map((indices, level) =>
    level === 0
      ? { positions, normals, shades, indices }
      : pick(positions, normals, shades, indices, LEVEL_SCALE[level] ?? 1),
  );
}

/** Keeps only the vertices that a coarse level uses. */
function pick(
  positions: Float32Array,
  normals: Float32Array,
  shades: Float32Array,
  indices: Uint32Array,
  scale: number,
): ShapeMesh {
  const order = new Map<number, number>();
  const mapped = indices.map((index) => {
    const known = order.get(index);
    if (known !== undefined) return known;
    order.set(index, order.size);
    return order.size - 1;
  });
  const mesh: ShapeMesh = {
    positions: new Float32Array(order.size * 3),
    normals: new Float32Array(order.size * 3),
    shades: new Float32Array(order.size * 2),
    indices: mapped,
  };
  for (const [from, to] of order) {
    for (let k = 0; k < 3; k++) {
      mesh.positions[to * 3 + k] = (positions[from * 3 + k] ?? 0) * scale;
    }
    mesh.normals.set(normals.subarray(from * 3, from * 3 + 3), to * 3);
    mesh.shades.set(shades.subarray(from * 2, from * 2 + 2), to * 2);
  }
  return mesh;
}

function smoothNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
  const normals = new Float32Array(positions.length);
  const p = (i: number): number => positions[i] ?? 0;
  for (let t = 0; t < indices.length; t += 3) {
    const a = (indices[t] ?? 0) * 3;
    const b = (indices[t + 1] ?? 0) * 3;
    const c = (indices[t + 2] ?? 0) * 3;
    const ux = p(b) - p(a);
    const uy = p(b + 1) - p(a + 1);
    const uz = p(b + 2) - p(a + 2);
    const vx = p(c) - p(a);
    const vy = p(c + 1) - p(a + 1);
    const vz = p(c + 2) - p(a + 2);
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const i of [a, b, c]) {
      normals[i] = (normals[i] ?? 0) + nx;
      normals[i + 1] = (normals[i + 1] ?? 0) + ny;
      normals[i + 2] = (normals[i + 2] ?? 0) + nz;
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const x = normals[i] ?? 0;
    const y = normals[i + 1] ?? 0;
    const z = normals[i + 2] ?? 0;
    // Outwards, whatever the winding of the lattice is.
    const outside = x * p(i) + y * p(i + 1) + z * p(i + 2) < 0 ? -1 : 1;
    const size = (outside * 1) / (Math.sqrt(x * x + y * y + z * z) || 1);
    normals[i] = x * size;
    normals[i + 1] = y * size;
    normals[i + 2] = z * size;
  }
  return normals;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
