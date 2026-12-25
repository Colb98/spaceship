import { Rng } from '@/core/Rng';

import { crossOf, framePoint, MeshBuffer, plus, times, unit } from './ShapeMesh';
import type { Point, ShapeLevels } from './ShapeMesh';

/** What the surface is made of; the shader paints by it. */
const HULL = 0;
const FRAME = 0.35;
const BURNT = 0.65;
const HOT = 1;

type Part = (mesh: MeshBuffer) => void;

/** Parts of a wreck. `level` is the coarsest level of detail that still shows the part. */
class Assembly {
  private readonly parts: { part: Part; level: number }[] = [];

  add(level: number, part: Part): void {
    this.parts.push({ part, level });
  }

  build(): ShapeLevels {
    return [0, 1, 2].map((wanted) => {
      const mesh = new MeshBuffer();
      for (const { part, level } of this.parts) if (level >= wanted) part(mesh);
      return mesh.build();
    });
  }
}

/** A torn piece of an old warship. Kinds take turns with the variant number. */
export function createWreck(seed: string, variant: number): ShapeLevels {
  const rng = new Rng(`wreck/${seed}`);
  const assembly = new Assembly();
  const kinds = [hullSection, wingStump, engineBlock, keelTruss];
  kinds[variant % kinds.length]?.(assembly, rng);
  return assembly.build();
}

/** Box from its centre, three unit axes and half sizes. */
function box(
  mesh: MeshBuffer,
  center: Point,
  axes: readonly [Point, Point, Point],
  half: Point,
  mask: number,
  open = 1,
): void {
  const at = (x: number, y: number, z: number): Point =>
    plus(
      center,
      plus(
        times(axes[0], x * half[0]),
        plus(times(axes[1], y * half[1]), times(axes[2], z * half[2])),
      ),
    );
  const shade = [open, open, open, open];
  for (const s of [-1, 1]) {
    mesh.polygon([at(s, -1, -1), at(s, 1, -1), at(s, 1, 1), at(s, -1, 1)], shade, mask, center);
    mesh.polygon([at(-1, s, -1), at(1, s, -1), at(1, s, 1), at(-1, s, 1)], shade, mask, center);
    mesh.polygon([at(-1, -1, s), at(1, -1, s), at(1, 1, s), at(-1, 1, s)], shade, mask, center);
  }
}

function beam(
  mesh: MeshBuffer,
  from: Point,
  to: Point,
  width: number,
  mask: number,
  open = 0.8,
): void {
  const along: Point = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const length = Math.sqrt(along[0] ** 2 + along[1] ** 2 + along[2] ** 2);
  const axis = unit(along);
  const [u, v] = framePoint(axis);
  box(
    mesh,
    plus(from, times(along, 0.5)),
    [axis, u, v],
    [length / 2, width, width * 0.6],
    mask,
    open,
  );
}

/** Tube or cone between two rings, optionally closed. */
function tube(
  mesh: MeshBuffer,
  from: Point,
  axis: Point,
  length: number,
  r0: number,
  r1: number,
  sides: number,
  mask: number,
  options: { capped?: boolean; inside?: number } = {},
): void {
  const [u, v] = framePoint(axis);
  const point = (h: number, r: number, i: number): Point => {
    const a = (i / sides) * 2 * Math.PI;
    return plus(
      plus(from, times(axis, h)),
      plus(times(u, Math.cos(a) * r), times(v, Math.sin(a) * r)),
    );
  };
  const middle = plus(from, times(axis, length / 2));
  for (let i = 0; i < sides; i++) {
    const quad = [
      point(0, r0, i),
      point(0, r0, i + 1),
      point(length, r1, i + 1),
      point(length, r1, i),
    ];
    mesh.polygon(quad, [1, 1, 1, 1], mask, middle);
    if (options.inside !== undefined) {
      // The wall seen from within: same quad, turned around and a little smaller.
      const k = 0.93;
      const inner = [
        point(0, r0 * k, i + 1),
        point(0, r0 * k, i),
        point(length, r1 * k, i),
        point(length, r1 * k, i + 1),
      ];
      const [a, b, c] = inner;
      if (a && b && c) {
        const outside = plus(a, times(unit(plus(a, times(middle, -1))), 1));
        mesh.polygon(inner, [0.15, 0.15, 0.6, 0.6], options.inside, outside);
      }
    }
  }
  if (options.capped) {
    for (const [h, r] of [
      [0, r0],
      [length, r1],
    ] as const) {
      const cap = Array.from({ length: sides }, (_, i) => point(h, r, i));
      mesh.polygon(
        cap,
        cap.map(() => 0.9),
        mask,
        middle,
      );
    }
  }
}

