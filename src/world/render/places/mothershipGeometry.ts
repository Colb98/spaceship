import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Rng } from '@/core/Rng';
import { SHELL_SIDES } from '@/world/gen/places/OctShell';
import type { OctShell } from '@/world/gen/places/OctShell';
import {
  CELL_LENGTH,
  CELLS_PER_BAY,
  INNER_ACROSS,
  innerIndex,
  onShell,
  OUTER_ACROSS,
  outerIndex,
  passageHeight,
  TUNNEL_APOTHEM,
} from '@/world/gen/places/wreckMothership';
import type { MothershipCable, MothershipSection } from '@/world/gen/places/wreckMothership';

import { HullMeshBuilder, LIGHT, SURFACE } from './HullMeshBuilder';
import type { Finish, Frame } from './HullMeshBuilder';

function frameOf(shell: OctShell, side: number, isInside: boolean): Frame {
  const s = shell.sides[side % SHELL_SIDES];
  if (!s) throw new Error(`No side ${String(side)}`);
  const sign = isInside ? -1 : 1;
  return {
    u: new Vector3(s.tx, s.ty, 0),
    v: Vector3.Forward(),
    n: new Vector3(s.nx * sign, s.ny * sign, 0),
  };
}

/** Walls of the tunnel: plates, machinery behind them, and torn edges around every hole. */
export function buildTunnel(
  inner: OctShell,
  section: MothershipSection,
  sky: Float32Array,
  rng: Rng,
): HullMeshBuilder {
  const builder = new HullMeshBuilder();
  const { innerPlates, cells, length } = section;
  const has = (row: number, side: number, a: number): boolean => {
    const wrapped = a < 0 ? side + SHELL_SIDES - 1 : a >= INNER_ACROSS ? side + 1 : side;
    const place = (a + INNER_ACROSS) % INNER_ACROSS;
    return (
      row >= 0 && row < cells && innerPlates[innerIndex(row, wrapped % SHELL_SIDES, place)] === 1
    );
  };
  for (let side = 0; side < SHELL_SIDES; side++) {
    const frame = frameOf(inner, side, true);
    const { u, v, n } = frame;
    const width = (inner.sides[side]?.length ?? 0) / INNER_ACROSS;
    // Each side keeps one style over a long stretch, like a real corridor.
    let style = rng.next();
    for (let row = 0; row < cells; row++) {
      if (row % 6 === 0) style = rng.next();
      for (let a = 0; a < INNER_ACROSS; a++) {
        if (!has(row, side, a)) continue;
        const open = 0.34 + (sky[innerIndex(row, side, a)] ?? 0) * 1.3;
        const z = (row + 0.5) * CELL_LENGTH - length / 2;
        const middle = onShell(inner, side, (a + 0.5) / INNER_ACROSS, z);
        const tone = rng.int(3, 12);
        const holes = [
          { way: u, isOpen: !has(row, side, a + 1), reach: width },
          { way: u.negate(), isOpen: !has(row, side, a - 1), reach: width },
          { way: v, isOpen: !has(row + 1, side, a), reach: CELL_LENGTH },
          { way: v.negate(), isOpen: !has(row - 1, side, a), reach: CELL_LENGTH },
        ].filter(({ isOpen }) => isOpen);
        // The dark skeleton behind the plates.
        const core = middle.subtract(n.scale(1.5));
        const corner = (s: number, t: number): Vector3 =>
          core.add(u.scale((s * width) / 2)).addInPlace(v.scale((t * CELL_LENGTH) / 2));
        const machinery: Finish = {
          code: SURFACE.machinery,
          tone: rng.int(0, 6),
          open: open * 0.45,
        };
        builder.sheet(corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1), n, machinery);
        const [hole] = holes;
        if (hole) {
          tornPlate(builder, middle, frame, hole.way, width, hole.reach, open, tone, rng);
          continue;
        }
        const code =
          style < 0.55 ? SURFACE.primary : style < 0.85 ? SURFACE.secondary : SURFACE.machinery;
        dressCell(builder, middle, frame, width, { code, tone, open }, a === 1, rng);
      }
    }
  }
  return builder;
}

