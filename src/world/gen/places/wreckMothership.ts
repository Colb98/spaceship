import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Rng } from '@/core/Rng';
import type { ColliderShape } from '@/gameplay/collision';

import { OBSTACLE_VARIANTS } from '../limits';
import type { ObstacleDescription } from '../types';
import { randomRotation } from '../vec';

import { OctShell, SHELL_SIDES } from './OctShell';
import { boundingRadius } from './place';
import type { PlaceObstacle } from './place';

/** Distance from the axis of the tunnel to its walls. The tunnel is twice as wide. */
export const TUNNEL_APOTHEM = 44;
/** Plates are laid in cells of this length; three of them make a bay between two ribs. */
export const CELL_LENGTH = 10;
export const CELLS_PER_BAY = 3;
export const BAY_LENGTH = CELL_LENGTH * CELLS_PER_BAY;
/** Plates across each side of the tunnel and of the outer hull. */
export const INNER_ACROSS = 3;
export const OUTER_ACROSS = 4;
/** No beam or wreckage reaches into this radius around the path. */
export const PATH_CLEARANCE = 17;
const WALL_THICKNESS = 3;

/** A fallen girder. Ends are in the space of the section. */
export interface MothershipBeam {
  from: Vector3;
  to: Vector3;
  /** Half height of the girder. */
  size: number;
}

export interface MothershipCable {
  from: Vector3;
  to: Vector3;
  /** Metres the middle hangs away from the straight line. */
  sag: Vector3;
  radius: number;
}

export interface MothershipLamp {
  /** On the wall of the tunnel, in the space of the section. */
  position: Vector3;
  /** Away from the wall. */
  normal: Vector3;
  isWarm: boolean;
  /** Working lamps flicker in their own rhythm; dead ones stay dark. */
  isDead: boolean;
  phase: number;
}

/** A door through both hulls on the left or right side. */
export interface MothershipDoor {
  side: 0 | 4;
  /** First cell along the section and number of cells. */
  cell: number;
  cells: number;
}

/** Massive part on the outside: command tower, prow, gun mounts. */
export interface MothershipBlock {
  kind: 'tower' | 'armour' | 'mount';
  center: Vector3;
  half: Vector3;
}

/** Main engine around the end of the tunnel. */
export interface MothershipNozzle {
  center: Vector3;
  radius: number;
  length: number;
}

/** One of the pieces the ship broke into. */
export interface MothershipSection {
  /** Middle of the section, in the space of the ship. */
  position: Vector3;
  rotation: Quaternion;
  length: number;
  /** Number of plate rows along the axis. */
  cells: number;
  outer: OctShell;
  /** 1 where a plate is left. Index: row * sides * across + side * across + place. */
  innerPlates: Uint8Array;
  outerPlates: Uint8Array;
  beams: MothershipBeam[];
  cables: MothershipCable[];
  lamps: MothershipLamp[];
  doors: MothershipDoor[];
  blocks: MothershipBlock[];
  nozzles: MothershipNozzle[];
}

/** Dead human carrier, broken into sections. The tunnel along its spine is open to ships. */
export interface Mothership {
  seed: string;
  inner: OctShell;
  sections: MothershipSection[];
  /** Cables that still hold neighbouring sections together, in the space of the ship. */
  tethers: MothershipCable[];
  /** Middle line for ships, from the bow to the engines, in the space of the ship. */
  path: Vector3[];
  /** Loose pieces inside and between the sections, in the space of the ship. */
  debris: ObstacleDescription[];
  obstacles: PlaceObstacle[];
  /** Radius around the origin that a mission has to keep free of other obstacles. */
  radius: number;
}

/** Half width, half height, cut and plate rows of each section, from bow to stern. */
const SECTIONS = [
  { width: 72, height: 60, cut: 30, cells: 24 },
  { width: 90, height: 70, cut: 34, cells: 30 },
  { width: 104, height: 78, cut: 38, cells: 30 },
  { width: 112, height: 82, cut: 40, cells: 27 },
  { width: 98, height: 78, cut: 36, cells: 24 },
] as const;

