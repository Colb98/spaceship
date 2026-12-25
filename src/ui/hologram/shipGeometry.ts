import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Node } from '@babylonjs/core/node';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';

import { SHIP_PART_NODES, SHIP_PARTS } from '@/contracts/parts';
import type { ShipPartId } from '@/contracts/parts';

/** Meshes of each damageable part. A part may be made of several. */
export type ShipPartMeshes = ReadonlyMap<ShipPartId, readonly AbstractMesh[]>;

/** Shape of one part in the space of the ship, nose +Z. */
export interface PartGeometry {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  /** Sharp edges as pairs of points. */
  edges: Float32Array;
  center: Vector3;
}

/** Edges between faces that meet at a smaller angle than this look like one smooth surface. */
const CREASE_COSINE = Math.cos((44 * Math.PI) / 180);
/** Shorter edges, in metres, are details that turn to mud in a hologram of this size. */
const MIN_EDGE_LENGTH = 0.5;

/**
 * Finds the parts of a ship model by node name (docs/models.md). Meshes below a named node
 * belong to it, which is how the glTF loader splits a node with several materials.
 */
export function collectShipParts(root: TransformNode): Map<ShipPartId, AbstractMesh[]> {
  const partByNode = new Map(SHIP_PARTS.map((part) => [SHIP_PART_NODES[part], part]));
  const result = new Map<ShipPartId, AbstractMesh[]>();
  for (const mesh of root.getChildMeshes(false)) {
    // Instances count as well: the models of the game are made of them.
    if (mesh.getTotalVertices() === 0) continue;
    for (let node: Node | null = mesh; node && node !== root; node = node.parent) {
      const part = partByNode.get(node.name);
      if (part) {
        const list = result.get(part);
        if (list) list.push(mesh);
        else result.set(part, [mesh]);
        break;
      }
    }
  }
  return result;
}

/** Copies the shape of a part, so the hologram does not depend on the model or its materials. */
export function readPartGeometry(
  meshes: readonly AbstractMesh[],
  root: TransformNode,
): PartGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  root.computeWorldMatrix(true);
  const toShip = Matrix.Invert(root.getWorldMatrix());
  for (const mesh of meshes) {
    const from = mesh.getVerticesData(VertexBuffer.PositionKind);
    const directions = mesh.getVerticesData(VertexBuffer.NormalKind);
    const faces = mesh.getIndices();
    if (!from || !faces) continue;
    mesh.computeWorldMatrix(true);
    const matrix = mesh.getWorldMatrix().multiply(toShip);
    const start = positions.length / 3;
    for (let i = 0; i < from.length; i += 3) {
      Vector3.TransformCoordinatesFromFloatsToRef(
        from[i] ?? 0,
        from[i + 1] ?? 0,
        from[i + 2] ?? 0,
        matrix,
        point,
      );
      positions.push(point.x, point.y, point.z);
      Vector3.TransformNormalFromFloatsToRef(
        directions?.[i] ?? 0,
        directions?.[i + 1] ?? 1,
        directions?.[i + 2] ?? 0,
        matrix,
        point,
      );
      point.normalize();
      normals.push(point.x, point.y, point.z);
    }
    for (const index of faces) indices.push(start + index);
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint32Array(indices),
    edges: findCreases(positions, indices),
    center: centerOf(positions),
  };
}

function centerOf(positions: readonly number[]): Vector3 {
  const low = new Vector3(Infinity, Infinity, Infinity);
  const high = new Vector3(-Infinity, -Infinity, -Infinity);
  for (let i = 0; i < positions.length; i += 3) {
    point.set(positions[i] ?? 0, positions[i + 1] ?? 0, positions[i + 2] ?? 0);
    low.minimizeInPlace(point);
    high.maximizeInPlace(point);
  }
  return positions.length > 0 ? Vector3.Center(low, high) : Vector3.Zero();
}

/** Edges where two faces meet at an angle, and open borders. */
function findCreases(positions: readonly number[], indices: readonly number[]): Float32Array {
  // Vertices are split along hard edges, so faces are matched by position instead of index.
  const ids = new Map<string, number>();
  const welded: number[] = [];
  for (let i = 0; i < positions.length; i += 3) {
    const key = [0, 1, 2].map((axis) => Math.round((positions[i + axis] ?? 0) * 500)).join();
    const id = ids.get(key) ?? ids.size;
    ids.set(key, id);
    welded.push(id);
  }

  interface Edge {
    a: number;
    b: number;
    normal: Vector3;
    isCrease: boolean;
    faces: number;
  }
  const edges = new Map<string, Edge>();
  const read = (vertex: number, target: Vector3): Vector3 =>
    target.set(
      positions[vertex * 3] ?? 0,
      positions[vertex * 3 + 1] ?? 0,
      positions[vertex * 3 + 2] ?? 0,
    );
  const [p, q, r] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < indices.length; i += 3) {
    const face = [indices[i] ?? 0, indices[i + 1] ?? 0, indices[i + 2] ?? 0] as const;
    read(face[0], p);
    read(face[1], q);
    read(face[2], r);
    const normal = Vector3.Cross(q.subtract(p), r.subtract(p));
    if (normal.lengthSquared() < 1e-12) continue;
    normal.normalize();
    for (const [a, b] of [
      [face[0], face[1]],
      [face[1], face[2]],
      [face[2], face[0]],
    ] as const) {
      const from = welded[a] ?? 0;
      const to = welded[b] ?? 0;
      const key = from < to ? `${String(from)}_${String(to)}` : `${String(to)}_${String(from)}`;
      const known = edges.get(key);
      if (!known) {
        edges.set(key, { a, b, normal, isCrease: false, faces: 1 });
      } else {
        known.faces++;
        if (Vector3.Dot(known.normal, normal) < CREASE_COSINE) known.isCrease = true;
      }
    }
  }

  const lines: number[] = [];
  for (const edge of edges.values()) {
    if (!edge.isCrease && edge.faces > 1) continue;
    read(edge.a, p);
    read(edge.b, q);
    if (Vector3.Distance(p, q) < MIN_EDGE_LENGTH) continue;
    lines.push(p.x, p.y, p.z, q.x, q.y, q.z);
  }
  return new Float32Array(lines);
}

const point = new Vector3();
