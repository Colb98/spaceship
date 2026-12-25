import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';

import type { ColliderShape } from '../collision';
import { Entity } from '../Entity';
import { clamp, forwardToRef, lookRotationToRef, rightToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import type { DamageResult } from '../PartModel';
import type { Script } from '../Script';
import type { WeakSpot } from '../weakSpots';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { announceBeam, announceBlast, predict } from './attacks';
import { Boss } from './Boss';
import { EnemyShip } from './EnemyShip';
import { capsule, sphere } from './shapes';

const PARTS = ['wing_l', 'wing_r', 'engine', 'claw'] as const;
type RevenantPart = (typeof PARTS)[number];

const HULL_TOUGHNESS = 560;
const PART_TOUGHNESS = 135;
/** The parts shield the hull: armour of the hull with all four of them. */
const HULL_ARMOUR = 0.8;
/** Seconds he needs at a wreck to patch himself up, and what it gives him. */
const MEND_SECONDS = 5.5;
const MENDED_SHARE = 0.65;
/** Seconds he reels after someone shot the wreck away under him. */
const REEL_SECONDS = 4.5;
const SLASH = { damage: 44, warning: 1.5, length: 950, radius: 19, seconds: 0.95 } as const;
/** Seconds he drifts after a slash before he has his nose round. */
const OVERSHOOT_SECONDS = 1.5;
const PULSE = { damage: 8, warning: 1.5, radius: 270 } as const;
const VOLLEY = { damage: 34, warning: 1.2, length: 1300, radius: 9 } as const;
const DODGE_SECONDS = 0.45;
/** Seconds between his death and his return. */
const GRAVE_SECONDS = 4.6;
const DECOY_SECONDS = 6.5;
const NOTHING: readonly ColliderShape[] = [];

/** Wreck of a human fighter or hull plate that is large enough to be worn again. */
export class ScrapHeap extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 150, isVital: true }]);
  readonly shapes = [
    capsule('hull', [0, 0, -13], [0, 0, 12], 6),
    capsule('hull', [-12, 1, -3], [12, -1, -3], 3.5),
  ];
  readonly boundingRadius = 20;

  constructor(position: Vector3, turn: number) {
    super('prop_scrap_heap', 'neutral');
    this.position.copyFrom(position);
    lookRotationToRef(
      new Vector3(Math.sin(turn), Math.sin(turn * 1.7) * 0.5, Math.cos(turn)).normalize(),
      Vector3.UpReadOnly,
      this.rotation,
    );
  }

  step(_world: World, _dt: number): void {
    // Dead, until he needs it.
  }
}

/** A dead human fighter that he makes fly again. It falls apart when he does. */
export class Husk extends EnemyShip {
  readonly parts = new PartModel([{ id: 'hull', toughness: 75, isVital: true }]);
  readonly shapes = [
    capsule('hull', [0, 0, -5], [0, 0, 6], 2.4),
    capsule('hull', [-6, 0, -2], [6, 0, -2], 1.4),
  ];
  readonly boundingRadius = 8.5;
  override scrap = 5;
  protected readonly flight = { speed: 205, turnRate: 1.35, thrustResponse: 0.8 };
  private clock: number;
  private shotClock = 1;

  constructor(
    private readonly master: Revenant,
    seed: number,
  ) {
    super('alien_husk');
    this.clock = seed * 2.1;
  }

  protected think(world: World, dt: number): void {
    if (!this.master.isAlive || this.master.isGone) {
      world.destroy(this);
      return;
    }
    this.clock += dt;
    const prey = this.findPrey(world);
    if (!prey) return;
    // Comes in, fires and swings wide: like a pilot who has forgotten why.
    const isDiving = Math.sin(this.clock * 0.8) > -0.2;
    prey.position.subtractToRef(this.position, course);
    const gap = Math.max(course.length(), 1);
    if (!isDiving || gap < 90) {
      course.scaleInPlace(-0.4).addInPlace(rightToRef(this.rotation, side).scaleInPlace(260));
    }
    this.fly(world, course, this.flight.speed, dt);
    this.shotClock -= dt;
    if (this.shotClock > 0 || gap > 560 || this.facing(prey.position) < 0.95) return;
    this.shotClock = 0.32 * world.director.pause;
    this.fireAt(world, ALIEN_WEAPONS.alienBolt, NOSE, prey, 0.035);
  }
}