export function generateMothership(seed: string): Mothership {
  const rng = new Rng(`mothership/${seed}`);
  const inner = OctShell.regular(TUNNEL_APOTHEM);
  const sections = layOutSections(rng.fork('layout'));
  sections.forEach((section, index) => {
    const own = rng.fork(`section-${String(index)}`);
    addBlocks(section, index, own.fork('blocks'));
    openDoors(section, index, own);
    tearEnds(section, own);
    blastHoles(section, inner, index, own);
  });
  const path = createPath(sections, rng.fork('path'));
  sections.forEach((section, index) => {
    const own = rng.fork(`fittings-${String(index)}`);
    const local = pathInSection(section, path);
    dropBeams(section, inner, local, own);
    hangCables(section, inner, own);
    mountLamps(section, inner, own);
  });
  const obstacles = sections.flatMap((section) => collide(section, inner));
  const radius = Math.max(
    ...sections.map(
      ({ position, length, outer }) => position.length() + length / 2 + outer.halfWidth,
    ),
  );
  return {
    seed,
    inner,
    sections,
    tethers: createTethers(sections, inner, rng.fork('tethers')),
    path,
    debris: scatterDebris(sections, path, rng.fork('debris')),
    obstacles,
    radius,
  };
}

export function innerIndex(row: number, side: number, across: number): number {
  return (row * SHELL_SIDES + side) * INNER_ACROSS + across;
}

export function outerIndex(row: number, side: number, across: number): number {
  return (row * SHELL_SIDES + side) * OUTER_ACROSS + across;
}

/** Place of a point of a shell side: `share` runs along the side, `out` away from the axis. */
export function onShell(shell: OctShell, side: number, share: number, z: number, out = 0): Vector3 {
  const s = shell.sides[side % SHELL_SIDES];
  if (!s) throw new Error(`No side ${String(side)}`);
  return new Vector3(
    s.x0 + (s.x1 - s.x0) * share + s.nx * out,
    s.y0 + (s.y1 - s.y0) * share + s.ny * out,
    z,
  );
}

/**
 * Share of a bundle of rays that leaves the wreck, seen from a point in the space of a section.
 * `direction` is a unit vector. Used for the light on ships and for baked shading.
 */
export function leavesSection(
  { inner }: Mothership,
  section: MothershipSection,
  point: Vector3,
  direction: Vector3,
): boolean {
  const half = section.length / 2;
  let { x, y, z } = point;
  if (Math.abs(z) > half) return true;
  const inside = inner.sides.every((s) => x * s.nx + y * s.ny < s.distance + 0.01);
  if (inside) {
    const t = inner.exit(x, y, direction.x, direction.y, hit);
    const at = z + direction.z * t;
    if (Math.abs(at) >= half) return true;
    const row = Math.floor((at + half) / CELL_LENGTH);
    const across = Math.min(INNER_ACROSS - 1, Math.floor(hit.share * INNER_ACROSS));
    if (section.innerPlates[innerIndex(row, hit.side, across)]) return false;
    x += direction.x * t;
    y += direction.y * t;
    z = at;
  }
  const t = section.outer.exit(x, y, direction.x, direction.y, hit);
  if (t === Infinity) return true;
  const at = z + direction.z * t;
  if (Math.abs(at) >= half) return true;
  const row = Math.floor((at + half) / CELL_LENGTH);
  const across = Math.min(OUTER_ACROSS - 1, Math.floor(hit.share * OUTER_ACROSS));
  return !section.outerPlates[outerIndex(row, hit.side, across)];
}

const hit = { side: 0, share: 0 };