/** One intact wall cell, in one of several layouts. */
function dressCell(
  builder: HullMeshBuilder,
  middle: Vector3,
  frame: Frame,
  width: number,
  finish: Finish,
  isCentre: boolean,
  rng: Rng,
): void {
  const { u, v, n } = frame;
  const hu = width / 2 - 0.12;
  const hv = CELL_LENGTH / 2 - 0.12;
  const at = (s: number, t: number, h = 0): Vector3 =>
    middle.add(u.scale(s)).addInPlace(v.scale(t)).addInPlace(n.scale(h));
  const base = at(0, 0, -0.9);
  const roll = rng.next();
  const trim: Finish = { ...finish, code: SURFACE.metal, tone: rng.int(2, 8) };
  if (roll < 0.36) {
    builder.plate(base, frame, hu, hv, rng.range(0.7, 1), 0.16, finish);
    // Bolted strips and a hatch.
    if (rng.chance(0.6)) {
      const s = rng.range(-0.6, 0.6) * hu;
      builder.plate(at(s, 0), frame, 0.35, hv * 0.96, 0.22, 0.06, trim);
    }
    if (rng.chance(0.4)) {
      const spot = at(rng.range(-0.4, 0.4) * hu, rng.range(-0.3, 0.3) * hv);
      builder.plate(spot, frame, 1.7, 2.3, 0.3, 0.1, { ...finish, code: SURFACE.accent });
      builder.plate(at(0, 0, 0.3).add(spot.subtract(middle)), frame, 1.2, 1.8, 0.12, 0.05, trim);
    }
  } else if (roll < 0.62) {
    // Four smaller plates at different depths.
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) {
        const height = rng.range(0.45, 1.15);
        const tone = Math.min(15, Math.max(0, (finish.tone ?? 7) + rng.int(-3, 3)));
        builder.plate(
          base.add(u.scale((s * hu) / 2)).addInPlace(v.scale((t * hv) / 2)),
          frame,
          hu / 2 - 0.1,
          hv / 2 - 0.1,
          height,
          0.13,
          { ...finish, tone },
        );
      }
    }
  } else if (roll < 0.8) {
    // Open service bay: ducts and boxes in a recess.
    const dark = { ...finish, open: (finish.open ?? 1) * 0.7 };
    builder.plate(at(0, hv * 0.86, -0.9), frame, hu, hv * 0.13, 1, 0.1, finish);
    builder.plate(at(0, -hv * 0.86, -0.9), frame, hu, hv * 0.13, 1, 0.1, finish);
    const ducts = rng.int(3, 5);
    for (let i = 0; i < ducts; i++) {
      const s = ((i + 0.5) / ducts - 0.5) * 2 * hu * 0.9;
      const radius = rng.range(0.28, 0.62);
      builder.tube([at(s, -hv * 0.8, -0.5), at(s, hv * 0.8, -0.5)], radius, 8, {
        ...dark,
        code: rng.chance(0.3) ? SURFACE.accent : SURFACE.metal,
        tone: rng.int(1, 9),
      });
    }
    const boxes = rng.int(2, 4);
    for (let i = 0; i < boxes; i++) {
      const size = new Vector3(rng.range(0.6, 1.8), rng.range(0.5, 1.5), rng.range(0.4, 0.9));
      const spot = at(rng.range(-0.7, 0.7) * hu, rng.range(-0.6, 0.6) * hv, -0.2);
      builder.box(spot, frame, size, 0, { ...dark, code: SURFACE.machinery });
    }
  } else if (roll < 0.92) {
    // Vent: slanted blades in a frame.
    builder.plate(base, frame, hu, hv, 0.35, 0.12, { ...finish, code: SURFACE.machinery });
    for (const s of [-1, 1]) {
      builder.plate(at(s * hu * 0.9, 0, -0.6), frame, hu * 0.1, hv, 0.9, 0.08, finish);
    }
    for (let i = 0; i < 9; i++) {
      const t = ((i + 0.5) / 9 - 0.5) * 2 * hv * 0.94;
      const lean = v.scale(0.75).add(n.scale(0.66));
      const blade: Frame = { u, v: lean, n: Vector3.Cross(u, lean) };
      const reach = hu * 0.8;
      const low = at(0, t, -0.3).subtract(blade.v.scale(0.5));
      const high = at(0, t, -0.3).add(blade.v.scale(0.5));
      const [a, b] = [u.scale(-reach), u.scale(reach)];
      builder.sheet(low.add(a), low.add(b), high.add(b), high.add(a), blade.n, trim, 0.2);
    }
  } else {
    // Gallery with windows. A few still have power.
    builder.plate(base, frame, hu, hv, 0.8, 0.16, finish);
    const isLit = rng.chance(0.3);
    for (let i = 0; i < 4; i++) {
      const t = ((i + 0.5) / 4 - 0.5) * 2 * hv * 0.86;
      builder.plate(at(0, t, -0.1), frame, hu * 0.62, hv * 0.17, 0.3, 0.12, trim);
      builder.plate(at(0, t, 0.2), frame, hu * 0.54, hv * 0.11, 0.04, 0.02, {
        code: LIGHT.lamp,
        light: isLit && rng.chance(0.75) ? rng.range(0.3, 0.9) : 0.025,
      });
    }
  }
  // A line of cable trays runs along the middle of every side.
  if (isCentre && rng.chance(0.55)) {
    builder.plate(at(hu * 0.72, 0), frame, 0.6, CELL_LENGTH / 2, 0.45, 0.1, {
      ...trim,
      code: SURFACE.rubber,
    });
  }
}