/** Looks like him to every seeker: draws the lock of the player away for a while. */
export class RevenantDecoy extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 45, isVital: true }]);
  readonly shapes = [sphere('hull', [0, 0, 0], 4)];
  readonly boundingRadius = 5;

  constructor(private left = DECOY_SECONDS) {
    super('revenant_decoy', 'alien');
  }

  step(world: World, dt: number): void {
    this.velocity.scaleInPlace(1 - Math.min(1, dt * 0.4));
    this.position.addInPlace(this.velocity.scaleToRef(dt, side));
    this.left -= dt;
    if (this.left <= 0) world.destroy(this);
  }
}

/** Nothing kills him at once: he decides himself when he is dead. */
class RevenantParts extends PartModel {
  override damage(id: string, amount: number, ignoresShield = false): DamageResult {
    const result = super.damage(id, amount, ignoresShield);
    result.isFatal = false;
    return result;
  }
}

export type RevenantMood = 'duel' | 'slash' | 'flee' | 'mend' | 'reel' | 'dead';

/**
 * Boss of chapter 6: the ace who does not stay dead. He flies like the player, with a dodge, an
 * EMP and decoys; he slashes past with his wings, raises dead fighters, and patches himself up
 * at the wrecks around the arena. Every wreck that is shot before he reaches it is one life less.
 */
export class Revenant extends Boss {
  readonly phases = 3;
  readonly parts = new RevenantParts([
    { id: 'hull', toughness: HULL_TOUGHNESS, isVital: true, armour: HULL_ARMOUR },
    ...PARTS.map((id) => ({ id, toughness: PART_TOUGHNESS, overflow: 0 })),
  ]);
  shapes: readonly ColliderShape[] = BODY;
  readonly boundingRadius = 19;
  override readonly isSectioned = true;
  override scrap = 240;
  override readonly stunFactor = 0.45;
  protected readonly flight = { speed: 235, turnRate: 1.9, thrustResponse: 0.45 };

  mood: RevenantMood = 'duel';
  readonly heaps: ScrapHeap[] = [];
  /** The wreck he is on his way to, for the marker and the bot. */
  goal: ScrapHeap | null = null;
  /** Deaths so far. The third one lasts. */
  deaths = 0;
  /** Parts that he patched up at a wreck. */
  mended = 0;
  /** Wrecks that were shot away under him. */
  denied = 0;
  private slashWay: Vector3 | null = null;
  private slashLeft = 0;
  private overshoot = 0;
  private wound: RevenantPart | null = null;
  private dodgeTime = 0;
  private dodgeClock = 0;
  private dodgeSide = 1;
  private shotClock = 1;
  private pass = 0;
  private husks: Husk[] = [];
  /** Parts that he has given up for this life. */
  private readonly given = new Set<string>();

  constructor() {
    super('boss_revenant');
  }

  /** Dead for the moment: his husks fall with him. */
  get isGone(): boolean {
    return this.mood === 'dead';
  }

  /** Each part that he loses lays his hull a little more open, the engine as much as a wing. */
  override refineSpot(spot: WeakSpot): boolean {
    spot.isKey = true;
    return true;
  }

  works(part: RevenantPart): boolean {
    return this.parts.stateOf(part) !== PartState.Broken;
  }

  override onDamaged(_damage: unknown, world: World): void {
    if (this.mood === 'dead') return;
    const broken = this.parts.countBroken(PARTS);
    this.parts.setArmour('hull', HULL_ARMOUR * (1 - broken / PARTS.length));
    if (this.parts.stateOf('hull') === PartState.Broken) {
      this.die(world);
      return;
    }
    if (this.wound || this.mood === 'reel') return;
    // A part that has just gone: he wants it back.
    this.wound = PARTS.find((id) => !this.works(id) && !this.given.has(id)) ?? null;
  }

  override onDestroyed(world: World): void {
    super.onDestroyed(world);
    world.pickups.drop(world, 'core', 4, this.position, this.velocity);
    for (const husk of this.husks) if (husk.isAlive) world.destroy(husk);
  }

  protected phaseByDamage(): number {
    return this.deaths + 1;
  }

  protected onPhase(): void {
    this.given.clear();
    this.wound = null;
    this.goal = null;
    this.slashWay = null;
  }

