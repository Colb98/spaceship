import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Entity } from '../Entity';
import { SporeField } from '../hazards/SporeField';
import type { SporeCloud } from '../hazards/SporeField';
import { damp, dampFactor } from '../mathUtils';
import { PartModel } from '../PartModel';
import { ScriptRunner } from '../Script';
import type { Script } from '../Script';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { announceBlast } from './attacks';
import { EnemyShip } from './EnemyShip';
import { capsule, sphere } from './shapes';

/** Radius in which a mine that was shot sets off its neighbours, and blows spores away. */
export const CHAIN_RADIUS = 88;
const CHAIN_DAMAGE = 60;
/** Seconds between two links of a chain: fast, but the eye can follow it. */
const CHAIN_DELAY = 0.13;
const TOUCH_DAMAGE = 44;
const TOUCH_RADIUS = 54;

/**
 * Mine that hangs in the ring around a nest, or in a cloud. Near the ship it goes off after a
 * red warning. Shot from afar it bursts harmlessly for the player and takes its neighbours along.
 */
export class SporeMine extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 10, isVital: true }]);
  readonly shapes = [sphere('hull', [0, 0, 0], 4.2)];
  readonly boundingRadius = 4.4;
  /** Where it belongs. The owner may move it. */
  readonly home: Vector3;
  private isArmed = false;
  private hasGoneOff = false;

  constructor(
    home: Vector3,
    /** Seconds until it withers. Those of a nest live as long as the nest. */
    private life = Infinity,
  ) {
    super('alien_mine', 'alien');
    this.surface = 'flesh';
    this.home = home.clone();
    this.position.copyFrom(home);
  }

  step(world: World, dt: number): void {
    this.home.subtractToRef(this.position, course);
    this.velocity.copyFrom(course.scaleInPlace(Math.min(1.4, 60 / Math.max(course.length(), 1))));
    this.position.addInPlace(course.scaleInPlace(dt));
    this.life -= dt;
    if (this.life <= 0 && !this.isArmed) {
      world.vanish(this);
      return;
    }
    const { player } = world;
    if (this.isArmed || !player?.isAlive || player.docking) return;
    if (Vector3.Distance(player.position, this.position) > TOUCH_RADIUS * 1.45) return;
    this.isArmed = true;
    const attack = {
      owner: this,
      damage: TOUCH_DAMAGE,
      kind: 'corrosive',
      warning: 1,
    } as const;
    announceBlast(world, attack, this.position, TOUCH_RADIUS, () => {
      this.hasGoneOff = true;
      world.destroy(this);
    });
  }

  override onDestroyed(world: World): void {
    // The blast of the mine itself was already dealt when it went off by itself.
    const damage = this.hasGoneOff ? CHAIN_DAMAGE / 2 : CHAIN_DAMAGE;
    SporeField.of(world).burst(world, this.position, CHAIN_RADIUS, damage, CHAIN_DELAY);
  }
}

export interface NestPlan {
  /** Mines in the ring. */
  mines?: number;
  /** Seconds in which one lost mine grows back. */
  breeding?: number;
  toughness?: number;
  /** Metres per second towards `goal`. */
  drift?: number;
  goal?: Vector3;
}

const RING_RADIUS = 128;
const CLOUD_RADIUS = 118;
/** Below this density the nest has to gasp for air, above the other it closes again. */
const OPENS_BELOW = 0.36;
const SHUTS_ABOVE = 0.62;
const SPIN = 0.09;

/**
 * Chapter 4. A bulb that breeds mines inside a cloud of its own. As long as the cloud is thick
 * its petals are shut and nothing gets through. A chain of its mines blows the cloud away, and
 * then the heart lies open until the spores have grown back.
 */
export class SporeNest extends EnemyShip {
  readonly parts: PartModel;
  readonly shapes = [
    sphere('heart', [0, 6, 0], 19),
    sphere('hull', [0, -16, 0], 24),
    capsule('hull', [0, -34, 0], [0, -62, 0], 9),
  ];
  readonly boundingRadius = 72;
  override scrap = 22;
  /** 0 shut, 1 wide open, for the view. */
  openness = 0;
  isOpen = false;
  readonly mines: SporeMine[] = [];
  protected readonly flight = { speed: 0, turnRate: 0, thrustResponse: 1 };
  private readonly cloud: SporeCloud;
  private readonly slots: Vector3[];
  private turn = 0;
  private breed = 0;
  private readonly script = new ScriptRunner();
  private readonly plan: Required<NestPlan>;

