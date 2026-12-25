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

/**
 * Collision volumes follow the station models: a hub with an open docking arm in front. The
 * approach lane along +Z stays free.
 */
const LAYOUTS: Readonly<Record<StationService, StationLayout>> = {
  fuel: {
    shapes: [
      {
        kind: 'capsule',
        part: 'hull',
        from: new Vector3(0, -45, -30),
        to: new Vector3(0, 45, -30),
        radius: 22,
      },
      { kind: 'box', part: 'hull', center: new Vector3(0, 0, -30), half: new Vector3(78, 7, 12) },
      { kind: 'box', part: 'hull', center: new Vector3(0, 14, 14), half: new Vector3(10, 3, 36) },
    ],
    boundingRadius: 95,
    dock: new Vector3(0, 0, 32),
    toughness: 9000,
  },
  repair: {
    shapes: [
      { kind: 'box', part: 'hull', center: new Vector3(0, 0, -50), half: new Vector3(88, 24, 26) },
      { kind: 'box', part: 'hull', center: new Vector3(-34, 0, 22), half: new Vector3(7, 16, 52) },
      { kind: 'box', part: 'hull', center: new Vector3(34, 0, 22), half: new Vector3(7, 16, 52) },
      { kind: 'box', part: 'hull', center: new Vector3(0, 24, 14), half: new Vector3(40, 4, 40) },
    ],
    boundingRadius: 112,
    dock: new Vector3(0, 2, 24),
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
