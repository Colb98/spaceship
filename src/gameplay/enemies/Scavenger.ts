import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { BlackBox } from '../BlackBox';
import { PartModel } from '../PartModel';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { EnemyShip } from './EnemyShip';
import { capsule, sphere } from './shapes';

/** Metres at which its claws reach the load. */
const GRAB_RANGE = 15;
const GRAB_PAUSE = 2.5;

/**
 * Chapter 6. A magpie of the graveyard: it does not want the ship, only what hangs behind it. It
 * tears the load off the cable and runs for its nest. Shot down, it drops the load.
 */
export class Scavenger extends EnemyShip {
  readonly parts = new PartModel([
    { id: 'hull', toughness: 150, isVital: true },
    { id: 'engine', toughness: 70, overflow: 0.6 },
  ]);
  readonly shapes = [
    capsule('hull', [0, 0, -4], [0, 0, 6], 2.8),
    sphere('engine', [0, 0.5, -7], 2.6),
  ];
  readonly boundingRadius = 10.5;
  override scrap = 9;
  /** It got away with the load. */
  hasEscaped = false;
  protected readonly flight = { speed: 225, turnRate: 1.7, thrustResponse: 0.6 };
  private pause = 0;
  private shotClock = 1;
  private weave: number;

  constructor(
    private readonly load: BlackBox,
    /** Where it takes its loot. */
    private readonly nest: Vector3,
  ) {
    super('alien_scavenger');
    this.weave = nest.x;
  }

  get hasLoot(): boolean {
    return this.load.isTowedBy(this);
  }

  override onDestroyed(world: World): void {
    if (this.hasLoot) this.load.release(world);
    super.onDestroyed(world);
  }

  override stun(world: World, seconds: number): void {
    if (this.hasLoot) {
      this.load.release(world);
      this.pause = GRAB_PAUSE;
    }
    super.stun(world, seconds);
  }

  protected think(world: World, dt: number): void {
    this.pause -= dt;
    this.weave += dt;
    // With the loot on board nothing else matters to whoever hunts it.
    this.priority = this.hasLoot ? 3000 : 0;
    const engine = this.parts.countBroken(['engine']) > 0 ? 0.62 : 1;
    if (this.hasLoot) {
      this.nest.subtractToRef(this.position, course);
      if (course.length() < 160) {
        this.hasEscaped = true;
        return;
      }
      // Weaves, so that a chase stays a chase.
      course
        .normalize()
        .addInPlaceFromFloats(
          Math.sin(this.weave * 1.1) * 0.35,
          Math.sin(this.weave * 0.8) * 0.28,
          0,
        );
      this.fly(world, course, 160 * engine, dt);
      return;
    }
    this.load.position.subtractToRef(this.position, course);
    const gap = Math.max(course.length(), 1);
    const isFree = !this.load.isHeld && !(this.load.carrier instanceof Scavenger);
    if (!isFree) {
      // Someone else has it, or it is still held: circles nearby.
      course.scaleInPlace(1 / gap);
      course.set(course.z + course.x * (gap - 340) * 0.004, 0.2 * Math.sin(this.weave), -course.x);
      this.fly(world, course, this.flight.speed * 0.7 * engine, dt);
      this.snipe(world, dt);
      return;
    }
    course.addInPlace(this.load.velocity.scaleToRef(Math.min(gap / 230, 1.2), lead));
    const speed = this.pause > 0 ? 120 : this.load.velocity.length() + (gap > 120 ? 230 : 95);
    this.fly(world, course, speed * engine, dt);
    if (gap > GRAB_RANGE || this.pause > 0) return;
    this.load.hookTo(world, this);
  }

  private snipe(world: World, dt: number): void {
    this.shotClock -= dt;
    const prey = this.findPrey(world);
    if (!prey || this.shotClock > 0 || this.facing(prey.position) < 0.85) return;
    if (Vector3.Distance(prey.position, this.position) > 600) return;
    this.shotClock = 0.5 * world.director.pause;
    this.fireAt(world, ALIEN_WEAPONS.alienBolt, MUZZLE, prey, 0.03);
  }
}

const MUZZLE = new Vector3(0, 0, 9);
const course = new Vector3();
const lead = new Vector3();