function layOutSections(rng: Rng): MothershipSection[] {
  const sections: MothershipSection[] = [];
  let yaw = rng.range(-0.06, 0.06);
  let pitch = rng.range(-0.05, 0.05);
  let side = rng.chance(0.5) ? 1 : -1;
  const joint = new Vector3();
  for (const { width, height, cut, cells } of SECTIONS) {
    const length = cells * CELL_LENGTH;
    const rotation = Quaternion.RotationYawPitchRoll(yaw, pitch, rng.range(-0.05, 0.05));
    const forward = Vector3.Forward().applyRotationQuaternion(rotation);
    sections.push({
      position: joint.add(forward.scale(length / 2)),
      rotation,
      length,
      cells,
      outer: new OctShell(width, height, cut),
      innerPlates: new Uint8Array(cells * SHELL_SIDES * INNER_ACROSS).fill(1),
      outerPlates: new Uint8Array(cells * SHELL_SIDES * OUTER_ACROSS).fill(1),
      beams: [],
      cables: [],
      lamps: [],
      doors: [],
      blocks: [],
      nozzles: [],
    });
    // The spine broke: every section points a little elsewhere, in turns to both sides.
    yaw += side * rng.range(0.17, 0.27);
    pitch += rng.range(-0.13, 0.13) - pitch * 0.5;
    side = -side;
    joint
      .addInPlace(forward.scale(length))
      .addInPlace(forward.scale(rng.range(38, 56)))
      .addInPlaceFromFloats(rng.range(-7, 7), rng.range(-7, 7), 0);
  }
  // The place turns about its middle.
  const middle = joint.scale(0.5);
  for (const { position } of sections) position.subtractInPlace(middle);
  return sections;
}

/** Gives every section the silhouette of its place in the ship. */
function addBlocks(section: MothershipSection, index: number, rng: Rng): void {
  const { outer, length } = section;
  const top = outer.halfHeight;
  const flat = outer.halfWidth - outer.cut;
  const add = (
    kind: MothershipBlock['kind'],
    x: number,
    y: number,
    z: number,
    half: Vector3,
  ): void => {
    section.blocks.push({ kind, center: new Vector3(x, y, z), half });
  };
  if (index === 0) {
    // The prow: heavy ram plates above and below the mouth of the tunnel.
    for (const s of [-1, 1]) {
      const half = new Vector3(flat * 0.72, 7, 34);
      add('armour', 0, s * (top + 4), -length / 2 + 6, half);
    }
  }
  if (index === 3) {
    // Command tower: three storeys, each smaller and further back.
    let y = top;
    let z = length * 0.12;
    const width = rng.range(26, 32);
    for (const [share, height] of [
      [1, 14],
      [0.72, 12],
      [0.42, 15],
    ] as const) {
      add('tower', 0, y + height, z, new Vector3(width * share, height, 44 * share + 6));
      y += height * 2;
      z += 9;
    }
  }
  const mounts = index === 0 || index === 4 ? 1 : 3;
  for (let i = 0; i < mounts; i++) {
    const s = rng.chance(0.5) ? 1 : -1;
    const half = new Vector3(rng.range(8, 13), rng.range(3, 6), rng.range(9, 16));
    const z = ((i + rng.range(0.25, 0.75)) / mounts - 0.5) * length * 0.8;
    add('mount', rng.range(-0.55, 0.55) * flat, -s * (top + half.y - 1), z, half);
  }
  if (index === 4) {
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * 2 * Math.PI + Math.PI / 6;
      const away = TUNNEL_APOTHEM + 24;
      const x = Math.cos(angle) * away * 1.12;
      const y = Math.sin(angle) * away * 0.86;
      section.nozzles.push({
        center: new Vector3(x, y, length / 2 - 4),
        radius: 15,
        length: rng.range(26, 40),
      });
    }
  }
}

/** Hangar doors large enough to leave the tunnel through. */
function openDoors(section: MothershipSection, index: number, rng: Rng): void {
  if (index % 2 === 0) return;
  const side = rng.chance(0.5) ? 0 : 4;
  const cells = 6;
  const cell = 3 * rng.int(2, Math.floor(section.cells / 3) - 4);
  section.doors.push({ side, cell, cells });
  for (let row = cell; row < cell + cells; row++) {
    for (let a = 0; a < INNER_ACROSS; a++) section.innerPlates[innerIndex(row, side, a)] = 0;
    for (let a = 1; a < OUTER_ACROSS - 1; a++) section.outerPlates[outerIndex(row, side, a)] = 0;
  }
}