/** Plate next to a hole: split into strips that tore at different lengths and bent outwards. */
function tornPlate(
  builder: HullMeshBuilder,
  middle: Vector3,
  { n }: Frame,
  towards: Vector3,
  width: number,
  reach: number,
  open: number,
  tone: number,
  rng: Rng,
): void {
  const across = Vector3.Cross(n, towards);
  const span = reach === CELL_LENGTH ? width : CELL_LENGTH;
  const strips = 6;
  let share = rng.range(0.3, 1);
  const base = middle.subtract(n.scale(0.25));
  for (let i = 0; i < strips; i++) {
    share = Math.min(1.25, Math.max(0.12, share + rng.range(-0.4, 0.4)));
    const s0 = (i / strips - 0.5) * span + 0.04;
    const s1 = ((i + 1) / strips - 0.5) * span - 0.04;
    const bend = rng.range(0.1, 0.85);
    const lean = rng.range(-0.14, 0.14);
    const at = (s: number, t: number): Vector3 => {
      // Straight at the root, then curling away from the tunnel.
      const free = Math.max(0, t - 0.35);
      const p = base.add(across.scale(s + lean * free * reach));
      p.addInPlace(towards.scale((t - 0.5) * reach));
      return p.subtractInPlace(n.scale(free * free * reach * bend * 0.7));
    };
    const finish: Finish = { code: SURFACE.primary, tone, open };
    const pieces = 3;
    for (let k = 0; k < pieces; k++) {
      const t0 = (k / pieces) * share;
      const t1 = ((k + 1) / pieces) * share;
      const [a, b, c, d] = [at(s0, t0), at(s1, t0), at(s1, t1), at(s0, t1)];
      const normal = Vector3.Cross(b.subtract(a), d.subtract(a)).normalize();
      if (Vector3.Dot(normal, n) < 0) normal.negateInPlace();
      builder.sheet(a, b, c, d, normal, finish, k === pieces - 1 ? 0.75 : 0);
    }
  }
  // Bare ribs of the wall stick out where the plate is gone.
  if (rng.chance(0.6)) {
    const s = rng.range(-0.4, 0.4) * span;
    const from = base.add(across.scale(s)).subtractInPlace(n.scale(1));
    const to = from
      .add(towards.scale(reach * rng.range(0.6, 1.25)))
      .subtractInPlace(n.scale(rng.range(0, 3)));
    builder.girder(from, to, n, rng.range(0.25, 0.45), { code: SURFACE.metal, tone: 2, open });
  }
}

