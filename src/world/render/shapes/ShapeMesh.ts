/** Geometry of one level of detail of an obstacle, in units of its collision radius. */
export interface ShapeMesh {
  positions: Float32Array;
  normals: Float32Array;
  /** Per vertex: openness to the sky from 0 to 1, and a mask whose meaning depends on the material. */
  shades: Float32Array;
  indices: Uint32Array;
  /** Per vertex, only for crystals: the prism it belongs to, see `Cut`. */
  cuts?: Float32Array;
}

/** Floats per vertex in `cuts`. */
export const CUT_STRIDE = 12;

/**
 * The whole prism that a facet belongs to, for the shader to follow light through it. Base and
 * length, axis and radius, then turn and lean of the tip. All zero for what is not transparent.
 */
export type Cut = readonly [
  ...base: Point,
  length: number,
  ...axis: Point,
  radius: number,
  turn: number,
  leanU: number,
  leanV: number,
  unused: number,
];

/** All levels of one shape, finest first. */
export type ShapeLevels = readonly ShapeMesh[];

/** Collects flat-shaded polygons. */
export class MeshBuffer {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly shades: number[] = [];
  private readonly indices: number[] = [];
  private readonly cuts: number[] = [];
  /** Goes with every vertex that is added from now on. */
  cut: Cut | null = null;

  get triangleCount(): number {
    return this.indices.length / 3;
  }

  /** Adds a flat convex polygon. Its normal points away from `inside`, or follows the winding. */
  polygon(points: readonly Point[], open: readonly number[], mask: number, inside?: Point): void {
    const [a, b, c] = points;
    if (!a || !b || !c) return;
    let n = unit(crossOf(minus(b, a), minus(c, a)));
    let order = points;
    let shade = open;
    if (inside && dotOf(n, minus(a, inside)) < 0) {
      n = [-n[0], -n[1], -n[2]];
      order = [...points].reverse();
      shade = [...open].reverse();
    }
    this.add(order, n, shade, mask);
  }

  private add(points: readonly Point[], n: Point, open: readonly number[], mask: number): void {
    const first = this.positions.length / 3;
    points.forEach((p, i) => {
      this.positions.push(...p);
      this.normals.push(...n);
      this.shades.push(open[i] ?? 1, mask);
      if (this.cut) this.cuts.push(...this.cut);
    });
    for (let i = 1; i < points.length - 1; i++) {
      this.indices.push(first, first + i, first + i + 1);
    }
  }

  /** Copies another mesh into this one. */
  append(mesh: ShapeMesh, scale: number): void {
    const first = this.positions.length / 3;
    for (const p of mesh.positions) this.positions.push(p * scale);
    this.normals.push(...mesh.normals);
    this.shades.push(...mesh.shades);
    if (this.cut) for (let i = 0; i < mesh.positions.length / 3; i++) this.cuts.push(...this.cut);
    for (const i of mesh.indices) this.indices.push(first + i);
  }

  build(): ShapeMesh {
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      shades: new Float32Array(this.shades),
      indices: new Uint32Array(this.indices),
      ...(this.cuts.length > 0 && { cuts: new Float32Array(this.cuts) }),
    };
  }
}

export type Point = readonly [number, number, number];

export const plus = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const minus = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const times = (a: Point, s: number): Point => [a[0] * s, a[1] * s, a[2] * s];
export const dotOf = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const crossOf = (a: Point, b: Point): Point => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: Point): Point => times(a, 1 / (Math.sqrt(dotOf(a, a)) || 1));
/** Two unit vectors across a unit vector. */
export function framePoint(n: Point): [Point, Point] {
  const u = unit(crossOf(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], n));
  return [u, crossOf(n, u)];
}
