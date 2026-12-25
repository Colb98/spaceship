import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Entity } from '../Entity';
import { turnLocal } from '../mathUtils';
import { PartModel } from '../PartModel';
import { PlayerShip } from '../PlayerShip';
import type { JamSource } from '../Visibility';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { announceBlast } from './attacks';
import { EnemyShip } from './EnemyShip';
import { box, capsule, sphere } from './shapes';

export const DISHES = ['dish_1', 'dish_2', 'dish_3'] as const;
const JAM_RADIUS = 1150;
const PULSE_RADIUS = 300;
const PULSE_SECONDS = 4;

/** Three arms with a dish each around a mast; the core hangs below. */
const SHAPES = [
  capsule('hull', [0, -26, 0], [0, 34, 0], 8),
  sphere('core', [0, -34, 0], 10),
  sphere('dish_1', [0, 22, 38], 11),
  sphere('dish_2', [33, 22, -19], 11),
  sphere('dish_3', [-33, 22, -19], 11),
  box('hull', [0, 22, 17], [3, 3, 17]),
  capsule('hull', [0, 22, 0], [28, 22, -16], 3),
  capsule('hull', [0, 22, 0], [-28, 22, -16], 3),
];

/**
 * Chapter 2. Floating mast that blinds the radar around it. Each dish that falls makes the
 * blind zone smaller; without its dishes the core lies open.
 */
export class Jammer extends EnemyShip implements JamSource {
  readonly parts = new PartModel([
    { id: 'core', toughness: 330, isVital: true, armour: 1 },
    { id: 'hull', toughness: 1e6, overflow: 0, armour: 1 },
    ...DISHES.map((id) => ({ id, toughness: 130, overflow: 0 })),
  ]);
  readonly shapes = SHAPES;
  readonly boundingRadius = 52;
  override scrap = 26;
  jamRadius = JAM_RADIUS;
  protected readonly flight = { speed: 0, turnRate: 0, thrustResponse: 1 };
  private pulseClock = 5;
  private flakClock = 2;
  private isListed = false;

  constructor(position: Vector3) {
    super('alien_jammer');
    this.teleport(position);
  }

  get isCoreOpen(): boolean {
    return this.parts.countBroken(DISHES) === DISHES.length;
  }

  override onDamaged(): void {
    const lost = this.parts.countBroken(DISHES);
    this.jamRadius = JAM_RADIUS * (1 - lost * 0.28);
    if (this.isCoreOpen) this.parts.setArmour('core', 0);
  }

  override onDestroyed(world: World): void {
    super.onDestroyed(world);
    const jammers = world.visibility?.jammers;
    const index = jammers?.indexOf(this) ?? -1;
    if (index >= 0) jammers?.splice(index, 1);
  }

  protected think(world: World, dt: number): void {
    if (!this.isListed) {
      this.isListed = true;
      world.visibility?.jammers.push(this);
    }
    turnLocal(this.rotation, 'y', 0.09 * dt);
    const prey = this.findPrey(world);
    if (!prey) return;
    const distance = Vector3.Distance(prey.position, this.position);
    this.pulseClock -= dt;
    this.flakClock -= dt;
    if (this.pulseClock <= 0 && distance < PULSE_RADIUS * 1.5) this.sendPulse(world);
    if (this.flakClock <= 0 && distance < 820) {
      this.flakClock = 1.3 * world.director.pause;
      this.fireAt(world, ALIEN_WEAPONS.alienFlak, MAST_HEAD, prey, 0.03);
    }
  }

  /** Harmless to the hull, but it takes the shield and the instruments down. */
  private sendPulse(world: World): void {
    this.pulseClock = 9.5 * world.director.pause;
    const attack = { owner: this, damage: 8, kind: 'electric', warning: 1.9 } as const;
    announceBlast(world, attack, this.position, PULSE_RADIUS, () => {
      const { player } = world;
      if (!(player instanceof PlayerShip) || !player.isAlive || player.isUntouchable) return;
      if (Vector3.Distance(player.position, this.position) > PULSE_RADIUS) return;
      player.disrupt(world, PULSE_SECONDS);
    });
  }
}

/**
 * False image of a jammer. It jams like the real one, but shots go through it, and it falls
 * apart as soon as a radar pulse passes or a ship comes close.
 */
export class JammerImage extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 1, isVital: true }]);
  readonly shapes = [];
  readonly boundingRadius = 52;
  /** Called once when it dissolves; `byPulse` when the radar has unmasked it. */
  onUnmasked: ((byPulse: boolean) => void) | null = null;

  constructor(position: Vector3) {
    super('alien_jammer', 'alien');
    this.isUntouchable = true;
    this.teleport(position);
  }

  step(world: World, dt: number): void {
    turnLocal(this.rotation, 'y', 0.09 * dt);
    const { player, visibility } = world;
    const byPulse = visibility?.isRevealed(this.id) ?? false;
    const isClose =
      player?.isAlive === true && Vector3.Distance(player.position, this.position) < 340;
    if (!byPulse && !isClose) return;
    this.isAlive = false;
    world.events.emit('blast', {
      position: this.position.clone(),
      radius: 60,
      damage: 'electric',
    });
    this.onUnmasked?.(byPulse);
  }
}

const MAST_HEAD = new Vector3(0, 40, 0);
