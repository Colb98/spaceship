import type { Material } from '@babylonjs/core/Materials/material';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';

/** Cross-section of a lofted body: place on the axis, half width, height above and below. */
type Section = readonly [z: number, halfWidth: number, top: number, bottom: number, y: number];
/** Cross-section of a wing: place along the span, front, back, height, thickness. */
type Rib = readonly [x: number, front: number, back: number, y: number, thickness: number];

/**
 * Interceptor of the right size with the node names of docs/models.md. It is only for the test
 * page of the interface, which must not wait for the real model.
 */
export function createStandInShip(
  scene: Scene,
  materials: { body: Material | null; glass: Material | null; glow: Material | null },
): TransformNode {
  const root = new TransformNode('standInShip', scene);
  const add = (name: string, shapes: Shape[], material: Material | null): void => {
    const mesh = new Mesh(name, scene);
    toVertexData(shapes).applyToMesh(mesh);
    mesh.convertToFlatShadedMesh();
    mesh.material = material;
    mesh.parent = root;
  };

  add(
    'hull',
    [
      loft(8, 0, [
        [7, 0.1, 0.06, 0.06, -0.3],
        [5.4, 0.62, 0.3, 0.3, -0.22],
        [3.4, 1.02, 0.55, 0.5, -0.12],
        [1, 1.32, 0.85, 0.65, 0],
        [-2, 1.4, 0.95, 0.75, 0],
        [-4.6, 1.15, 0.8, 0.6, 0],
        [-5.4, 0.7, 0.45, 0.35, 0],
      ]),
      loft(4, 0, [
        [-1.4, 0.05, 0.05, 0.1, 0.9],
        [-3.2, 0.12, 0.75, 0.1, 0.8],
        [-5, 0.1, 1.15, 0.1, 0.7],
        [-5.5, 0.05, 1, 0.1, 0.7],
      ]),
    ],
    materials.body,
  );
  add(
    'canopy',
    [
      loft(10, 0, [
        [4.5, 0.08, 0.04, 0.05, 0.16],
        [3.5, 0.52, 0.5, 0.1, 0.28],
        [2.2, 0.68, 0.8, 0.1, 0.45],
        [0.9, 0.56, 0.72, 0.1, 0.62],
        [-0.4, 0.16, 0.3, 0.1, 0.78],
      ]),
    ],
    materials.glass,
  );
  for (const side of [-1, 1]) {
    const suffix = side < 0 ? 'l' : 'r';
    add(
      `wing_${suffix}`,
      [
        wing(side, [
          [1.2, 2.2, -3.6, 0.05, 0.5],
          [3.1, 0.5, -4.2, -0.08, 0.34],
          [5.6, -1.9, -4.7, -0.3, 0.2],
          [6.4, -3, -5, -0.36, 0.1],
        ]),
        wing(side, [
          [6.2, -2.7, -5.1, -0.36, 0.16],
          [6.5, -3.4, -5.4, 0.55, 0.08],
        ]),
      ],
      materials.body,
    );
    add(
      `engine_${suffix}`,
      [
        loft(12, side * 2.1, [
          [-0.8, 0.52, 0.46, 0.46, 0.12],
          [-1.2, 0.86, 0.8, 0.8, 0.12],
          [-3.2, 0.98, 0.92, 0.92, 0.12],
          [-4.9, 0.9, 0.84, 0.84, 0.12],
          [-5.1, 0.66, 0.62, 0.62, 0.12],
          [-6.3, 0.84, 0.8, 0.8, 0.12],
        ]),
      ],
      materials.body,
    );
    const flame = new Mesh(`exhaust_${suffix}`, scene);
    toVertexData([
      loft(12, side * 2.1, [
        [-6.25, 0.66, 0.62, 0.62, 0.12],
        [-6.4, 0.6, 0.56, 0.56, 0.12],
      ]),
    ]).applyToMesh(flame);
    flame.material = materials.glow;
    flame.parent = root;
  }
  add(
    'weapons',
    [-1, 1].flatMap((side) => [
      loft(8, side * 3.9, [
        [2.4, 0.1, 0.1, 0.1, -0.45],
        [0.2, 0.12, 0.12, 0.12, -0.45],
        [0, 0.27, 0.24, 0.26, -0.45],
        [-2.2, 0.27, 0.24, 0.26, -0.45],
        [-2.6, 0.12, 0.1, 0.1, -0.45],
      ]),
      loft(6, side * 0.35, [
        [5.7, 0.07, 0.07, 0.07, -0.72],
        [4.6, 0.09, 0.09, 0.09, -0.72],
        [4.5, 0.2, 0.2, 0.2, -0.72],
        [3.4, 0.22, 0.2, 0.2, -0.7],
      ]),
    ]),
    materials.body,
  );
  return root;
}

interface Shape {
  positions: number[];
  indices: number[];
}

/** Body through ring-shaped sections, closed at both ends. */
function loft(sides: number, x: number, sections: readonly Section[]): Shape {
  const rings = sections.map(([z, halfWidth, top, bottom, y]) =>
    Array.from({ length: sides }, (_, i) => {
      const angle = ((i + 0.5) / sides) * Math.PI * 2;
      const up = Math.sin(angle);
      return [x + Math.cos(angle) * halfWidth, y + up * (up > 0 ? top : bottom), z] as const;
    }),
  );
  return stitch(rings);
}

/** Flat wing through ribs from the root to the tip. `side` is -1 for the left one. */
function wing(side: number, ribs: readonly Rib[]): Shape {
  const rings = ribs.map(([x, front, back, y, thickness]) => {
    const quarter = front + (back - front) * 0.3;
    const rear = front + (back - front) * 0.72;
    const h = thickness / 2;
    return [
      [side * x, y, front],
      [side * x, y + h, quarter],
      [side * x, y + h * 0.8, rear],
      [side * x, y, back],
      [side * x, y - h * 0.8, rear],
      [side * x, y - h, quarter],
    ] as const;
  });
  return stitch(rings);
}

function stitch(rings: readonly (readonly (readonly [number, number, number])[])[]): Shape {
  const positions = rings.flat(2);
  const sides = rings[0]?.length ?? 0;
  const indices: number[] = [];
  for (let ring = 0; ring + 1 < rings.length; ring++) {
    for (let i = 0; i < sides; i++) {
      const a = ring * sides + i;
      const b = ring * sides + ((i + 1) % sides);
      indices.push(a, b, a + sides, b, b + sides, a + sides);
    }
  }
  const last = (rings.length - 1) * sides;
  for (let i = 1; i + 1 < sides; i++) {
    indices.push(0, i + 1, i, last, last + i, last + i + 1);
  }
  return { positions, indices };
}

function toVertexData(shapes: readonly Shape[]): VertexData {
  const data = new VertexData();
  const positions: number[] = [];
  const indices: number[] = [];
  for (const shape of shapes) {
    const start = positions.length / 3;
    positions.push(...shape.positions);
    indices.push(...shape.indices.map((index) => index + start));
  }
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  return data;
}