/** Part of a ship's round hull, torn open, with its ribs, decks and pipes showing. */
function hullSection(assembly: Assembly, rng: Rng): void {
  const radius = rng.range(0.58, 0.72);
  const length = rng.range(1.2, 1.5);
  const columns = 20;
  const covered = rng.range(0.6, 0.85);
  const first = rng.range(0, 1);
  const point = (h: number, a: number, r: number): Point => [
    Math.cos(a * 2 * Math.PI) * r,
    h,
    Math.sin(a * 2 * Math.PI) * r,
  ];
  const rows = 6;
  let low = rng.range(0.65, 1);
  let high = rng.range(0.65, 1);
  for (let i = 0; i < columns * covered; i++) {
    // Neighbouring strips tear at similar places, with a jump now and then.
    low = tear(rng, low);
    high = tear(rng, high);
    const a0 = first + i / columns;
    const a1 = first + (i + 1) / columns;
    for (let j = 0; j < rows; j++) {
      const h0 = Math.max((j / rows - 0.5) * length, (-low * length) / 2);
      const h1 = Math.min(((j + 1) / rows - 0.5) * length, (high * length) / 2);
      if (h1 - h0 < 0.02 || rng.chance(0.07)) continue;
      const lift = rng.chance(0.3) ? rng.range(0.008, 0.022) : 0;
      const isEdge = h0 <= (-low * length) / 2 + 1e-3 || h1 >= (high * length) / 2 - 1e-3;
      assembly.add(isEdge && rng.chance(0.3) ? 1 : 2, (mesh) => {
        const outer = radius + lift;
        const inner = radius - 0.035;
        const corners = [
          point(h0, a0, outer),
          point(h0, a1, outer),
          point(h1, a1, outer),
          point(h1, a0, outer),
        ];
        mesh.polygon(corners, [1, 1, 1, 1], HULL, [0, (h0 + h1) / 2, 0]);
        const back = [
          point(h0, a1, inner),
          point(h0, a0, inner),
          point(h1, a0, inner),
          point(h1, a1, inner),
        ];
        const beyond = point((h0 + h1) / 2, (a0 + a1) / 2, radius * 3);
        mesh.polygon(back, [0.45, 0.45, 0.45, 0.45], BURNT, beyond);
        const rim = (p: Point, q: Point, r: Point, s: Point, mask: number): void => {
          mesh.polygon(
            [p, q, r, s],
            [0.9, 0.9, 0.6, 0.6],
            mask,
            point((h0 + h1) / 2, (a0 + a1) / 2, radius - 0.017),
          );
        };
        const [o0, o1, o2, o3] = corners;
        const [b1, b0, b3, b2] = back;
        if (!o0 || !o1 || !o2 || !o3 || !b0 || !b1 || !b2 || !b3) return;
        const edgeMask = isEdge ? HOT : FRAME;
        rim(o0, o1, b1, b0, edgeMask);
        rim(o2, o3, b3, b2, edgeMask);
        rim(o1, o2, b2, b1, FRAME);
        rim(o3, o0, b0, b3, FRAME);
      });
    }
  }
  // Ribs run on where the plates are gone.
  for (let k = 0; k < 5; k++) {
    const h = (k / 4 - 0.5) * length * 0.92;
    const reach = rng.range(0.7, 0.98);
    const start = first - rng.range(0, 0.1);
    for (let i = 0; i < 16 * reach; i++) {
      const from = point(h, start + i / 16, radius - 0.075);
      const to = point(h, start + (i + 1) / 16, radius - 0.075);
      assembly.add(1, (mesh) => {
        beam(mesh, from, to, 0.028, FRAME, 0.65);
      });
    }
  }
  for (let k = 0; k < 2; k++) {
    const y = (k - 0.5) * radius * 0.75;
    const tilt = rng.range(-0.1, 0.1);
    const half: Point = [radius * rng.range(0.55, 0.8), 0.018, length * rng.range(0.3, 0.44)];
    assembly.add(2, (mesh) => {
      box(mesh, [0, 0, y], [unit([1, tilt, 0]), [0, 0, 1], [0, 1, 0]], half, FRAME, 0.5);
    });
  }
  for (let k = 0; k < 7; k++) {
    const a = rng.next();
    const r = radius * rng.range(0.3, 0.86);
    const reach = rng.range(0.35, 0.7) * length;
    const width = rng.range(0.012, 0.035);
    const bend = rng.range(-0.12, 0.12);
    assembly.add(1, (mesh) => {
      const from = point(-reach / 2, a, r);
      const to = point(reach / 2, a + bend, r);
      const axis = unit([to[0] - from[0], to[1] - from[1], to[2] - from[2]]);
      tube(mesh, from, axis, reach, width, width, 7, k % 3 === 0 ? BURNT : FRAME, { capped: true });
    });
  }
  scatterFittings(assembly, rng, 46, (a, h) => ({
    at: point(h * length * 0.42, first + a * covered, radius + 0.008),
    out: point(0, first + a * covered, 1),
  }));
}