/** Ribs, conduits, girders between the hulls, fallen beams, cables and the passages. */
export function buildFrames(
  inner: OctShell,
  section: MothershipSection,
  sky: Float32Array,
  rng: Rng,
): HullMeshBuilder {
  const builder = new HullMeshBuilder();
  const { cells, length, innerPlates, outer } = section;
  const half = length / 2;
  const openAt = (row: number, side: number): number => {
    const r = Math.min(cells - 1, Math.max(0, row));
    return 0.34 + 1.2 * (sky[innerIndex(r, side % SHELL_SIDES, 1)] ?? 0);
  };
  const plate = (row: number, side: number, a: number): boolean =>
    row >= 0 && row < cells && innerPlates[innerIndex(row, side % SHELL_SIDES, a)] === 1;
  const bays = cells / CELLS_PER_BAY;

  for (let bay = 0; bay <= bays; bay++) {
    const row = bay * CELLS_PER_BAY;
    const z = row * CELL_LENGTH - half;
    for (let side = 0; side < SHELL_SIDES; side++) {
      const frame = frameOf(inner, side, true);
      const open = openAt(row, side);
      const finish: Finish = { code: SURFACE.secondary, tone: rng.int(3, 10), open };
      const left = [0, 1, 2].filter((a) => plate(row, side, a) || plate(row - 1, side, a));
      const isWhole = [0, 1, 2].every((a) => plate(row, side, a) && plate(row - 1, side, a));
      const runs = isWhole ? [[0, 3] as const] : left.map((a) => [a, a + 1] as const);
      for (const [a0, a1] of runs) {
        const from = onShell(inner, side, a0 / INNER_ACROSS, z, -1);
        const to = onShell(inner, side, a1 / INNER_ACROSS, z, -1);
        const end = isWhole ? to : Vector3.Lerp(from, to, rng.range(0.5, 1));
        const middle = Vector3.Center(from, end);
        const reach = Vector3.Distance(from, end) / 2 + 0.2;
        // Deep web with a wide flange towards the tunnel.
        builder.box(middle, frame, new Vector3(reach, 0.55, 1.5), 0, finish);
        const flange = middle.add(frame.n.scale(1.6));
        builder.box(flange, frame, new Vector3(reach, 1.35, 0.28), 0.12, {
          ...finish,
          code: SURFACE.primary,
        });
      }
      // Gusset in the corner of the rib.
      if (plate(row, side, 0) || plate(row - 1, side, 0)) {
        const corner = onShell(inner, side, 0, z, -1.6);
        const previous = frameOf(inner, side + SHELL_SIDES - 1, true);
        const n = frame.n.add(previous.n).normalize();
        const gusset: Frame = { u: Vector3.Cross(Vector3.Forward(), n), v: Vector3.Forward(), n };
        builder.box(corner, gusset, new Vector3(2.6, 0.9, 1.1), 0.18, {
          ...finish,
          code: SURFACE.machinery,
        });
      }
    }
  }

  // Slim ribs between the big ones.
  for (let row = 0; row < cells; row++) {
    if (row % CELLS_PER_BAY === 0) continue;
    const z = row * CELL_LENGTH - half;
    for (let side = 0; side < SHELL_SIDES; side++) {
      const frame = frameOf(inner, side, true);
      for (let a = 0; a < INNER_ACROSS; a++) {
        if (!plate(row, side, a) || !plate(row - 1, side, a)) continue;
        const middle = onShell(inner, side, (a + 0.5) / INNER_ACROSS, z, -0.1);
        const reach = (inner.sides[side]?.length ?? 0) / INNER_ACROSS / 2 + 0.05;
        builder.plate(middle, frame, reach, 0.38, 0.6, 0.1, {
          code: SURFACE.secondary,
          tone: 6,
          open: openAt(row, side),
        });
      }
    }
  }

  // Bundles of conduits along the corners, broken where the wall is.
  for (let side = 0; side < SHELL_SIDES; side++) {
    const frame = frameOf(inner, side, true);
    const previous = frameOf(inner, side + SHELL_SIDES - 1, true);
    const n = frame.n.add(previous.n).normalize();
    const u = Vector3.Cross(Vector3.Forward(), n);
    const pipes = Array.from({ length: rng.int(2, 4) }, (_, i) => ({
      offset: (i - 1.2) * rng.range(1.5, 1.9),
      lift: rng.range(1.9, 2.9),
      radius: rng.range(0.32, 0.8),
      code: rng.chance(0.35) ? SURFACE.accent : SURFACE.metal,
      tone: rng.int(1, 10),
    }));
    for (const { offset, lift, radius, code, tone } of pipes) {
      let start = -1;
      for (let row = 0; row <= cells; row++) {
        const isWhole = plate(row, side, 0) && plate(row, side + SHELL_SIDES - 1, INNER_ACROSS - 1);
        if (isWhole && start < 0) start = row;
        if (isWhole || start < 0) continue;
        const at = (z: number, droop: number): Vector3 =>
          onShell(inner, side, 0, z)
            .addInPlace(u.scale(offset))
            .addInPlace(n.scale(lift + droop));
        const z0 = start * CELL_LENGTH - half;
        const z1 = row * CELL_LENGTH - half;
        const points = [at(z0 - rng.range(0, 5), rng.range(-2, 3))];
        for (let z = z0 + 1; z < z1; z += 15) points.push(at(z, 0));
        points.push(at(z1 - 1, 0), at(z1 + rng.range(1, 6), rng.range(-2, 4)));
        builder.tube(points, radius, 9, { code, tone, open: openAt(start, side) });
        start = -1;
      }
    }
  }

  buildBetween(builder, inner, section, rng);

  for (const { from, to, size } of section.beams) {
    const up = Math.abs(to.y - from.y) > Math.abs(to.x - from.x) ? Vector3.Right() : Vector3.Up();
    const row = Math.floor((from.z + half) / CELL_LENGTH);
    const open = 0.3 + openAt(row, 0);
    builder.girder(
      from,
      to,
      up,
      size,
      { code: SURFACE.secondary, tone: rng.int(2, 9), open },
      true,
    );
  }
  for (const cable of section.cables) {
    const row = Math.floor((cable.from.z + half) / CELL_LENGTH);
    addCable(builder, cable, 9, 0.2 + openAt(row, 0));
  }

  for (const { side, cell, cells: long } of section.doors) {
    const sign = side === 0 ? 1 : -1;
    const depth = (outer.halfWidth - TUNNEL_APOTHEM) / 2;
    const x = sign * (TUNNEL_APOTHEM + depth);
    const height = passageHeight(section);
    const reach = (long * CELL_LENGTH) / 2;
    const z = cell * CELL_LENGTH + reach - half;
    const finish: Finish = { code: SURFACE.primary, tone: 8, open: 0.55 };
    for (const s of [-1, 1]) {
      const floor: Frame = { u: Vector3.Right(), v: Vector3.Forward(), n: new Vector3(0, -s, 0) };
      for (let i = 0; i < 6; i++) {
        const at = new Vector3(x, s * (height + 0.9), z + ((i + 0.5) / 6 - 0.5) * 2 * reach);
        builder.plate(at, floor, depth, reach / 6 - 0.1, 0.9, 0.18, {
          ...finish,
          tone: rng.int(4, 11),
        });
      }
      const wall: Frame = { u: Vector3.Right(), v: Vector3.Up(), n: new Vector3(0, 0, -s) };
      builder.plate(new Vector3(x, 0, z + s * (reach + 0.9)), wall, depth, height, 0.9, 0.2, {
        ...finish,
        code: SURFACE.secondary,
      });
      // Marker strips along the edges of the door.
      builder.plate(
        new Vector3(sign * (TUNNEL_APOTHEM + 1.5), s * (height - 0.2), z),
        floor,
        0.35,
        reach * 0.94,
        0.25,
        0.08,
        { code: LIGHT.lamp, light: 0.55 },
      );
    }
  }
  return builder;
}