/** Where the ship broke, plates are torn off in a ragged line. */
function tearEnds(section: MothershipSection, rng: Rng): void {
  for (const isFar of [false, true]) {
    let depth = rng.range(0.5, 2);
    for (let side = 0; side < SHELL_SIDES; side++) {
      for (let a = 0; a < OUTER_ACROSS; a++) {
        depth = Math.min(4.2, Math.max(0, depth + rng.range(-1.5, 1.5)));
        for (let k = 0; k < Math.floor(depth); k++) {
          const row = isFar ? section.cells - 1 - k : k;
          section.outerPlates[outerIndex(row, side, a)] = 0;
          // The tunnel wall is stiffer and breaks closer to the end.
          const inner = Math.min(INNER_ACROSS - 1, Math.floor((a * INNER_ACROSS) / OUTER_ACROSS));
          if (k < depth - 2) section.innerPlates[innerIndex(row, side, inner)] = 0;
        }
      }
    }
  }
}

/** Hits of the last battle: holes through both hulls that open the tunnel to the sky. */
function blastHoles(section: MothershipSection, inner: OctShell, index: number, rng: Rng): void {
  const count = index === 2 ? 4 : 3;
  for (let i = 0; i < count; i++) {
    const angle = rng.range(0, 2 * Math.PI);
    const z = ((i + rng.range(0.2, 0.8)) / count - 0.5) * section.length * 0.86;
    const reach = rng.range(13, 27);
    const stretch = rng.range(1, 1.9);
    const strike = (
      shell: OctShell,
      plates: Uint8Array,
      across: number,
      radius: number,
      at: (row: number, side: number, a: number) => number,
    ): void => {
      const center = new Vector3(Math.cos(angle), Math.sin(angle), 0);
      shell.exit(0, 0, center.x, center.y, hit);
      const middle = onShell(shell, hit.side, hit.share, z);
      for (let row = 0; row < section.cells; row++) {
        for (let side = 0; side < SHELL_SIDES; side++) {
          for (let a = 0; a < across; a++) {
            const plate = onShell(
              shell,
              side,
              (a + 0.5) / across,
              (row + 0.5) * CELL_LENGTH - section.length / 2,
            );
            plate.z = z + (plate.z - z) / stretch;
            if (Vector3.Distance(plate, middle) < radius * rng.range(0.78, 1.22)) {
              plates[at(row, side, a)] = 0;
            }
          }
        }
      }
    };
    strike(inner, section.innerPlates, INNER_ACROSS, reach, innerIndex);
    strike(section.outer, section.outerPlates, OUTER_ACROSS, reach * 1.5, outerIndex);
  }
}

/** A line that swings gently from side to side, so the flight is not a straight pipe. */
function createPath(sections: readonly MothershipSection[], rng: Rng): Vector3[] {
  const path: Vector3[] = [];
  const phase = rng.range(0, 6);
  let travelled = 0;
  for (const { position, rotation, length } of sections) {
    const steps = Math.round(length / 15);
    for (let i = 0; i <= steps; i++) {
      const z = (i / steps - 0.5) * length;
      const s = (travelled + z + length / 2) / 1000;
      // Straight at the breaks, where the sections do not line up.
      const ease = Math.sin(Math.PI * (i / steps)) ** 0.7;
      const local = new Vector3(
        13 * ease * Math.sin(s * 17 + phase),
        9 * ease * Math.sin(s * 23 + phase * 1.7),
        z,
      );
      path.push(local.applyRotationQuaternionInPlace(rotation).addInPlace(position));
    }
    travelled += length;
  }
  return path;
}

function pathInSection(section: MothershipSection, path: readonly Vector3[]): Vector3[] {
  const back = Quaternion.Inverse(section.rotation);
  return path.map((point) => point.subtract(section.position).applyRotationQuaternionInPlace(back));
}

function distanceToPath(from: Vector3, to: Vector3, path: readonly Vector3[]): number {
  let nearest = Infinity;
  const length = Vector3.Distance(from, to);
  const steps = Math.max(1, Math.ceil(length / 2));
  const at = new Vector3();
  for (let i = 0; i <= steps; i++) {
    Vector3.LerpToRef(from, to, i / steps, at);
    for (let k = 1; k < path.length; k++) {
      const a = path[k - 1];
      const b = path[k];
      if (!a || !b) continue;
      nearest = Math.min(nearest, Vector3.Distance(at, nearestOnSegment(at, a, b)));
    }
  }
  return nearest;
}

