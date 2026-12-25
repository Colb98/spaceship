import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';

import { clamp } from '../mathUtils';
import type { Damage } from '../Entity';
import { PartModel } from '../PartModel';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { EnemyShip } from './EnemyShip';
import { box, capsule, sphere } from './shapes';

const PODS = ['pod_1', 'pod_2', 'pod_3'] as const;
/** What a bursting cargo pod does to the ship that carries it. */
const POD_BURST = 105;
/** An alarmed convoy runs. */
const HURRY = 1.2;

/** Heavy transport that follows its route and does not stop for anybody. */
export class Hauler extends EnemyShip {
  readonly parts: PartModel;
  readonly shapes = [
    box('hull', [0, -3, 2], [9, 8, 40]),
    sphere('hull', [0, 0, 44], 10),
    sphere('pod_1', [0, 11, 24], 10.5),
    sphere('pod_2', [0, 11, 1], 10.5),
    sphere('pod_3', [0, 11, -22], 10.5),
    capsule('engine_l', [-14, -1, -44], [-14, -1, -26], 6),
    capsule('engine_r', [14, -1, -44], [14, -1, -26], 6),
  ];
  readonly boundingRadius = 56;
  override scrap = 22;
  override readonly stunFactor = 0.5;
  protected readonly flight = { speed: 40, turnRate: 0.35, thrustResponse: 1.6 };
  /** Knows that it is under attack. */
  isAlarmed = false;
  /** Reached the end of its route and jumped away. */
  hasEscaped = false;

  private readonly burst = new Set<string>();
  private leg = 0;
  private reload = 2;

  constructor(
    private readonly route: readonly Vector3[],
    /** Factor on what it can take. */
    toughness = 1,
  ) {
    super('alien_hauler');
    this.parts = new PartModel([
      { id: 'hull', toughness: 330 * toughness, isVital: true, armour: 0.45 },
      ...PODS.map((id) => ({ id, toughness: 70 * toughness, overflow: 0.3 })),
      { id: 'engine_l', toughness: 85 * toughness, overflow: 0.3 },
      { id: 'engine_r', toughness: 85 * toughness, overflow: 0.3 },
    ]);
  }

  override onDamaged(damage: Damage, world: World): void {
    this.isAlarmed = true;
    if (!(PODS as readonly string[]).includes(damage.part)) return;
    if (this.burst.has(damage.part) || this.parts.stateOf(damage.part) !== PartState.Broken) return;
    // The cargo is under the same tension as the crystals it was cut from.
    this.burst.add(damage.part);
    world.events.emit('blast', { position: damage.position, radius: 26, damage: 'explosive' });
    const { position, normal, direction, sourceId } = damage;
    const amount = POD_BURST / (1 - this.parts.armourOf('hull'));
    world.damageEntity(this, 'hull', amount, 'explosive', position, normal, direction, sourceId);
  }

  protected think(world: World, dt: number): void {
    const goal = this.route[this.leg];
    if (!goal) {
      this.hasEscaped = true;
      world.vanish(this);
      return;
    }
    goal.subtractToRef(this.position, course);
    if (course.length() < 90) this.leg++;
    const engines = 1 - 0.4 * this.parts.countBroken(['engine_l', 'engine_r']);
    const speed = this.flight.speed * engines * (this.isAlarmed ? HURRY : 1);
    this.fly(world, course, speed, dt);

    const prey = this.findPrey(world);
    this.reload -= dt;
    if (!prey || !this.isAlarmed || this.reload > 0) return;
    const distance = Vector3.Distance(prey.position, this.position);
    this.reload =
      distance > 800 ? 0.5 : world.rng.range(1.5, 2.4) * clamp(distance / 500, 0.7, 1.2);
    if (distance <= 800) this.fireAt(world, ALIEN_WEAPONS.alienFlak, TURRET, prey, 0.03);
  }
}

const TURRET = new Vector3(0, -12, -8);
const course = new Vector3();