function tear(rng: Rng, value: number): number {
  const next = rng.chance(0.2) ? rng.range(0.35, 1) : value + rng.range(-0.14, 0.14);
  return Math.min(1, Math.max(0.3, next));
}

/** Small boxes and domes on the outer skin: hatches, sensors, vents. */
function scatterFittings(
  assembly: Assembly,
  rng: Rng,
  count: number,
  place: (a: number, h: number) => { at: Point; out: Point },
): void {
  for (let i = 0; i < count; i++) {
    const { at, out } = place(rng.next(), rng.range(-1, 1));
    const [u, v] = framePoint(unit(out));
    const half: Point = [rng.range(0.012, 0.06), rng.range(0.006, 0.022), rng.range(0.012, 0.075)];
    const mask = rng.chance(0.25) ? FRAME : HULL;
    assembly.add(0, (mesh) => {
      box(mesh, at, [u, unit(out), v], half, mask);
    });
  }
}

/** Root of a wing: a thick tapering slab, its end torn off with the spars sticking out. */
function wingStump(assembly: Assembly, rng: Rng): void {
  const strips = 12;
  const chord = rng.range(0.62, 0.78);
  const thick = rng.range(0.17, 0.24);
  let span = rng.range(0.6, 0.95);
  const bend = rng.range(-0.25, 0.25);
  const at = (x: number, z: number, side: number): Point => {
    const s = (x + 0.75) / 1.6;
    const h = thick * (1 - 0.55 * s) * Math.sqrt(Math.max(1 - (z / chord) ** 2, 0.03));
    return [x, side * h + bend * s * s, z];
  };
  for (let i = 0; i < strips; i++) {
    span = Math.min(0.95, Math.max(0.1, span + rng.range(-0.28, 0.28)));
    const z0 = (i / strips - 0.5) * 2 * chord;
    const z1 = ((i + 1) / strips - 0.5) * 2 * chord;
    const end = span;
    const cells = 5;
    for (const side of [-1, 1]) {
      for (let j = 0; j < cells; j++) {
        if (rng.chance(0.08)) continue;
        const x0 = -0.75 + ((end + 0.75) * j) / cells;
        const x1 = -0.75 + ((end + 0.75) * (j + 1)) / cells;
        assembly.add(2, (mesh) => {
          const quad = [at(x0, z0, side), at(x1, z0, side), at(x1, z1, side), at(x0, z1, side)];
          const middle: Point = [(x0 + x1) / 2, bend * 0.2 - side * 0.5, (z0 + z1) / 2];
          mesh.polygon(quad, [1, 1, 1, 1], HULL, middle);
          // Inner side of the skin, seen through holes.
          const lower = quad.map((p): Point => [p[0], p[1] - side * 0.02, p[2]]);
          mesh.polygon(lower, [0.4, 0.4, 0.4, 0.4], BURNT, [middle[0], side * 3, middle[2]]);
        });
      }
    }
    assembly.add(1, (mesh) => {
      const a = at(end, z0, 1);
      const b = at(end, z1, 1);
      const c = at(end, z1, -1);
      const d = at(end, z0, -1);
      mesh.polygon([a, b, c, d], [0.7, 0.7, 0.7, 0.7], HOT, [end - 1, 0, 0]);
    });
  }
  for (let k = 0; k < 5; k++) {
    const z = (k / 4 - 0.5) * chord * 1.5;
    const reach = rng.range(0.7, 1.02);
    const droop = rng.range(-0.06, 0.06);
    assembly.add(1, (mesh) => {
      beam(mesh, [-0.7, 0, z], [reach, bend + droop, z * 0.9], 0.032, FRAME);
    });
  }
  // The root block that once sat in the hull.
  assembly.add(2, (mesh) => {
    box(
      mesh,
      [-0.72, 0, 0],
      [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      [0.16, thick * 1.5, chord * 0.86],
      BURNT,
      0.8,
    );
  });
  const podZ = rng.range(-0.3, 0.3);
  assembly.add(2, (mesh) => {
    tube(mesh, [-0.1, -thick * 1.5, podZ - 0.42], [0, 0, 1], 0.8, 0.15, 0.19, 14, HULL, {
      capped: true,
    });
  });
  assembly.add(1, (mesh) => {
    tube(mesh, [-0.1, -thick * 1.5, podZ + 0.38], [0, 0, 1], 0.17, 0.12, 0.2, 14, BURNT, {
      inside: BURNT,
    });
  });
  for (const side of [-1, 1]) {
    scatterFittings(assembly, rng, 22, (a, h) => {
      const x = -0.6 + a * 0.75;
      return { at: at(x, h * chord * 0.7, side), out: [0, side, 0] };
    });
  }
}

/** Main engines on their thrust frame, with tanks between them. */
function engineBlock(assembly: Assembly, rng: Rng): void {
  const count = rng.int(3, 4);
  const back: Point = [0, 0, 1];
  assembly.add(2, (mesh) => {
    tube(mesh, [0, 0, -0.62], back, 0.6, 0.5, 0.62, 16, HULL, { capped: true });
    tube(mesh, [0, 0, -0.02], back, 0.16, 0.66, 0.66, 16, FRAME, { capped: true });
  });
  for (let i = 0; i < count; i++) {
    const a = (i / count) * 2 * Math.PI + rng.range(-0.1, 0.1);
    const lean = rng.range(-0.16, 0.16);
    const center: Point = [Math.cos(a) * 0.38, Math.sin(a) * 0.38, 0.12];
    const axis = unit([Math.cos(a) * 0.12 + lean, Math.sin(a) * 0.12, 1]);
    const isTorn = rng.chance(0.3);
    assembly.add(2, (mesh) => {
      tube(mesh, center, axis, 0.2, 0.12, 0.15, 14, BURNT, { capped: true });
      tube(
        mesh,
        plus(center, times(axis, 0.18)),
        axis,
        isTorn ? 0.26 : 0.48,
        0.13,
        isTorn ? 0.21 : 0.28,
        16,
        BURNT,
        {
          inside: isTorn ? HOT : BURNT,
        },
      );
    });
    assembly.add(1, (mesh) => {
      const [u, v] = framePoint(axis);
      for (let k = 0; k < 6; k++) {
        const b = (k / 6) * 2 * Math.PI;
        const around = plus(times(u, Math.cos(b)), times(v, Math.sin(b)));
        beam(
          mesh,
          plus(center, times(around, 0.17)),
          plus(plus(center, times(axis, 0.4)), times(around, 0.215)),
          0.012,
          FRAME,
        );
      }
    });
  }
  for (let i = 0; i < 5; i++) {
    const a = rng.range(0, 2 * Math.PI);
    const r = rng.range(0.1, 0.16);
    const z = rng.range(-0.75, -0.3);
    assembly.add(2, (mesh) => {
      const at: Point = [Math.cos(a) * 0.56, Math.sin(a) * 0.56, z];
      const height = r * 2.6;
      tube(mesh, at, back, height, r, r, 12, i % 2 ? HULL : FRAME, { capped: true });
      tube(mesh, plus(at, times(back, height)), back, r * 0.5, r, r * 0.45, 12, FRAME, {
        capped: true,
      });
    });
  }
  // Broken members of the frame that joined the engines to the ship.
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * 2 * Math.PI;
    const reach = rng.range(0.15, 0.42);
    const swing = rng.range(-0.12, 0.12);
    assembly.add(1, (mesh) => {
      beam(
        mesh,
        [Math.cos(a) * 0.42, Math.sin(a) * 0.42, -0.6],
        [Math.cos(a + swing) * 0.4, Math.sin(a + swing) * 0.4, -0.6 - reach],
        0.026,
        i % 4 === 0 ? HOT : FRAME,
      );
    });
  }
  scatterFittings(assembly, rng, 44, (a, h) => {
    const angle = a * 2 * Math.PI;
    const z = -0.32 + h * 0.26;
    const r = 0.56 + (z + 0.32) * 0.2;
    return {
      at: [Math.cos(angle) * r, Math.sin(angle) * r, z],
      out: [Math.cos(angle), Math.sin(angle), 0],
    };
  });
}

