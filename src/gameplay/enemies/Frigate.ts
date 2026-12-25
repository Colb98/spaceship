import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';

import type { ColliderShape } from '../collision';
import type { Entity } from '../Entity';
import { clamp, forwardToRef, rotateToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { announceBeam } from './attacks';
import { EnemyShip } from './EnemyShip';

/** Gun turrets in local space. The model has its `turret_*` objects at the same places. */
const TURRETS: readonly { id: string; at: Vector3; up: number }[] = [
  { id: 'turret_1', at: new Vector3(-15, 12, 26), up: 1 },
  { id: 'turret_2', at: new Vector3(15, 12, 26), up: 1 },
  { id: 'turret_3', at: new Vector3(-17, 11, -14), up: 1 },
  { id: 'turret_4', at: new Vector3(17, 11, -14), up: 1 },
  { id: 'turret_5', at: new Vector3(0, -13, 30), up: -1 },
  { id: 'turret_6', at: new Vector3(0, -14, -12), up: -1 },
];
export const TURRET_IDS = TURRETS.map(({ id }) => id);
const ENGINES = ['engine_l', 'engine_r'] as const;

const SHAPES: readonly ColliderShape[] = [
  ...TURRETS.map(({ id, at }) => ({
    kind: 'sphere' as const,
    part: id,
    center: at,
    radius: 5.5,
  })),
  {
    kind: 'capsule',
    part: 'engine_l',
    from: new Vector3(-21, 0, -60),
    to: new Vector3(-21, 0, -34),
    radius: 7.5,
  },
  {
    kind: 'capsule',
    part: 'engine_r',
    from: new Vector3(21, 0, -60),
    to: new Vector3(21, 0, -34),
    radius: 7.5,
  },
  { kind: 'sphere', part: 'core', center: new Vector3(0, 11, 6), radius: 7.5 },
  { kind: 'box', part: 'hull', center: new Vector3(0, 0, 0), half: new Vector3(13, 9.5, 58) },
  { kind: 'box', part: 'hull', center: new Vector3(0, -1, -12), half: new Vector3(29, 4, 26) },
];

const CORE_OPENS_AFTER = 4;
const LANCE_LENGTH = 3000;

/** Escort warship. Its guns have to go one by one before the core lies open. */
export class Frigate extends EnemyShip {
  readonly parts = new PartModel([
    { id: 'hull', toughness: 1400, isVital: true, armour: 0.85 },
    { id: 'core', toughness: 420, isVital: true, armour: 0.95 },
    ...TURRETS.map(({ id }) => ({ id, toughness: 95, overflow: 0 })),
    ...ENGINES.map((id) => ({ id, toughness: 170, overflow: 0 })),
  ]);
  readonly shapes = SHAPES;
  readonly boundingRadius = 68;
  override scrap = 40;
  protected override readonly stunFactor = 0.6;
  protected readonly flight = { speed: 46, turnRate: 0.16, thrustResponse: 3 };

  /** Point to circle around: a station under attack. Follows the prey when null. */
  anchor: Vector3 | null = null;

  private readonly cooldowns = TURRETS.map((_, i) => 1 + i * 0.45);
  private lanceCooldown = 7;

  constructor() {
    super('alien_frigate');
  }

  get isCoreOpen(): boolean {
    return this.parts.countBroken(TURRET_IDS) >= CORE_OPENS_AFTER;
  }

  override onDamaged(): void {
    if (this.isCoreOpen) this.parts.setArmour('core', 0);
  }

  protected think(world: World, dt: number): void {
    const prey = this.findPrey(world);
    const enginesLost = this.parts.countBroken(ENGINES);
    const speed = this.flight.speed * (1 - enginesLost * 0.45);
    this.flight.turnRate = 0.16 * (1 - enginesLost * 0.35);

    const center = this.anchor ?? prey?.position;
    if (center) {
      // Circle at gun range, broadside on.
      center.subtractToRef(this.position, direction);
      const distance = Math.max(direction.length(), 1);
      Vector3.CrossToRef(Vector3.UpReadOnly, direction, tangent);
      tangent.scaleInPlace(1 / Math.max(tangent.length(), 1));
      direction.scaleInPlace(clamp((distance - 620) / 500, -1, 1) / distance).addInPlace(tangent);
    } else {
      forwardToRef(this.rotation, direction);
    }
    this.fly(world, direction, speed, dt);
    if (!prey) return;

    this.lanceCooldown -= dt;
    if (this.lanceCooldown <= 0) this.fireLance(world, prey);
    TURRETS.forEach((turret, index) => {
      this.fireTurret(world, turret, index, prey, dt);
    });
  }

  private fireTurret(
    world: World,
    turret: (typeof TURRETS)[number],
    index: number,
    prey: Entity,
    dt: number,
  ): void {
    const cooldown = (this.cooldowns[index] ?? 0) - dt;
    this.cooldowns[index] = cooldown;
    if (cooldown > 0 || this.parts.stateOf(turret.id) === PartState.Broken) return;
    // Upper guns cannot shoot through the hull at something below, and the other way round.
    prey.position.subtractToRef(this.position, direction);
    const distance = direction.length();
    rotateToRef(tangent.set(0, turret.up, 0), this.rotation, tangent);
    const elevation = Vector3.Dot(direction, tangent) / Math.max(distance, 1);
    if (distance > 1100 || elevation < -0.12) {
      this.cooldowns[index] = 0.4;
      return;
    }
    const step = Math.floor(world.time * 2.2 + index) % 4;
    this.cooldowns[index] = step === 0 ? world.rng.range(1.4, 2.2) : 0.2;
    this.fireAt(world, ALIEN_WEAPONS.alienBolt, turret.at, prey, 0.022);
  }

  /** The spinal lance: a wide beam that follows the prey, locks, and burns. */
  private fireLance(world: World, prey: Entity): void {
    rotateToRef(LANCE_MUZZLE, this.rotation, origin).addInPlace(this.position);
    prey.position.subtractToRef(origin, direction);
    const distance = direction.length();
    if (distance > 1500) return;
    this.lanceCooldown = world.rng.range(8.5, 11) * world.director.pause;
    announceBeam(
      world,
      { owner: this, damage: 62, kind: 'laser', warning: 1.7 },
      {
        kind: 'beam',
        origin: origin.clone(),
        direction: direction.normalizeToNew(),
        length: LANCE_LENGTH,
        radius: 9,
      },
      {
        track: (shape) => {
          rotateToRef(LANCE_MUZZLE, this.rotation, shape.origin).addInPlace(this.position);
          prey.position.subtractToRef(shape.origin, shape.direction).normalize();
        },
      },
    );
  }
}

const LANCE_MUZZLE = new Vector3(0, 16, 40);
const origin = new Vector3();
const direction = new Vector3();
const tangent = new Vector3();