/** What shows through the holes between the two hulls: struts, stringers and torn decks. */
function buildBetween(
  builder: HullMeshBuilder,
  inner: OctShell,
  section: MothershipSection,
  rng: Rng,
): void {
  const { cells, length, outer, innerPlates, outerPlates } = section;
  const isOpenNear = (row: number, side: number): boolean => {
    for (let r = row - 2; r <= row + 1; r++) {
      if (r < 0 || r >= cells) return true;
      for (let a = 0; a < INNER_ACROSS; a++) if (!innerPlates[innerIndex(r, side, a)]) return true;
      for (let a = 0; a < OUTER_ACROSS; a++) if (!outerPlates[outerIndex(r, side, a)]) return true;
    }
    return false;
  };
  for (let row = 0; row <= cells; row += 1) {
    const z = row * CELL_LENGTH - length / 2;
    const isMain = row % CELLS_PER_BAY === 0;
    for (let side = 0; side < SHELL_SIDES; side++) {
      if (!isOpenNear(row, side)) continue;
      const finish: Finish = { code: SURFACE.machinery, tone: rng.int(1, 8), open: 0.45 };
      const up = Vector3.Forward();
      const root = onShell(inner, side, 0.02, z, 1.6);
      const tip = onShell(outer, side, 0.02, z, -2);
      const isDoor = section.doors.some(
        (door) => door.side === side && row > door.cell && row < door.cell + door.cells,
      );
      if (isMain && !isDoor) {
        builder.girder(root, tip, up, 1.5, finish);
        const mid = onShell(inner, side, 0.5, z, 1.6);
        builder.girder(mid, onShell(outer, side, 0.5, z, -2), up, 1.1, finish);
        // Ring half way between the hulls.
        const next = onShell(inner, side, 0.98, z, 1.6);
        const far = onShell(outer, side, 0.98, z, -2);
        const a = Vector3.Lerp(root, tip, 0.5);
        const b = Vector3.Lerp(next, far, 0.5);
        builder.girder(a, b, up, 0.8, finish);
        builder.girder(root, b, up, 0.55, finish);
      }
      if (row === cells || isDoor) continue;
      // Stringers under the armour, from frame to frame.
      for (let k = 0; k < 3; k++) {
        if (rng.chance(0.2)) continue;
        const share = (k + 0.5) / 3;
        const from = onShell(outer, side, share, z, -2.2);
        const to = onShell(outer, side, share + rng.range(-0.02, 0.02), z + CELL_LENGTH, -2.2);
        builder.girder(
          from,
          to,
          new Vector3(inner.sides[side]?.nx, inner.sides[side]?.ny, 0),
          0.45,
          finish,
        );
      }
      if (rng.chance(0.4)) {
        // A piece of deck with a ragged edge.
        const depth = rng.range(0.35, 0.9);
        const p0 = Vector3.Lerp(root, tip, 0.5);
        const p1 = Vector3.Lerp(
          onShell(inner, side, 0.98, z, 1.6),
          onShell(outer, side, 0.98, z, -2),
          0.5,
        );
        const c = Vector3.Lerp(p0, p1, rng.range(0.4, 1));
        const along = up.scale(CELL_LENGTH * depth);
        const normal = Vector3.Cross(c.subtract(p0), up).normalize();
        builder.sheet(
          p0,
          c,
          c.add(along),
          p0.add(along.scale(rng.range(0.4, 1))),
          normal,
          {
            code: SURFACE.primary,
            tone: rng.int(2, 9),
            open: 0.5,
          },
          0.2,
        );
      }
    }
  }
}