function nearestOnSegment(p: Vector3, a: Vector3, b: Vector3): Vector3 {
  const along = b.subtract(a);
  const size = along.lengthSquared();
  const t = size > 0 ? Vector3.Dot(p.subtract(a), along) / size : 0;
  return a.add(along.scale(Math.min(1, Math.max(0, t))));
}

function dropBeams(
  section: MothershipSection,
  inner: OctShell,
  path: readonly Vector3[],
  rng: Rng,
): void {
  const wanted = Math.round(section.length / 32);
  for (let attempt = 0; attempt < 80 && section.beams.length < wanted; attempt++) {
    const side = rng.int(0, SHELL_SIDES - 1);
    const z = rng.range(-0.44, 0.44) * section.length;
    const from = onShell(inner, side, rng.next(), z, 1);
    const size = rng.range(0.8, 1.7);
    // Two thirds span the tunnel from wall to wall, the others hang into it.
    const far = onShell(inner, side + rng.int(2, 6), rng.next(), z + rng.range(-26, 26), 1);
    const to = rng.chance(0.62) ? far : Vector3.Lerp(from, far, rng.range(0.3, 0.6));
    if (distanceToPath(from, to, path) < PATH_CLEARANCE + size) continue;
    section.beams.push({ from, to, size });
  }
}

function hangCables(section: MothershipSection, inner: OctShell, rng: Rng): void {
  const count = Math.round(section.length / 11);
  for (let i = 0; i < count; i++) {
    const side = rng.int(0, SHELL_SIDES - 1);
    const z = rng.range(-0.47, 0.47) * section.length;
    const from = onShell(inner, side, rng.next(), z, -0.5);
    const isLoose = rng.chance(0.45);
    const to = isLoose
      ? from.scale(rng.range(0.52, 0.78))
      : onShell(inner, side + rng.int(0, 2), rng.next(), z + rng.range(-28, 28), -0.5);
    if (isLoose) to.z = z + rng.range(-9, 9);
    const inwards = new Vector3(-from.x, -from.y, 0).normalize();
    section.cables.push({
      from,
      to,
      sag: inwards
        .scale(isLoose ? rng.range(-3, 3) : rng.range(3, 11))
        .addInPlaceFromFloats(rng.range(-3, 3), rng.range(-3, 3), rng.range(-4, 4)),
      radius: rng.range(0.14, 0.42),
    });
  }
}

function mountLamps(section: MothershipSection, inner: OctShell, rng: Rng): void {
  const bays = section.cells / CELLS_PER_BAY;
  for (let bay = 0; bay < bays; bay++) {
    const z = (bay + 0.5) * BAY_LENGTH - section.length / 2;
    const row = bay * CELLS_PER_BAY + 1;
    for (const side of [1, 3, 5, 7]) {
      if (!section.innerPlates[innerIndex(row, side, 1)] || rng.chance(0.3)) continue;
      const wall = inner.sides[side];
      if (!wall) continue;
      section.lamps.push({
        position: onShell(inner, side, 0.5, z, -0.7),
        normal: new Vector3(-wall.nx, -wall.ny, 0),
        isWarm: rng.chance(0.72),
        isDead: rng.chance(0.3),
        phase: rng.range(0, 100),
      });
    }
  }
}

function createTethers(
  sections: readonly MothershipSection[],
  inner: OctShell,
  rng: Rng,
): MothershipCable[] {
  const tethers: MothershipCable[] = [];
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1];
    const b = sections[i];
    if (!a || !b) continue;
    for (let k = 0; k < 9; k++) {
      const side = rng.int(0, SHELL_SIDES - 1);
      const share = rng.next();
      const out = rng.range(1, 14);
      const from = onShell(inner, side, share, a.length / 2 - rng.range(2, 14), out);
      const to = onShell(
        inner,
        side + rng.int(0, 1),
        rng.next(),
        rng.range(2, 14) - b.length / 2,
        rng.range(1, 14),
      );
      const start = from.applyRotationQuaternion(a.rotation).addInPlace(a.position);
      const end = to.applyRotationQuaternion(b.rotation).addInPlace(b.position);
      const outwards = new Vector3(from.x, from.y, 0).normalize();
      tethers.push({
        from: start,
        to: end,
        sag: outwards
          .scale(rng.range(2, 12))
          .addInPlaceFromFloats(rng.range(-4, 4), rng.range(-4, 4), 0),
        radius: rng.range(0.25, 0.7),
      });
    }
  }
  return tethers;
}