  constructor(world: World, position: Vector3, plan: NestPlan = {}) {
    super('alien_spore_nest');
    this.surface = 'flesh';
    this.plan = {
      mines: 12,
      breeding: 3.4,
      toughness: 400,
      drift: 0,
      goal: position,
      ...plan,
    };
    this.parts = new PartModel([
      { id: 'heart', toughness: this.plan.toughness, isVital: true, armour: 0.95 },
      { id: 'hull', toughness: 1e6, overflow: 0, armour: 1 },
    ]);
    this.position.copyFrom(position);
    const tilt = Quaternion.RotationYawPitchRoll(
      world.rng.range(0, 6),
      world.rng.range(-0.5, 0.5),
      world.rng.range(-0.4, 0.4),
    );
    this.slots = Array.from({ length: this.plan.mines }, (_, i) => {
      const angle = (i / this.plan.mines) * 2 * Math.PI;
      const wave = Math.sin(angle * 3) * 22;
      return new Vector3(
        Math.cos(angle) * RING_RADIUS,
        wave,
        Math.sin(angle) * RING_RADIUS,
      ).applyRotationQuaternionInPlace(tilt);
    });
    this.cloud = SporeField.of(world).add({
      position,
      radius: CLOUD_RADIUS,
      regrowth: 0.075,
      resistance: 7,
      source: this,
    });
    this.script.start(this.spit(world));
  }

  /** Share of the ring that is filled. */
  get ring(): number {
    return this.mines.filter((mine) => mine.isAlive).length / this.slots.length;
  }

  /** Fills the ring at once, when the nest enters. */
  populate(world: World): this {
    while (this.ring < 1) this.breedMine(world);
    for (const mine of this.mines) mine.teleport(mine.home);
    return this;
  }

  override step(world: World, dt: number): void {
    // Rooted: it neither flies nor swerves, so the common flying is left out.
    if (this.stunned > 0) this.stunned -= dt;
    this.think(world, dt);
  }

  override onDestroyed(world: World): void {
    super.onDestroyed(world);
    this.script.stop();
    for (const mine of this.mines) if (mine.isAlive) world.destroy(mine);
  }

  protected think(world: World, dt: number): void {
    const { drift, goal, breeding } = this.plan;
    this.turn += SPIN * dt;
    goal.subtractToRef(this.position, course);
    const pace = drift * Math.min(1, course.length() / 60);
    if (drift > 0 && course.lengthSquared() > 1) course.normalize().scaleInPlace(pace);
    else course.setAll(0);
    Vector3.LerpToRef(this.velocity, course, dampFactor(1.5, dt), this.velocity);
    this.position.addInPlace(this.velocity.scaleToRef(dt, course));

    const { density } = this.cloud;
    if (!this.isOpen && density < OPENS_BELOW) this.setOpen(true);
    else if (this.isOpen && density > SHUTS_ABOVE) this.setOpen(false);
    this.openness = damp(this.openness, this.isOpen ? 1 : 0, 0.25, dt);

    this.breed -= dt;
    if (this.breed <= 0 && this.ring < 1 && !this.isOpen) {
      this.breed = breeding * world.director.pause;
      this.breedMine(world);
    }
    this.placeMines();
    this.script.step(dt);
  }

  private setOpen(isOpen: boolean): void {
    this.isOpen = isOpen;
    this.parts.setArmour('heart', isOpen ? 0 : 0.95);
  }

  private breedMine(world: World): void {
    const slot = this.slots.findIndex((_, i) => !this.mines[i]?.isAlive);
    if (slot < 0) return;
    const mine = new SporeMine(this.position);
    this.mines[slot] = mine;
    world.spawn(mine);
    this.placeMines();
  }

  private placeMines(): void {
    const c = Math.cos(this.turn);
    const s = Math.sin(this.turn);
    this.slots.forEach(({ x, y, z }, i) => {
      const mine = this.mines[i];
      if (!mine?.isAlive) return;
      mine.home.set(x * c - z * s, y, x * s + z * c).addInPlace(this.position);
    });
  }

  /** Gasping, it coughs spores at whoever is near. */
  private *spit(world: World): Script {
    for (;;) {
      yield 0.4;
      const prey = this.findPrey(world);
      if (!prey || !this.isOpen || this.stunned > 0) continue;
      if (Vector3.Distance(prey.position, this.position) > 900) continue;
      for (let i = 0; i < 5; i++) {
        this.fireAt(world, ALIEN_WEAPONS.spore, MOUTH, prey, 0.09);
        yield 0.14;
      }
      yield 1.7 * world.director.pause;
    }
  }
}

const MOUTH = new Vector3(0, 28, 0);
const course = new Vector3();