export function addCable(
  builder: HullMeshBuilder,
  { from, to, sag, radius }: MothershipCable,
  steps: number,
  open: number,
): void {
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    return Vector3.Lerp(from, to, t).addInPlace(sag.scale(4 * t * (1 - t)));
  });
  builder.tube(points, radius, 6, { code: SURFACE.rubber, tone: 4, open });
}

/** Armour of the outside with windows, trenches, command tower, prow and engines. */
export function buildOuter(section: MothershipSection, rng: Rng): HullMeshBuilder {
  const builder = new HullMeshBuilder();
  // Plates were laid in batches, so neighbours share their shade. A band of fleet colour runs
  // around each section.
  const batch = Array.from({ length: 64 }, () => rng.range(5, 10));
  const band = rng.int(5, section.cells - 8);
  const { outer, outerPlates, cells, length } = section;
  const has = (row: number, side: number, a: number): boolean =>
    row >= 0 && row < cells && outerPlates[outerIndex(row, side, a)] === 1;
  for (let side = 0; side < SHELL_SIDES; side++) {
    const frame = frameOf(outer, side, false);
    const { u, v, n } = frame;
    const width = (outer.sides[side]?.length ?? 0) / OUTER_ACROSS;
    for (let row = 0; row < cells; row++) {
      for (let a = 0; a < OUTER_ACROSS; a++) {
        if (!has(row, side, a)) continue;
        const z = (row + 0.5) * CELL_LENGTH - length / 2;
        const middle = onShell(outer, side, (a + 0.5) / OUTER_ACROSS, z);
        const core = middle.subtract(n.scale(1.8));
        const corner = (s: number, t: number): Vector3 =>
          core.add(u.scale((s * width) / 2)).addInPlace(v.scale((t * CELL_LENGTH) / 2));
        builder.sheet(corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1), n, {
          code: SURFACE.machinery,
          tone: 2,
          open: 0.4,
        });
        const ways = [
          { way: u, isOpen: !has(row, side, a + 1) && a < OUTER_ACROSS - 1, reach: width },
          { way: u.negate(), isOpen: !has(row, side, a - 1) && a > 0, reach: width },
          { way: v, isOpen: !has(row + 1, side, a), reach: CELL_LENGTH },
          { way: v.negate(), isOpen: !has(row - 1, side, a), reach: CELL_LENGTH },
        ].filter(({ isOpen }) => isOpen);
        const [hole] = ways;
        const tone = rng.int(4, 12);
        if (hole) {
          tornPlate(builder, middle, frame, hole.way, width, hole.reach, 0.9, tone, rng);
          continue;
        }
        const pieces = Math.max(1, Math.round(width / 12));
        for (let i = 0; i < pieces; i++) {
          const s = ((i + 0.5) / pieces - 0.5) * width;
          const spot = middle.add(u.scale(s)).subtractInPlace(n.scale(1.4));
          const isTrench = rng.chance(0.12);
          let code: number = SURFACE.primary;
          if (isTrench) code = SURFACE.machinery;
          else if (row === band || row === band + 1) code = SURFACE.accent;
          else if (row === band - 1 || rng.chance(0.035)) code = SURFACE.secondary;
          const shade = batch[(Math.floor(row / 4) * 5 + side * 3 + Math.floor(a / 2)) % 64] ?? 7;
          const height = isTrench ? 0.5 : rng.range(1.1, 2);
          const finish: Finish = {
            code,
            tone: Math.round(shade + rng.range(-1, 1)),
            open: isTrench ? 0.5 : 0.95,
          };
          builder.plate(
            spot,
            frame,
            width / pieces / 2 - 0.12,
            CELL_LENGTH / 2 - 0.12,
            height,
            0.22,
            finish,
          );
          const top = spot.add(n.scale(height));
          if (isTrench) {
            for (let k = 0; k < 4; k++) {
              const at = top
                .add(u.scale(rng.range(-0.4, 0.4) * (width / pieces)))
                .addInPlace(v.scale(rng.range(-3.6, 3.6)));
              const size = new Vector3(
                rng.range(0.5, 1.7),
                rng.range(0.5, 1.7),
                rng.range(0.3, 0.9),
              );
              builder.box(at, frame, size, 0, { ...finish, open: 0.7 });
            }
          } else if (rng.chance(0.3)) {
            const size = [rng.range(1, 3.4), rng.range(0.8, 3)] as const;
            builder.plate(top, frame, size[0], size[1], rng.range(0.2, 0.7), 0.12, {
              ...finish,
              tone: rng.int(3, 13),
            });
          } else if (side % 4 === 0 && rng.chance(0.42)) {
            for (let k = 0; k < 5; k++) {
              builder.plate(top.add(v.scale((k - 2) * 1.8)), frame, 0.9, 0.5, 0.06, 0.03, {
                code: LIGHT.lamp,
                light: rng.chance(0.12) ? 0.7 : 0.025,
              });
            }
          }
        }
      }
    }
  }
  for (const { kind, center, half } of section.blocks) {
    dressBlock(builder, kind === 'tower', center, half, rng);
  }
  for (const { center, radius, length: long } of section.nozzles) {
    const from = center.subtract(new Vector3(0, 0, 14));
    const throat = center.add(new Vector3(0, 0, 4));
    const end = center.add(new Vector3(0, 0, long));
    const metal: Finish = { code: SURFACE.nozzle, tone: rng.int(3, 13) };
    builder.cone(from, throat, radius * 0.72, radius * 0.6, 28, {
      code: SURFACE.machinery,
      tone: 5,
    });
    builder.cone(throat, end, radius * 0.6, radius, 32, metal);
    builder.cone(
      throat,
      end,
      radius * 0.56,
      radius * 0.95,
      32,
      { ...metal, open: 0.35 },
      { isInside: true },
    );
    builder.cone(
      end.subtract(new Vector3(0, 0, 1.4)),
      end,
      radius * 1.04,
      radius * 1.05,
      32,
      {
        code: SURFACE.metal,
        tone: 6,
      },
      { wear: 0.5 },
    );
    for (let k = 0; k < 10; k++) {
      const angle = (k / 10) * 2 * Math.PI;
      const out = new Vector3(Math.cos(angle), Math.sin(angle), 0);
      builder.girder(
        throat.add(out.scale(radius * 0.66)),
        end.add(out.scale(radius * 1.03)).addInPlaceFromFloats(0, 0, -2),
        out,
        0.5,
        { code: SURFACE.secondary, tone: 4 },
      );
    }
  }
  return builder;
}