function scatterDebris(
  sections: readonly MothershipSection[],
  path: readonly Vector3[],
  rng: Rng,
): ObstacleDescription[] {
  const debris: ObstacleDescription[] = [];
  for (const { position, rotation, length } of sections) {
    for (let attempt = 0, placed = 0; attempt < 60 && placed < 13; attempt++) {
      const radius = 1.4 + 5 * rng.next() ** 2.5;
      const angle = rng.range(0, 2 * Math.PI);
      const away = rng.range(PATH_CLEARANCE, TUNNEL_APOTHEM - radius - 3);
      const at = new Vector3(
        Math.cos(angle) * away,
        Math.sin(angle) * away,
        rng.range(-0.62, 0.56) * length,
      )
        .applyRotationQuaternionInPlace(rotation)
        .addInPlace(position);
      if (distanceToPath(at, at, path) < PATH_CLEARANCE + radius) continue;
      placed++;
      debris.push({
        material: 'wreck',
        position: { x: at.x, y: at.y, z: at.z },
        rotation: randomRotation(rng),
        radius,
        variant: rng.int(0, OBSTACLE_VARIANTS - 1),
        toughness: radius * 6,
      });
    }
  }
  return debris;
}

/** Boxes for the plates and capsules for the girders of one section. */
function collide(section: MothershipSection, inner: OctShell): PlaceObstacle[] {
  const obstacles: PlaceObstacle[] = [];
  const place = (shapes: ColliderShape[], z: number, turn: Quaternion): void => {
    if (shapes.length === 0) return;
    obstacles.push({
      position: new Vector3(0, 0, z)
        .applyRotationQuaternionInPlace(section.rotation)
        .addInPlace(section.position),
      rotation: section.rotation.multiply(turn),
      radius: boundingRadius(shapes),
      shapes,
      surface: 'metal',
    });
  };
  const bays = section.cells / CELLS_PER_BAY;
  for (let bay = 0; bay < bays; bay++) {
    const z = (bay + 0.5) * BAY_LENGTH - section.length / 2;
    // Sides at right angles in one frame, the slanted ones in a frame turned by 45 degrees.
    for (const slant of [0, 1]) {
      const shapes: ColliderShape[] = [];
      for (let side = slant; side < SHELL_SIDES; side += 2) {
        wallBoxes(shapes, inner, side, INNER_ACROSS, section.innerPlates, bay, innerIndex, -1.2);
        wallBoxes(
          shapes,
          section.outer,
          side,
          OUTER_ACROSS,
          section.outerPlates,
          bay,
          outerIndex,
          -2.4,
        );
      }
      place(shapes, z, Quaternion.RotationAxis(Vector3.Forward(), (slant * Math.PI) / 4));
    }
  }
  for (const { side, cell, cells } of section.doors) {
    // Walls of the passage from the tunnel to the outside.
    const reach = section.outer.halfWidth - TUNNEL_APOTHEM;
    const sign = side === 0 ? 1 : -1;
    const x = sign * (TUNNEL_APOTHEM + reach / 2);
    const height = passageHeight(section);
    const half = (cells * CELL_LENGTH) / 2;
    const middle = cell * CELL_LENGTH + half - section.length / 2;
    const shapes: ColliderShape[] = [-1, 1].flatMap((s) => [
      box(x, s * (height + 1.5), 0, reach / 2, 1.5, half + 3),
      box(x, 0, s * (half + 1.5), reach / 2, height, 1.5),
    ]);
    place(shapes, middle, Quaternion.Identity());
  }
  for (const { center, half } of section.blocks) {
    const shapes = [box(center.x, center.y, 0, half.x, half.y, half.z)];
    place(shapes, center.z, Quaternion.Identity());
  }
  for (const { center, radius, length } of section.nozzles) {
    const shapes: ColliderShape[] = [
      {
        kind: 'capsule',
        part: 'hull',
        from: new Vector3(center.x, center.y, 0),
        to: new Vector3(center.x, center.y, length - radius),
        radius: radius * 0.92,
      },
    ];
    place(shapes, center.z, Quaternion.Identity());
  }
  for (const { from, to, size } of section.beams) {
    const middle = Vector3.Center(from, to);
    const shapes: ColliderShape[] = [
      {
        kind: 'capsule',
        part: 'hull',
        from: from.subtract(middle),
        to: to.subtract(middle),
        radius: size,
      },
    ];
    obstacles.push({
      position: middle.applyRotationQuaternion(section.rotation).addInPlace(section.position),
      rotation: section.rotation.clone(),
      radius: boundingRadius(shapes),
      shapes,
      surface: 'metal',
    });
  }
  return obstacles;
}