/** Backbone of a carrier: a lattice girder with a few modules still attached. */
function keelTruss(assembly: Assembly, rng: Rng): void {
  const side = rng.range(0.24, 0.3);
  const bays = 6;
  const twist = rng.range(-0.5, 0.5);
  const node = (bay: number, corner: number): Point => {
    const s = bay / bays - 0.5;
    const a = (corner / 4) * 2 * Math.PI + twist * s;
    return [Math.cos(a) * side * 1.4, s * 1.95, Math.sin(a) * side * 1.4 + 0.2 * Math.cos(s * 3)];
  };
  for (let bay = 0; bay < bays; bay++) {
    for (let k = 0; k < 4; k++) {
      const isBroken = (bay === 0 || bay === bays - 1) && rng.chance(0.45);
      if (!isBroken) {
        assembly.add(2, (mesh) => {
          beam(mesh, node(bay, k), node(bay + 1, k), 0.036, FRAME);
        });
      }
      assembly.add(1, (mesh) => {
        beam(mesh, node(bay, k), node(bay + 1, (k + 1) % 4), 0.018, FRAME);
        beam(mesh, node(bay, k), node(bay, (k + 1) % 4), 0.024, isBroken ? HOT : FRAME);
      });
    }
  }
  for (let i = 0; i < 9; i++) {
    const bay = rng.int(0, bays - 1);
    const k = rng.int(0, 3);
    const a = node(bay, k);
    const b = node(bay + 1, (k + 1) % 4);
    const center = times(plus(a, b), 0.5);
    const out = unit([center[0], 0, center[2]]);
    const along: Point = [0, 1, 0];
    const across = unit(crossOf(along, out));
    const deep = rng.range(0.08, 0.24);
    const half: Point = [deep, rng.range(0.1, 0.17), rng.range(0.1, 0.26)];
    const at = plus(center, times(out, deep * 0.9));
    if (rng.chance(0.35)) {
      const r = rng.range(0.12, 0.2);
      assembly.add(2, (mesh) => {
        const from = plus(at, times(across, -r * 1.5));
        tube(mesh, from, across, r * 3, r, r, 14, i % 2 ? HULL : BURNT, { capped: true });
        tube(mesh, plus(from, times(across, r * 3)), across, r * 0.45, r, r * 0.4, 14, FRAME, {
          capped: true,
        });
        tube(mesh, from, times(across, -1), r * 0.45, r, r * 0.4, 14, FRAME, { capped: true });
      });
      continue;
    }
    assembly.add(2, (mesh) => {
      box(mesh, at, [out, along, across], half, i % 3 === 0 ? BURNT : HULL);
    });
    for (let g = 0; g < 7; g++) {
      const y = rng.range(-0.8, 0.8) * half[1];
      const z = rng.range(-0.8, 0.8) * half[2];
      const size: Point = [rng.range(0.008, 0.03), rng.range(0.012, 0.045), rng.range(0.012, 0.06)];
      assembly.add(0, (mesh) => {
        const p = plus(at, plus(times(out, half[0]), plus(times(along, y), times(across, z))));
        box(mesh, p, [out, along, across], size, g % 3 ? HULL : FRAME);
      });
    }
  }
  // Loose sheets of skin that hang on by one edge.
  for (let i = 0; i < 6; i++) {
    const a = node(rng.int(0, bays - 1), rng.int(0, 3));
    const axisA = unit([rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)]);
    const [u, v] = framePoint(axisA);
    const half: Point = [rng.range(0.14, 0.3), 0.012, rng.range(0.1, 0.24)];
    assembly.add(2, (mesh) => {
      box(mesh, plus(a, times(u, half[0] * 0.8)), [u, axisA, v], half, i % 2 ? HULL : BURNT);
    });
  }
}