/** Large outside part: stacked plates on all faces, with rows of windows on the tower. */
function dressBlock(
  builder: HullMeshBuilder,
  hasWindows: boolean,
  center: Vector3,
  half: Vector3,
  rng: Rng,
): void {
  const faces: { frame: Frame; hu: number; hv: number; out: number }[] = [];
  const { x, y, z } = half;
  const X = Vector3.Right();
  const Y = Vector3.Up();
  const Z = Vector3.Forward();
  for (const s of [-1, 1]) {
    faces.push({ frame: { u: Z, v: Y, n: X.scale(s) }, hu: z, hv: y, out: x });
    faces.push({ frame: { u: X, v: Z, n: Y.scale(s) }, hu: x, hv: z, out: y });
    faces.push({ frame: { u: X, v: Y, n: Z.scale(s) }, hu: x, hv: y, out: z });
  }
  for (const { frame, hu, hv, out } of faces) {
    const { u, v, n } = frame;
    const nu = Math.max(1, Math.round(hu / 5));
    const nv = Math.max(1, Math.round(hv / 5));
    for (let i = 0; i < nu; i++) {
      for (let k = 0; k < nv; k++) {
        const spot = center
          .add(n.scale(out - 1.2))
          .addInPlace(u.scale(((i + 0.5) / nu - 0.5) * 2 * hu))
          .addInPlace(v.scale(((k + 0.5) / nv - 0.5) * 2 * hv));
        const height = rng.range(0.9, 1.7);
        const finish: Finish = {
          code: rng.chance(0.18) ? SURFACE.secondary : SURFACE.primary,
          tone: rng.int(4, 12),
        };
        builder.plate(spot, frame, hu / nu - 0.08, hv / nv - 0.08, height, 0.2, finish);
        if (!hasWindows || Math.abs(n.y) > 0.5) continue;
        for (const t of [-0.35, 0.35]) {
          const at = spot.add(n.scale(height)).addInPlace(v.scale((t * hv * 2) / nv));
          builder.plate(at, frame, (hu / nu) * 0.78, 0.45, 0.05, 0.02, {
            code: LIGHT.lamp,
            light: rng.chance(0.1) ? 0.8 : 0.025,
          });
        }
      }
    }
  }
}