  protected *attacks(world: World, phase: number): Script {
    // A phase begins with his death.
    if (this.isGone) yield* this.rise(world);
    yield 1.2;
    for (let round = 0; ; round++) {
      if (this.wound) {
        yield* this.patchUp(world, this.wound);
        continue;
      }
      const isWounded = (): boolean => this.wound !== null;
      yield* this.wait(world, 2.6, isWounded);
      if (isWounded()) continue;
      const strikes = phase === 1 ? 1 : 2;
      if (this.works('wing_l') || this.works('wing_r')) {
        for (let i = 0; i < strikes && !isWounded(); i++) yield* this.slash(world);
      } else yield* this.volley(world);
      yield* this.wait(world, 1.8, isWounded);
      if (isWounded()) continue;
      if (round % 2 === 0) this.dropDecoys(world);
      else this.pulse(world);
      if (phase >= 2 && round % 3 === 0) this.raise(world, phase);
      if (phase === 3 && !isWounded()) {
        yield* this.wait(world, 1, isWounded);
        yield* this.volley(world);
      }
    }
  }

  protected move(world: World, dt: number): void {
    this.dodge(world, dt);
    this.pass += dt;
    const engine = this.works('engine') ? 1 : 0.72;
    if (this.mood === 'dead') {
      this.velocity.scaleInPlace(1 - Math.min(1, dt * 0.8));
      return;
    }
    if (this.slashWay) {
      this.slashLeft -= dt;
      this.velocity.copyFrom(this.slashWay).scaleInPlace(SLASH.length / SLASH.seconds);
      if (this.slashLeft > 0) return;
      this.slashWay = null;
      this.shapes = BODY;
      this.overshoot = OVERSHOOT_SECONDS;
      this.velocity.scaleInPlace(0.2);
    }
    this.overshoot = Math.max(0, this.overshoot - dt);
    // Past the target he needs a moment to turn: the best time to hit him.
    if (this.mood === 'reel' || this.overshoot > 0) {
      this.velocity.scaleInPlace(1 - Math.min(1, dt * 1.2));
      return;
    }
    const { goal } = this;
    if (goal && (this.mood === 'flee' || this.mood === 'mend')) {
      goal.position.subtractToRef(this.position, course);
      const gap = course.length();
      const pace = this.mood === 'mend' ? Math.min(60, gap) : clamp(gap * 1.3, 70, 330) * engine;
      if (gap > 1) this.fly(world, course, pace, dt);
      return;
    }
    const prey = this.findPrey(world);
    if (!prey) return;
    prey.position.subtractToRef(this.position, course);
    const gap = Math.max(course.length(), 1);
    const isPressing = Math.sin(this.pass * 0.6) > -0.4;
    if (isPressing) {
      course.addInPlace(prey.velocity.scaleToRef(clamp(gap / 700, 0, 1.1), side));
    } else {
      // Loops round to come back on the tail.
      forwardToRef(prey.rotation, side).scaleInPlace(-280);
      course.addInPlace(side).addInPlace(rightToRef(this.rotation, side).scaleInPlace(150));
    }
    const pace = isPressing
      ? clamp(prey.velocity.length() + (gap - 250) * 0.65, 105, 310)
      : this.flight.speed * 1.2;
    this.fly(world, course, pace * engine, dt);
    this.shotClock -= dt;
    if (this.shotClock > 0 || gap > 640 || this.facing(prey.position) < 0.968) return;
    this.shotClock = Math.floor(world.time * 1.4) % 3 === 0 ? 0.55 : 0.12;
    const muzzle = this.dodgeSide > 0 ? GUN_R : GUN_L;
    this.fireAt(world, ALIEN_WEAPONS.alienNeedle, muzzle, prey, 0.016);
  }

  private *wait(world: World, seconds: number, isOver: () => boolean): Script {
    const until = world.time + seconds * world.director.pause;
    yield () => world.time >= until || isOver();
  }

  /** Flees to the nearest wreck and patches a part with it, unless the wreck is gone first. */
  private *patchUp(world: World, part: RevenantPart): Script {
    const goal = this.nearestHeap(world);
    if (!goal) {
      this.given.add(part);
      this.wound = null;
      return;
    }
    this.goal = goal;
    this.mood = 'flee';
    yield () => !goal.isAlive || Vector3.Distance(goal.position, this.position) < 34;
    if (goal.isAlive) {
      this.mood = 'mend';
      // Without the claw he has to pick the pieces with his teeth.
      const seconds = MEND_SECONDS * (this.works('claw') ? 1 : 1.8);
      const until = world.time + seconds * world.director.pause;
      yield () => !goal.isAlive || world.time >= until;
    }
    this.goal = null;
    if (goal.isAlive) {
      world.destroy(goal);
      const change = this.parts.repair(part, MENDED_SHARE);
      const broken = this.parts.countBroken(PARTS);
      this.parts.setArmour('hull', HULL_ARMOUR * (1 - broken / PARTS.length));
      if (change) {
        const position = this.position.clone();
        world.events.emit('partChanged', { entityId: this.id, position, ...change });
      }
      this.mended++;
      this.wound = null;
      this.mood = 'duel';
      return;
    }
    // Shot away under his hands: for a moment he does not know what to do.
    this.denied++;
    this.given.add(part);
    this.wound = null;
    this.mood = 'reel';
    yield REEL_SECONDS;
    this.mood = 'duel';
  }

