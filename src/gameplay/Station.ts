import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Faction } from '@/contracts/surfaces';

import type { ColliderShape } from './collision';
import { Entity } from './Entity';
import { rotateToRef } from './mathUtils';
import { PartModel } from './PartModel';
import type { World } from './World';

export type StationService = 'fuel' | 'repair';

interface StationLayout {
  shapes: readonly ColliderShape[];
  boundingRadius: number;
  /** Where the ship stands while docked, in local space. It leaves along local +Z. */
  dock: Vector3;
  toughness: number;
}

type Point = readonly [x: number, y: number, z: number];

function box(center: Point, half: Point): ColliderShape {
  return {
    kind: 'box',
    part: 'hull',
    center: new Vector3(...center),
    half: new Vector3(...half),
  };
}

function capsule(from: Point, to: Point, radius: number): ColliderShape {
  return {
    kind: 'capsule',
    part: 'hull',
    from: new Vector3(...from),
    to: new Vector3(...to),
    radius,
  };
}

/** The shapes and their mirror images on the left side. */
function bothSides(shapes: readonly ColliderShape[]): ColliderShape[] {
  const flip = (v: Vector3): Vector3 => new Vector3(-v.x, v.y, v.z);
  return shapes.flatMap((shape): ColliderShape[] => [
    shape,
    shape.kind === 'capsule'
      ? { ...shape, from: flip(shape.from), to: flip(shape.to) }
      : { ...shape, center: flip(shape.center) },
  ]);
}

/** Point on the ring road of the fuel station; 0 degrees is the entrance at +Z. */
function onRing(degrees: number, radius: number, y: number): Point {
  const angle = (degrees * Math.PI) / 180;
  return [Math.sin(angle) * radius, y, Math.cos(angle) * radius - 8];
}

const RING_START = 38;
const RING_SEGMENTS = 12;
const RING_STEP = (360 - 2 * RING_START) / RING_SEGMENTS;

/** Arches of the dry dock stand at these z, with open bays between them. */
const ARCHES = [6, 30, 54, 78];

/**
 * Collision volumes follow the station models, see art/scripts/station_*.py. The approach lane
 * along +Z and the bay stay free: `?page=models&model=station_repair&shapes=1` shows them.
 */
const LAYOUTS: Readonly<Record<StationService, StationLayout>> = {
  fuel: {
    shapes: [
      // Mast and its spire
      capsule([0, -38, -8], [0, 30, -8], 8.4),
      capsule([0, 38, -8], [0, 53, -8], 1.2),
      // Tanks
      ...(
        [
          [62, 13, 13.8],
          [118, -9, 14.8],
          [180, 9, 15.8],
          [242, -9, 14.8],
          [298, 13, 13.8],
        ] as const
      ).map(([angle, y, radius]) => ({
        kind: 'sphere' as const,
        part: 'hull',
        center: new Vector3(...onRing(angle, 33, y)),
        radius,
      })),
      // Ring road, open towards the dock, and the radiators behind it
      ...Array.from({ length: RING_SEGMENTS }, (_, i) =>
        capsule(
          onRing(RING_START + i * RING_STEP, 68, 0),
          onRing(RING_START + (i + 1) * RING_STEP, 68, 0),
          4.8,
        ),
      ),
      capsule(onRing(143, 80, 0), onRing(157, 80, 0), 9),
      capsule(onRing(203, 80, 0), onRing(217, 80, 0), 9),
      // Landing platform and the bridge to the mast
      box([0, -8.2, 52], [13, 2.4, 22]),
      box([0, -8, 14], [3.6, 2.9, 17]),
      ...bothSides([
        // Pump column, boom with counterweight, gate posts
        capsule([17.5, -10.5, 47], [17.5, 8, 47], 2.7),
        capsule([22, 10.2, 43.2], [7.4, 4, 55.5], 1.6),
        capsule([15.5, -13.4, 72], [15.5, -2.6, 72], 0.9),
        capsule([16.7, -13.4, 60], [16.7, -2.6, 60], 0.9),
      ]),
    ],
    boundingRadius: 98,
    dock: new Vector3(0, -2.5, 54),
    // Bolts aimed at the middle of the station meet the mast there.
    toughness: 12_000,
  },
  repair: {
    shapes: [
      // Landing pad
      box([0, -16, 40], [23, 3.2, 43]),
      box([0, -16, 87], [16, 3.2, 5]),
      // Neck, hub with towers, stern
      box([0, -7, -9.5], [13.5, 8.4, 17]),
      capsule([0, -13, -42], [0, 13, -42], 19.4),
      capsule([0, -36, -42], [0, 38, -42], 10),
      box([0, 25, -22], [8, 4, 10]),
      box([0, -2, -80], [9.4, 8.4, 20.5]),
      ...ARCHES.map((z) => capsule([-11, 27, z], [11, 27, z], 2.2)),
      ...bothSides([
        ...ARCHES.flatMap((z) => [
          capsule([24, -15, z], [34, 2, z], 2.3),
          capsule([34, 2, z], [27, 19, z], 2.3),
          capsule([27, 19, z], [11, 27, z], 2.3),
        ]),
        // Rails and galleries along the dock
        capsule([36.5, 1.8, 8], [36.5, 1.8, 76], 2.6),
        capsule([27, 19, 6], [27, 19, 78], 1.2),
        capsule([11, 27, 6], [11, 27, 78], 1.4),
        // Robot arms and the containers between them
        box([18.4, -10.2, 42], [3.6, 2.8, 19]),
        capsule([17.5, -10, 27], [18.6, 3.5, 29], 1.5),
        capsule([17.5, -10, 58], [18.6, 3.5, 56], 1.5),
        // Side girder with workshop, container rack and radiators; tanks at the stern
        capsule([16, 3, -42], [86, 3, -42], 3.6),
        box([48, 3, -42], [10.2, 6.3, 7.3]),
        box([69, -4, -42], [7.2, 4.4, 4.4]),
        box([86.2, 3, -42], [2.2, 26.8, 16.2]),
        capsule([13, -4, -91], [13, -4, -69], 5.7),
      ]),
    ],
    boundingRadius: 112,
    dock: new Vector3(0, -9.5, 42),
    toughness: 10_000,
  },
};

/** Friendly station. Aliens may attack it; without it there is nowhere to dock. */
export class Station extends Entity {
  readonly parts: PartModel;
  readonly shapes: readonly ColliderShape[];
  readonly boundingRadius: number;
  /** World position and attitude of a docked ship. */
  readonly dockPosition = new Vector3();
  readonly dockRotation = new Quaternion();

  constructor(
    readonly service: StationService,
    position: Vector3,
    rotation: Quaternion,
    faction: Faction = 'player',
  ) {
    super(`station_${service}`, faction);
    const layout = LAYOUTS[service];
    this.shapes = layout.shapes;
    this.boundingRadius = layout.boundingRadius;
    this.parts = new PartModel([{ id: 'hull', toughness: layout.toughness, isVital: true }]);
    this.teleport(position, rotation);
    rotateToRef(layout.dock, rotation, this.dockPosition).addInPlace(position);
    this.dockRotation.copyFrom(rotation);
  }

  step(_world: World, _dt: number): void {
    // Stations hold their place.
  }
}
