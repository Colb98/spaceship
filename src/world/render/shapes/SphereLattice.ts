/** Triangles per edge of the icosahedron at each level of detail. All divide the first. */
export const LATTICE_LEVELS = [30, 10, 3] as const;

const T = (1 + Math.sqrt(5)) / 2;
// prettier-ignore
const CORNERS = [
  -1, T, 0, 1, T, 0, -1, -T, 0, 1, -T, 0, 0, -1, T, 0, 1, T,
  0, -1, -T, 0, 1, -T, T, 0, -1, T, 0, 1, -T, 0, -1, -T, 0, 1,
];
// prettier-ignore
const FACES = [
  0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
  3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
];

/**
 * Evenly divided sphere. The coarse levels use a subset of the vertices of the finest one, so a
 * shape computed once fits all levels and nothing moves when the level changes.
 */
export class SphereLattice {
  /** Unit directions, three numbers per vertex. */
  readonly directions: Float32Array;
  /** Triangles of each level, as indices into `directions`. */
  readonly triangles: readonly Uint32Array[];
  /** Up to six neighbours per vertex, -1 for none. */
  readonly neighbours: Int32Array;
  readonly count: number;

  constructor() {
    const finest = LATTICE_LEVELS[0];
    const directions: number[] = [];
    const known = new Map<string, number>();
    const faces: number[][] = [];
    for (let f = 0; f < 60; f += 3) {
      const a = corner(FACES[f] ?? 0);
      const b = corner(FACES[f + 1] ?? 0);
      const c = corner(FACES[f + 2] ?? 0);
      const grid: number[] = [];
      for (let i = 0; i <= finest; i++) {
        for (let j = 0; j <= finest - i; j++) {
          const k = finest - i - j;
          const x = (a[0] * k + b[0] * i + c[0] * j) / finest;
          const y = (a[1] * k + b[1] * i + c[1] * j) / finest;
          const z = (a[2] * k + b[2] * i + c[2] * j) / finest;
          const size = Math.sqrt(x * x + y * y + z * z);
          const key = [x, y, z].map((v) => Math.round((v / size) * 1e4)).join();
          let index = known.get(key);
          if (index === undefined) {
            index = directions.length / 3;
            directions.push(x / size, y / size, z / size);
            known.set(key, index);
          }
          grid[i * (finest + 1) + j] = index;
        }
      }
      faces.push(grid);
    }
    this.directions = new Float32Array(directions);
    this.count = directions.length / 3;
    this.triangles = LATTICE_LEVELS.map((level) => {
      const step = finest / level;
      const indices: number[] = [];
      for (const grid of faces) {
        const at = (i: number, j: number): number => grid[i * step * (finest + 1) + j * step] ?? 0;
        for (let i = 0; i < level; i++) {
          for (let j = 0; j < level - i; j++) {
            indices.push(at(i, j), at(i + 1, j), at(i, j + 1));
            if (j < level - i - 1) indices.push(at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
          }
        }
      }
      return new Uint32Array(indices);
    });

    this.neighbours = new Int32Array(this.count * 6).fill(-1);
    const link = (from: number, to: number): void => {
      for (let slot = from * 6; slot < from * 6 + 6; slot++) {
        if (this.neighbours[slot] === to) return;
        if (this.neighbours[slot] === -1) {
          this.neighbours[slot] = to;
          return;
        }
      }
    };
    const fine = this.triangles[0] ?? new Uint32Array();
    for (let i = 0; i < fine.length; i += 3) {
      const a = fine[i] ?? 0;
      const b = fine[i + 1] ?? 0;
      const c = fine[i + 2] ?? 0;
      link(a, b);
      link(b, a);
      link(b, c);
      link(c, b);
      link(c, a);
      link(a, c);
    }
  }
}

function corner(index: number): [number, number, number] {
  return [CORNERS[index * 3] ?? 0, CORNERS[index * 3 + 1] ?? 0, CORNERS[index * 3 + 2] ?? 0];
}