  private nearestHeap(world: World): ScrapHeap | null {
    let best: ScrapHeap | null = null;
    let nearest = Infinity;
    const { player } = world;
    for (const heap of this.heaps) {
      if (!heap.isAlive) continue;
      // Rather one that the player is not sitting next to.
      const guard = player ? Vector3.Distance(heap.position, player.position) : 1000;
      const gap = Vector3.Distance(heap.position, this.position) + Math.max(0, 420 - guard) * 2;
      if (gap >= nearest) continue;
      nearest = gap;
      best = heap;
    }
    return best;
  }

  /** Rushes through the ship along the corridor that was announced, wings first. */
  private *slash(world: World): Script {
    const prey = this.findPrey(world);
    if (!prey) return;
    const shape = {
      kind: 'corridor' as const,
      origin: this.position.clone(),
      direction: new Vector3(0, 0, 1),
      length: SLASH.length,
      radius: SLASH.radius,
    };
    const aim = (): void => {
      shape.origin.copyFrom(this.position);
      predict(prey, 0.55).subtractToRef(this.position, shape.direction).normalize();
    };
    aim();
    const delay = world.director.warningTime(SLASH.warning);
    this.mood = 'slash';
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape,
      delay,
      lockBefore: 0.75,
      onTrack: aim,
      onLand: () => {
        world.strike(shape, SLASH.damage, 'kinetic', this.faction, this.id);
        this.slashWay = shape.direction.clone();
        this.slashLeft = SLASH.seconds;
        // The harm is done along the corridor, his hull itself passes through.
        this.shapes = NOTHING;
        lookRotationToRef(shape.direction, Vector3.UpReadOnly, this.rotation);
      },
    });
    yield delay + SLASH.seconds + OVERSHOOT_SECONDS;
    this.endSlash();
  }

  private endSlash(): void {
    // He may have died or been hurt in the meantime.
    if (this.mood !== 'slash') return;
    this.mood = 'duel';
    this.shapes = BODY;
  }

  /** Three beams from the nose, one after the other. */
  private *volley(world: World): Script {
    for (let i = 0; i < 3; i++) {
      const prey = this.findPrey(world);
      if (!prey) return;
      const origin = this.position.clone();
      const direction = predict(prey, 0.4 + i * 0.35)
        .subtract(origin)
        .normalize();
      const attack = { owner: this, kind: 'laser', ...VOLLEY } as const;
      const { length, radius } = VOLLEY;
      announceBeam(world, attack, { kind: 'beam', origin, direction, length, radius });
      yield 0.5;
    }
    yield 1;
  }

  /** The same trick the player has: it costs the shield and blinds the instruments. */
  private pulse(world: World): void {
    const { player } = world;
    if (!player?.isAlive) return;
    if (Vector3.Distance(player.position, this.position) > PULSE.radius * 1.8) return;
    const center = this.position.add(this.velocity.scale(0.8));
    const attack = { owner: this, kind: 'electric', ...PULSE } as const;
    announceBlast(world, attack, center, PULSE.radius, () => {
      if (Vector3.Distance(player.position, center) > PULSE.radius || player.isUntouchable) return;
      player.disrupt(world, 3);
    });
  }

  private dropDecoys(world: World): void {
    const { player } = world;
    for (const s of [-1, 1]) {
      const decoy = new RevenantDecoy();
      decoy.position.copyFrom(this.position);
      rightToRef(this.rotation, side).scaleInPlace(s * 55);
      decoy.velocity.copyFrom(this.velocity).scaleInPlace(0.5).addInPlace(side);
      world.spawn(decoy);
      if (s > 0 && player?.targetId === this.id) {
        player.targeting.targetId = decoy.id;
        player.targeting.lockProgress = 0;
      }
    }
    // Missiles on their way go for the bait as well.
    for (const shot of world.projectiles.pool) {
      if (shot.isActive && shot.targetId === this.id) shot.targetId = 0;
    }
  }

  /** Wrecks nearby get up and fly. */
  private raise(world: World, phase: number): void {
    this.husks = this.husks.filter(({ isAlive }) => isAlive);
    const count = Math.min(phase === 2 ? 2 : 3, 4 - this.husks.length);
    const sources = this.heaps.filter((heap) => heap.isAlive && heap !== this.goal);
    for (let i = 0; i < count; i++) {
      const source = sources[i % Math.max(1, sources.length)];
      if (!source) return;
      const husk = new Husk(this, i);
      husk.position.copyFrom(source.position).addInPlaceFromFloats(i * 26 - 20, 30, 0);
      husk.velocity.copyFrom(Vector3.UpReadOnly).scaleInPlace(60);
      this.husks.push(world.spawn(husk));
      const position = source.position.clone();
      world.events.emit('blast', { position, radius: 35, damage: 'rift' });
    }
  }

  private dodge(world: World, dt: number): void {
    this.dodgeClock -= dt;
    this.dodgeTime = Math.max(0, this.dodgeTime - dt);
    const isSolid = this.mood === 'mend' || this.mood === 'reel' || this.overshoot > 0;
    this.isUntouchable = this.mood === 'dead' || this.dodgeTime > DODGE_SECONDS * 0.35;
    if (this.dodgeTime > 0) {
      rightToRef(this.rotation, side).scaleInPlace(this.dodgeSide * 180 * dt);
      this.position.addInPlace(side);
      return;
    }
    if (this.dodgeClock > 0 || isSolid || this.mood === 'dead' || this.slashWay) return;
    // Slower to react once an engine is gone.
    const danger = world.projectiles.pool.some(
      (shot) =>
        shot.isActive &&
        shot.faction === 'player' &&
        Vector3.DistanceSquared(shot.position, this.position) < 120 * 120,
    );
    if (!danger || !world.rng.chance(this.works('engine') ? 0.05 : 0.02)) return;
    this.dodgeTime = DODGE_SECONDS;
    this.dodgeClock = world.rng.range(2.4, 4.2);
    this.dodgeSide = world.rng.chance(0.5) ? 1 : -1;
    const direction = rightToRef(this.rotation, new Vector3()).scaleInPlace(this.dodgeSide);
    world.events.emit('dodged', { entityId: this.id, direction });
  }

  /** Dead, for now. While there is a wreck left to wear he gets up again, three times at most. */
  private die(world: World): void {
    this.deaths++;
    const position = this.position.clone();
    world.telegraphs.cancelOwner(world, this.id);
    if (this.deaths >= this.phases) {
      world.destroy(this);
      return;
    }
    this.mood = 'dead';
    this.isUntouchable = true;
    this.goal = null;
    this.wound = null;
    this.shapes = NOTHING;
    world.events.emit('blast', { position, radius: 90, damage: 'explosive' });
    for (const husk of this.husks) if (husk.isAlive) world.destroy(husk);
  }

  private *rise(world: World): Script {
    yield GRAVE_SECONDS;
    const heap = this.nearestHeap(world);
    if (heap) {
      this.teleport(heap.position);
      world.destroy(heap);
    }
    this.parts.repair('hull', 1);
    // What he finds decides how whole he is: with a wreck all parts, without one only half.
    const share = heap ? 1 : 0.4;
    for (const id of PARTS) this.parts.repair(id, share);
    this.parts.setArmour('hull', HULL_ARMOUR);
    world.events.emit('blast', { position: this.position.clone(), radius: 120, damage: 'rift' });
    this.shapes = BODY;
    this.mood = 'duel';
    this.isUntouchable = false;
  }
}

const BODY: readonly ColliderShape[] = [
  capsule('hull', [0, 0, -9], [0, 0, 12], 3.4),
  capsule('wing_l', [-4, 0, -2], [-15, 1.5, -7], 2.2),
  capsule('wing_r', [4, 0, -2], [15, 1.5, -7], 2.2),
  // The blades in front of the wings: what is seen there can be hit there.
  capsule('wing_l', [-8.3, 0, 1], [-8.1, 0, 10], 0.9),
  capsule('wing_r', [8.9, 0.4, 1], [8.2, 0.3, 12], 0.9),
  capsule('engine', [0, 1, -14], [0, 1, -10], 3.4),
  capsule('claw', [0, -4.5, 2], [0, -5, 9], 2.6),
];
const GUN_L = new Vector3(-6, 0, 6);
const GUN_R = new Vector3(6, 0, 6);
const NOSE = new Vector3(0, 0, 6);
const course = new Vector3();
const side = new Vector3();
