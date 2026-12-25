import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';

import { clamp, forwardToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { announceBlast, predict } from './attacks';
import { EnemyShip } from './EnemyShip';
import { capsule, sphere } from './shapes';

/** Chapter 3. Slow and sturdy; drops torpedoes that blow up a marked area. */
export class Bomber extends EnemyShip {
  readonly parts = new PartModel([
    { id: 'hull', toughness: 330, isVital: true, armour: 0.25 },
    { id: 'bay', toughness: 130, overflow: 1 },
    { id: 'engine_l', toughness: 90 },
    { id: 'engine_r', toughness: 90 },
  ]);
  readonly shapes = [
    capsule('hull', [0, 0, -9], [0, 0, 11], 4.6),
    sphere('bay', [0, -4.4, 2], 3.2),
    capsule('engine_l', [-8, 0, -9], [-8, 0, -2], 2.6),
    capsule('engine_r', [8, 0, -9], [8, 0, -2], 2.6),
  ];
  readonly boundingRadius = 17;
  override scrap = 14;
  protected readonly flight = { speed: 105, turnRate: 0.6, thrustResponse: 1.4 };
  private reload = 3;
  private tail = 0;

  constructor() {
    super('alien_bomber');
  }

  protected think(world: World, dt: number): void {
    const prey = this.findPrey(world);
    const lost = this.parts.countBroken(['engine_l', 'engine_r']);
    const speed = this.flight.speed * (1 - 0.3 * lost);
    if (!prey) {
      this.fly(world, forwardToRef(this.rotation, course), speed, dt);
      return;
    }
    prey.position.subtractToRef(this.position, course);
    const distance = Math.max(course.length(), 1);
    // Pass at bombing distance rather than ramming the target.
    const keep = prey.boundingRadius + 380;
    if (distance < keep) {
      Vector3.CrossToRef(Vector3.UpReadOnly, course, side);
      course.scaleInPlace(clamp((distance - keep) / 200, -1, 0) / distance);
      course.addInPlace(side.normalize());
    }
    this.fly(world, course, speed, dt);

    this.reload -= dt;
    if (
      this.reload <= 0 &&
      distance < keep + 420 &&
      this.parts.stateOf('bay') !== PartState.Broken
    ) {
      this.reload = world.rng.range(6, 8) * world.director.pause;
      const isStation = prey.boundingRadius > 40;
      const attack = {
        owner: this,
        damage: isStation ? 420 : 52,
        kind: 'explosive',
        warning: 1.8,
      } as const;
      announceBlast(world, attack, predict(prey, 1.6), isStation ? 95 : 62);
    }
    // Tail gun against pursuers.
    this.tail -= dt;
    const { player } = world;
    if (player?.isAlive && this.tail <= 0) {
      this.tail = 0.55;
      const range = Vector3.Distance(player.position, this.position);
      if (range < 650 && this.facing(player.position) < 0.3) {
        this.fireAt(world, ALIEN_WEAPONS.alienBolt, TAIL, player, 0.035);
      }
    }
  }
}

const TAIL = new Vector3(0, 3, -10);
const course = new Vector3();
const side = new Vector3();