/** Half height of the passage behind a hangar door. */
export function passageHeight({ outer }: MothershipSection): number {
  const tunnel = TUNNEL_APOTHEM * (Math.SQRT2 - 1);
  return Math.min(tunnel, (outer.halfHeight - outer.cut) * 0.5 + 2);
}

function box(x: number, y: number, z: number, hx: number, hy: number, hz: number): ColliderShape {
  return { kind: 'box', part: 'hull', center: new Vector3(x, y, z), half: new Vector3(hx, hy, hz) };
}

/** One box for a whole bay of a side, or one for each run of plates that is left. */
function wallBoxes(
  shapes: ColliderShape[],
  shell: OctShell,
  sideIndex: number,
  across: number,
  plates: Uint8Array,
  bay: number,
  at: (row: number, side: number, a: number) => number,
  /** Moves the inner face of the box towards the axis, to meet the ribs half way. */
  inset: number,
): void {
  const side = shell.sides[sideIndex];
  if (!side) return;
  const add = (row0: number, row1: number, a0: number, a1: number): void => {
    // In the frame of these sides the normal is an axis.
    const turn = (sideIndex % 2) * (Math.PI / 4);
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const spin = (x: number, y: number): [number, number] => [x * c + y * s, y * c - x * s];
    const [nx, ny] = spin(side.nx, side.ny);
    const [tx, ty] = spin(side.tx, side.ty);
    const [x0, y0] = spin(side.x0, side.y0);
    const middle = ((a0 + a1) / 2 / across) * side.length;
    const depth = inset + WALL_THICKNESS / 2;
    const halfAcross = ((a1 - a0) / across) * side.length * 0.5;
    shapes.push(
      box(
        x0 + tx * middle + nx * depth,
        y0 + ty * middle + ny * depth,
        ((row0 + row1) / 2 - CELLS_PER_BAY / 2) * CELL_LENGTH,
        Math.abs(nx) * (WALL_THICKNESS / 2) + Math.abs(tx) * halfAcross,
        Math.abs(ny) * (WALL_THICKNESS / 2) + Math.abs(ty) * halfAcross,
        ((row1 - row0) * CELL_LENGTH) / 2,
      ),
    );
  };
  const first = bay * CELLS_PER_BAY;
  let isWhole = true;
  for (let row = 0; row < CELLS_PER_BAY; row++) {
    for (let a = 0; a < across; a++) {
      if (!plates[at(first + row, sideIndex, a)]) isWhole = false;
    }
  }
  if (isWhole) {
    add(0, CELLS_PER_BAY, 0, across);
    return;
  }
  for (let row = 0; row < CELLS_PER_BAY; row++) {
    let start = -1;
    for (let a = 0; a <= across; a++) {
      const isLeft = a < across && plates[at(first + row, sideIndex, a)] === 1;
      if (isLeft && start < 0) start = a;
      if (!isLeft && start >= 0) {
        add(row, row + 1, start, a);
        start = -1;
      }
    }
  }
}
