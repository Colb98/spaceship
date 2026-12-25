import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';

import { HULL_MASK_KIND } from '@/view/materials/HullMaterial';

/** Surface codes of the hull material, see docs/models.md. */
export const SURFACE = {
  metal: 0,
  primary: 1,
  secondary: 2,
  machinery: 3,
  accent: 4,
  rubber: 5,
  nozzle: 6,
} as const;

/** Codes of faces that shine. */
export const LIGHT = { strip: 0, engine: 1, lamp: 2, signal: 3 } as const;

export interface Finish {
  code: number;
  /** Shade of the plate, 0 to 15. */
  tone?: number;
  /** Light from the surroundings that reaches the surface, 0 to 1. */
  open?: number;
  /** Above 0 the face is a light of this strength. */
  light?: number;
}

/** Right, up and front of a flat piece. All unit vectors. */
export interface Frame {
  u: Vector3;
  v: Vector3;
  n: Vector3;
}

/** Builds hard-surface geometry with the vertex data that `HullMaterial` reads. */
export class HullMeshBuilder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly mask: number[] = [];
  private readonly indices: number[] = [];

  get triangles(): number {
    return this.indices.length / 3;
  }

  /** Flat four-sided face. The normal decides which side is the front. */
  quad(
    a: Vector3,
    b: Vector3,
    c: Vector3,
    d: Vector3,
    normal: Vector3,
    finish: Finish,
    wear = 0,
  ): void {
    const first = this.positions.length / 3;
    b.subtractToRef(a, alongU).normalize();
    Vector3.CrossToRef(normal, alongU, alongV);
    for (const p of [a, b, c, d]) {
      this.vertex(p, normal, Vector3.Dot(p, alongU), Vector3.Dot(p, alongV), finish, wear);
    }
    b.subtractToRef(a, edgeA);
    c.subtractToRef(a, edgeB);
    Vector3.CrossToRef(edgeA, edgeB, turned);
    // Babylon's front faces wind clockwise around their normal.
    if (Vector3.Dot(turned, normal) < 0) {
      this.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    } else {
      this.indices.push(first, first + 2, first + 1, first, first + 3, first + 2);
    }
  }

  /** Same face seen from both sides. */
  sheet(
    a: Vector3,
    b: Vector3,
    c: Vector3,
    d: Vector3,
    normal: Vector3,
    finish: Finish,
    wear = 0,
  ): void {
    this.quad(a, b, c, d, normal, finish, wear);
    this.quad(a, b, c, d, normal.negate(), finish, wear);
  }

  /** Armour plate with a worn bevel, standing `height` above its centre. No underside. */
  plate(
    center: Vector3,
    { u, v, n }: Frame,
    halfU: number,
    halfV: number,
    height: number,
    bevel: number,
    finish: Finish,
  ): void {
    const at = (s: number, t: number, h: number): Vector3 =>
      new Vector3(
        center.x + u.x * s + v.x * t + n.x * h,
        center.y + u.y * s + v.y * t + n.y * h,
        center.z + u.z * s + v.z * t + n.z * h,
      );
    const iu = halfU - bevel;
    const iv = halfV - bevel;
    const low = height - bevel;
    const top = [
      at(-iu, -iv, height),
      at(iu, -iv, height),
      at(iu, iv, height),
      at(-iu, iv, height),
    ];
    const rim = [
      at(-halfU, -halfV, low),
      at(halfU, -halfV, low),
      at(halfU, halfV, low),
      at(-halfU, halfV, low),
    ];
    const base = [
      at(-halfU, -halfV, 0),
      at(halfU, -halfV, 0),
      at(halfU, halfV, 0),
      at(-halfU, halfV, 0),
    ];
    this.quad(pick(top, 0), pick(top, 1), pick(top, 2), pick(top, 3), n, finish);
    const outward = [v.negate(), u, v, u.negate()];
    const side: Finish = { ...finish, open: (finish.open ?? 1) * 0.6 };
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const out = outward[i] ?? n;
      this.quad(
        pick(rim, i),
        pick(rim, j),
        pick(top, j),
        pick(top, i),
        out.add(n).normalize(),
        finish,
        1,
      );
      if (low > 0.02) {
        this.quad(pick(base, i), pick(base, j), pick(rim, j), pick(rim, i), out, side);
      }
    }
  }

  /** Closed box with bevelled edges, or with sharp ones when `bevel` is 0. */
  box(center: Vector3, { u, v, n }: Frame, half: Vector3, bevel: number, finish: Finish): void {
    const axes = [u, v, n];
    const size = [half.x, half.y, half.z];
    const at = (x: number, y: number, z: number): Vector3 =>
      center.add(u.scale(x)).addInPlace(v.scale(y)).addInPlace(n.scale(z));
    for (let k = 0; k < 3; k++) {
      const axis = axes[k] ?? n;
      const a = (k + 1) % 3;
      const b = (k + 2) % 3;
      const place = (
        s: number,
        sa: number,
        sb: number,
        cutA: number,
        cutB: number,
        cutK: number,
      ): Vector3 => {
        const p = [0, 0, 0];
        p[k] = s * ((size[k] ?? 0) - cutK);
        p[a] = sa * ((size[a] ?? 0) - cutA);
        p[b] = sb * ((size[b] ?? 0) - cutB);
        return at(p[0] ?? 0, p[1] ?? 0, p[2] ?? 0);
      };
      for (const s of [-1, 1]) {
        const face = (sa: number, sb: number): Vector3 => place(s, sa, sb, bevel, bevel, 0);
        this.quad(face(-1, -1), face(1, -1), face(1, 1), face(-1, 1), axis.scale(s), finish);
      }
      if (bevel <= 0) continue;
      // The four edges that run along this axis.
      const axisA = axes[a] ?? n;
      const axisB = axes[b] ?? n;
      for (const sa of [-1, 1]) {
        for (const sb of [-1, 1]) {
          const normal = axisA.scale(sa).addInPlace(axisB.scale(sb)).normalize();
          this.quad(
            place(-1, sa, sb, 0, bevel, bevel),
            place(1, sa, sb, 0, bevel, bevel),
            place(1, sa, sb, bevel, 0, bevel),
            place(-1, sa, sb, bevel, 0, bevel),
            normal,
            finish,
            1,
          );
        }
      }
    }
  }

  /**
   * Girder with two flanges and a web. `up` is the direction across its height. Only girders
   * that ships pass closely are worth the bevels.
   */
  girder(
    from: Vector3,
    to: Vector3,
    up: Vector3,
    size: number,
    finish: Finish,
    isDetailed = false,
  ): void {
    const along = to.subtract(from);
    const length = along.length();
    const n = along.scale(1 / length);
    const u = Vector3.Cross(up, n).normalize();
    const v = Vector3.Cross(n, u);
    const middle = Vector3.Center(from, to);
    const frame = { u, v, n };
    const flange = new Vector3(size * 0.72, size * 0.13, length / 2);
    const bevel = isDetailed ? size * 0.05 : 0;
    this.box(middle.add(v.scale(size * 0.87)), frame, flange, bevel, finish);
    this.box(middle.subtract(v.scale(size * 0.87)), frame, flange, bevel, finish);
    const web = { ...finish, open: (finish.open ?? 1) * 0.7 };
    const at = (s: number, t: number, z: number): Vector3 =>
      middle.add(u.scale(s)).addInPlace(v.scale(t)).addInPlace(n.scale(z));
    const h = size * 0.75;
    const l = length / 2;
    this.sheet(at(0, -h, -l), at(0, -h, l), at(0, h, l), at(0, h, -l), u, web);
    const stiffeners = Math.floor(length / (size * (isDetailed ? 5 : 9)));
    const w = size * 0.6;
    for (let i = 1; i < stiffeners; i++) {
      const z = (i / stiffeners - 0.5) * length;
      this.sheet(at(-w, -h, z), at(w, -h, z), at(w, h, z), at(-w, h, z), n, web);
    }
  }

  /** Round tube along a line of points, with smooth shading and no ends. */
  tube(points: readonly Vector3[], radius: number, sides: number, finish: Finish): void {
    const rings: number[] = [];
    const side = new Vector3();
    let travelled = 0;
    points.forEach((point, i) => {
      const before = points[Math.max(i - 1, 0)] ?? point;
      const after = points[Math.min(i + 1, points.length - 1)] ?? point;
      const along = after.subtract(before).normalize();
      if (i === 0) {
        const helper = Math.abs(along.y) < 0.9 ? Vector3.Up() : Vector3.Right();
        Vector3.CrossToRef(helper, along, side);
      } else {
        travelled += Vector3.Distance(point, before);
        // Carried along the line, so the tube does not twist.
        side.subtractInPlace(along.scale(Vector3.Dot(side, along)));
      }
      side.normalize();
      const other = Vector3.Cross(along, side);
      rings.push(this.positions.length / 3);
      for (let k = 0; k <= sides; k++) {
        const angle = (k / sides) * 2 * Math.PI;
        const normal = side.scale(Math.cos(angle)).addInPlace(other.scale(Math.sin(angle)));
        const at = point.add(normal.scale(radius));
        this.vertex(at, normal, (k / sides) * 2 * Math.PI * radius, travelled, finish, 0);
      }
    });
    for (let i = 1; i < rings.length; i++) {
      const a = rings[i - 1] ?? 0;
      const b = rings[i] ?? 0;
      for (let k = 0; k < sides; k++) {
        this.indices.push(a + k, a + k + 1, b + k, a + k + 1, b + k + 1, b + k);
      }
    }
  }

  /** Straight round part between two radii, optionally with a wall seen from inside. */
  cone(
    from: Vector3,
    to: Vector3,
    radiusFrom: number,
    radiusTo: number,
    sides: number,
    finish: Finish,
    options: { isInside?: boolean; wear?: number } = {},
  ): void {
    const along = to.subtract(from);
    const length = along.length();
    along.scaleInPlace(1 / length);
    const helper = Math.abs(along.y) < 0.9 ? Vector3.Up() : Vector3.Right();
    const u = Vector3.Cross(helper, along).normalize();
    const v = Vector3.Cross(along, u);
    const lean = (radiusFrom - radiusTo) / length;
    const flip = options.isInside ? -1 : 1;
    const first = this.positions.length / 3;
    for (let k = 0; k <= sides; k++) {
      const angle = (k / sides) * 2 * Math.PI;
      const out = u.scale(Math.cos(angle)).addInPlace(v.scale(Math.sin(angle)));
      const normal = out.add(along.scale(lean)).normalize().scaleInPlace(flip);
      const arc = (k / sides) * Math.PI * (radiusFrom + radiusTo);
      this.vertex(from.add(out.scale(radiusFrom)), normal, arc, 0, finish, options.wear ?? 0);
      this.vertex(to.add(out.scale(radiusTo)), normal, arc, length, finish, options.wear ?? 0);
    }
    for (let k = 0; k < sides; k++) {
      const a = first + k * 2;
      if (options.isInside) this.indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      else this.indices.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
    }
  }

  /** Changes the light from the surroundings of every vertex, for example by its place. */
  shade(factor: (x: number, y: number, z: number, nx: number, ny: number) => number): void {
    for (let i = 0; i < this.mask.length / 4; i++) {
      const k = i * 3;
      const share = factor(
        this.positions[k] ?? 0,
        this.positions[k + 1] ?? 0,
        this.positions[k + 2] ?? 0,
        this.normals[k] ?? 0,
        this.normals[k + 1] ?? 0,
      );
      this.mask[i * 4] = Math.round((this.mask[i * 4] ?? 0) * Math.min(1, Math.max(0, share)));
    }
  }

  /**
   * Orders the triangles along z. Ships fly along +z, so near walls are drawn first and hide
   * the far ones from the expensive surface shader.
   */
  sortAlongZ(): void {
    const { indices, positions } = this;
    const count = indices.length / 3;
    const depth = new Float32Array(count);
    for (let t = 0; t < count; t++) {
      for (let k = 0; k < 3; k++) {
        depth[t] = (depth[t] ?? 0) + (positions[(indices[t * 3 + k] ?? 0) * 3 + 2] ?? 0);
      }
    }
    const order = Array.from({ length: count }, (_, t) => t);
    order.sort((a, b) => (depth[a] ?? 0) - (depth[b] ?? 0));
    const sorted = order.flatMap((t) => [
      indices[t * 3] ?? 0,
      indices[t * 3 + 1] ?? 0,
      indices[t * 3 + 2] ?? 0,
    ]);
    for (const [i, index] of sorted.entries()) indices[i] = index;
  }

  build(name: string, scene: Scene): Mesh {
    const mesh = new Mesh(name, scene);
    const data = new VertexData();
    data.positions = new Float32Array(this.positions);
    data.normals = new Float32Array(this.normals);
    data.uvs = new Float32Array(this.uvs);
    data.indices = new Uint32Array(this.indices);
    data.applyToMesh(mesh);
    mesh.setVerticesBuffer(
      new VertexBuffer(scene.getEngine(), new Uint8Array(this.mask), HULL_MASK_KIND, {
        updatable: false,
        stride: 4,
        size: 4,
        type: VertexBuffer.UNSIGNED_BYTE,
        normalized: true,
        useBytes: true,
        takeBufferOwnership: true,
      }),
    );
    mesh.isPickable = false;
    return mesh;
  }

  private vertex(
    p: Vector3,
    normal: Vector3,
    s: number,
    t: number,
    { code, tone = 7, open = 1, light = 0 }: Finish,
    wear: number,
  ): void {
    this.positions.push(p.x, p.y, p.z);
    this.normals.push(normal.x, normal.y, normal.z);
    this.uvs.push(s, t);
    this.mask.push(
      Math.round(Math.min(1, Math.max(0, open)) * 255),
      Math.round(wear * 255),
      code * 16 + Math.round(tone),
      Math.round(Math.min(1, light) * 255),
    );
  }
}

function pick(points: readonly Vector3[], index: number): Vector3 {
  return points[index] ?? Vector3.Zero();
}

const alongU = new Vector3();
const alongV = new Vector3();
const edgeA = new Vector3();
const edgeB = new Vector3();
const turned = new Vector3();
