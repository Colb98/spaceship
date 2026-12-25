import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';
import type { Faction } from '@/contracts/surfaces';

import type { ColliderShape } from './collision';
import { box, capsule } from './enemies/shapes';
import { Entity } from './Entity';
import type { Damage } from './Entity';
import { clamp, damp, forwardToRef, lookRotationToRef } from './mathUtils';
import { PartModel } from './PartModel';
import type { World } from './World';

const ENGINES = ['engine_l', 'engine_r'] as const;
export const CARGO = ['cargo_1', 'cargo_2', 'cargo_3'] as const;

/** Follows the model `ship_freighter`: 92 m long, containers in the middle, bridge in front. */
const SHAPES: readonly ColliderShape[] = [
  capsule('hull', [0, 0, -30], [0, 0, 36], 7),
  box('hull', [0, 7, 34], [8, 5, 8]),
  box('cargo_1', [0, -2, 16], [15, 10, 8]),
  box('cargo_2', [0, -2, -2], [15, 10, 8]),
  box('cargo_3', [0, -2, -20], [15, 10, 8]),
  capsule('engine_l', [-12, 2, -44], [-12, 2, -32], 6),
  capsule('engine_r', [12, 2, -44], [12, 2, -32], 6),
];

const ARRIVAL_DISTANCE = 45;
const TURN_RATE = 0.4;

export interface FreighterOptions {
  kind?: string;
  /** `neutral` for ships that the player can hit by mistake. */
  faction?: Faction;
  /** Metres per second with both engines. */
  speed?: number;
  /** Factor on the toughness of every part. */
  toughness?: number;
}

/**
 * Unarmed ship that follows a course and needs protection. Without an engine it falls behind;
 * without both it still creeps along, so an escort never gets stuck.
 */
export class Freighter extends Entity {
  readonly parts: PartModel;
  readonly shapes = SHAPES;
  readonly boundingRadius = 52;
  readonly cruise: number;
  /** Stands still although the course goes on. */
  isHolding = false;

  private readonly course: Vector3[] = [];
  private readonly shotsBySource = new Map<number, number>();

  constructor({ kind, faction, speed, toughness = 1 }: FreighterOptions = {}) {
    super(kind ?? 'ship_freighter', faction ?? 'player');
    this.cruise = speed ?? 62;
    this.parts = new PartModel([
      { id: 'hull', toughness: 1100 * toughness, isVital: true, armour: 0.2 },
      ...ENGINES.map((id) => ({ id, toughness: 260 * toughness, overflow: 0.4 })),
      ...CARGO.map((id) => ({ id, toughness: 240 * toughness, overflow: 0.4 })),
    ]);
  }

  /** The course is flown to its end. */
  get hasArrived(): boolean {
    return this.course.length === 0;
  }

  /** Speed it can reach with the engines it has left. */
  get topSpeed(): number {
    return this.cruise * (1 - 0.35 * this.parts.countBroken(ENGINES));
  }

  /** Share of the load that is still on board. */
  get cargoLeft(): number {
    return CARGO.filter((id) => this.parts.stateOf(id) !== PartState.Broken).length / CARGO.length;
  }

  /** Hits by the guns of one ship so far, collisions aside. */
  shotsTakenFrom(entityId: number): number {
    return this.shotsBySource.get(entityId) ?? 0;
  }

  override onDamaged({ sourceId, kind }: Damage): void {
    if (kind !== 'collision') this.shotsBySource.set(sourceId, this.shotsTakenFrom(sourceId) + 1);
  }

  /** Flies through these places, one after the other, and stops at the last. */
  sailTo(...places: readonly Vector3[]): void {
    this.course.splice(0, this.course.length, ...places.map((place) => place.clone()));
  }

  step(_world: World, dt: number): void {
    const [next] = this.course;
    forwardToRef(this.rotation, nose);
    let speed = 0;
    if (next && !this.isHolding) {
      next.subtractToRef(this.position, way);
      const distance = way.length();
      if (distance < ARRIVAL_DISTANCE) this.course.shift();
      way.scaleInPlace(1 / Math.max(distance, 1));
      this.turnTo(way, dt);
      forwardToRef(this.rotation, nose);
      // Slows down for sharp corners and before the last place.
      const isLast = this.course.length <= 1;
      const corner = clamp(0.25 + Vector3.Dot(nose, way), 0.2, 1);
      speed = this.topSpeed * corner * (isLast ? clamp(distance / 160, 0.25, 1) : 1);
    }
    const pace = damp(Vector3.Dot(this.velocity, nose), speed, 1.6, dt);
    nose.scaleToRef(pace, this.velocity);
    this.position.addInPlace(this.velocity.scaleToRef(dt, stride));
  }

  private turnTo(direction: Vector3, dt: number): void {
    lookRotationToRef(direction, Vector3.UpReadOnly, attitude);
    const angle = 2 * Math.acos(clamp(Math.abs(Quaternion.Dot(this.rotation, attitude)), 0, 1));
    const share = Math.min(1, (TURN_RATE * dt) / Math.max(angle, 1e-4));
    Quaternion.SlerpToRef(this.rotation, attitude, share, this.rotation);
  }
}

/** Several freighters that keep their places beside each other on a common course. */
export class Convoy {
  constructor(
    readonly ships: readonly Freighter[],
    /** Place of each ship across the course: x to the right, y up, z ahead. */
    private readonly places: readonly Vector3[],
  ) {}

  get alive(): Freighter[] {
    return this.ships.filter((ship) => ship.isAlive);
  }

  /** Every ship that still flies has reached the end of the course. */
  get hasArrived(): boolean {
    return this.alive.every((ship) => ship.hasArrived);
  }

  /** Middle of the ships that are left. */
  centerToRef(out: Vector3): Vector3 {
    const { alive } = this;
    out.setAll(0);
    for (const { position } of alive) out.addInPlace(position);
    return out.scaleInPlace(1 / Math.max(1, alive.length));
  }

  sailTo(...places: readonly Vector3[]): void {
    this.ships.forEach((ship, index) => {
      const offset = this.places[index] ?? Vector3.Zero();
      ship.sailTo(...places.map((place) => place.add(offset)));
    });
  }
}

const nose = new Vector3();
const way = new Vector3();
const stride = new Vector3();
const attitude = new Quaternion();
