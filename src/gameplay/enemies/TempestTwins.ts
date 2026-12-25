import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';

import type { ColliderShape } from '../collision';
import type { Entity } from '../Entity';
import type { Storm } from '../hazards/Storm';
import { dampFactor, forwardToRef, rightToRef, upToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import type { DamageResult } from '../PartModel';
import { ScriptRunner } from '../Script';
import type { Script } from '../Script';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { announceBeam } from './attacks';
import { Boss } from './Boss';
import { box, capsule, sphere } from './shapes';

/** Long hull, a horn at the bow that stretches the arc, a coil on the back that calls clouds. */
const SHAPES: readonly ColliderShape[] = [
  capsule('hull', [0, 0, -58], [0, 0, 62], 15),
  box('hull', [0, 0, -14], [38, 4, 22]),
  sphere('horn', [0, 5, 80], 12),
  sphere('coil', [0, 25, -12], 14),
  capsule('engine_l', [-23, 0, -80], [-23, 0, -52], 8),
  capsule('engine_r', [23, 0, -80], [23, 0, -52], 8),
];
const NOTHING: readonly ColliderShape[] = [];
export const TWIN_PARTS = ['horn', 'coil', 'engine_l', 'engine_r'] as const;

const HULL_TOUGHNESS = 3300;
/** Both have to fall within this time, seconds. Easy gives a little more. */
const FALL_SECONDS = 10;
const EASY_FALL_FACTOR = 1.4;
/** Share of the hull a twin comes back with. */
const REVIVED_SHARE = 0.35;
/** Seconds between two swaps of the shield, by phase. */
const SWAP_PAUSE = [15, 12, 9] as const;
/** The horns glow before the shield changes sides. */
const SWAP_NOTICE = 1.8;
const ARC = { damage: 48, warning: 1.5, radius: 15 } as const;
const DASH = { damage: 56, warning: 1.9, length: 1300, radius: 40, seconds: 1 } as const;
/** After a pincer both need a moment to find each other, and nobody holds the shield. */
const DAZED_SECONDS = 4.5;

/** Metres between hull and player from which on a twin steers around it. */
const GIVE_WAY_RANGE = 450;

/** Parts of a ship that goes dark instead of blowing up: the pair decides when it is over. */
class TwinParts extends PartModel {
  override damage(id: string, amount: number, ignoresShield = false): DamageResult {
    const result = super.damage(id, amount, ignoresShield);
    result.isFatal = false;
    return result;
  }
}

export class TempestTwin extends Boss {
  readonly phases = 3;
  readonly parts = new TwinParts([
    { id: 'hull', toughness: HULL_TOUGHNESS, isVital: true },
    { id: 'horn', toughness: 210, overflow: 0.35 },
    { id: 'coil', toughness: 210, overflow: 0.35 },
    { id: 'engine_l', toughness: 170, overflow: 0.35 },
    { id: 'engine_r', toughness: 170, overflow: 0.35 },
  ]);
  shapes = SHAPES;
  readonly boundingRadius = 98;
  override scrap = 120;
  protected readonly flight = { speed: 190, turnRate: 0.75, thrustResponse: 0.9 };

  /** Dark and adrift, waiting for its twin to bring it back. */
  isDown = false;
  /** Where the pair sends it, and how fast. */
  readonly goal = new Vector3();
  pace = 120;
  /** Course and time left of a dash. */
  dash: { velocity: Vector3; left: number } | null = null;

  constructor(
    kind: 'boss_tempest_gale' | 'boss_tempest_surge',
    readonly pair: TempestPair,
    /** Which side of the prey it takes. */
    readonly side: 1 | -1,
  ) {
    super(kind);
  }

  get isShielded(): boolean {
    return this.parts.isShieldUp;
  }

  works(part: (typeof TWIN_PARTS)[number]): boolean {
    return !this.isDown && this.parts.stateOf(part) !== PartState.Broken;
  }

  override onDamaged(_damage: unknown, world: World): void {
    if (this.isDown || this.parts.stateOf('hull') !== PartState.Broken) return;
    this.pair.fall(world, this);
  }

  override onDestroyed(world: World): void {
    super.onDestroyed(world);
    world.pickups.drop(world, 'core', 2, this.position, this.velocity);
  }

  bolt(world: World, prey: Entity): void {
    this.fireAt(world, ALIEN_WEAPONS.stormBolt, MUZZLE, prey, 0.03);
  }

  protected phaseByDamage(): number {
    return this.pair.phase;
  }

  protected onPhase(): void {
    // The pair changes its ways, not the single ship.
  }

  /** The two act as one: the pair holds the script. */
  protected *attacks(): Script {
    yield () => false;
  }

  protected move(world: World, dt: number): void {
    this.pair.step(world);
    if (this.isDown) {
      this.velocity.scaleInPlace(1 - dampFactor(1.6, dt));
      return;
    }
    if (this.dash) {
      this.dash.left -= dt;
      this.velocity.copyFrom(this.dash.velocity);
      if (this.dash.left > 0) return;
      this.dash = null;
      this.shapes = SHAPES;
      this.velocity.scaleInPlace(0.2);
    }
    if (this.pace === 0) this.velocity.scaleInPlace(1 - dampFactor(0.25, dt));
    this.goal.subtractToRef(this.position, course);
    const engines = 1 - 0.18 * this.parts.countBroken(['engine_l', 'engine_r']);
    const wantedPace = Math.min(this.pace, course.length() * 0.8 + 45);
    const pace = Math.min(wantedPace, this.giveWay(world)) * engines;
    if (this.velocity.length() > pace + 20) {
      this.velocity.scaleInPlace(1 - dampFactor(0.35, dt));
    }
    this.fly(world, course, pace, dt);
  }

  /**
   * Bends the course around the ship of the player and returns the speed that is fair so close
   * to it. A hull of this size may ram only along a lane that was announced.
   */
  private giveWay(world: World): number {
    const { player } = world;
    if (!player?.isAlive) return Infinity;
    player.position.subtractToRef(this.position, toPlayer);
    const gap = Math.max(0, toPlayer.length() - this.boundingRadius);
    if (gap > GIVE_WAY_RANGE) return Infinity;
    course.normalize();
    toPlayer.normalize();
    const towards = Vector3.Dot(course, toPlayer);
    if (towards > 0) {
      course.subtractInPlace(toPlayer.scaleInPlace(towards * 1.7));
      if (course.lengthSquared() < 0.05) upToRef(this.rotation, course);
    }
    return 70 + gap * 0.6;
  }

  /** Lets go along the corridor that was announced. Its hull passes, the harm is done there. */
  startDash(direction: Vector3): void {
    this.dash = {
      velocity: direction.scale(DASH.length / DASH.seconds),
      left: DASH.seconds,
    };
    this.shapes = NOTHING;
  }
}

/**
 * Boss of chapter 7: Gale and Surge. They share one shield and pass it back and forth, so only
 * one of them can be hurt at a time. When one falls the other revives it, unless it falls too
 * within ten seconds: whoever wears both down evenly wins.
 */
export class TempestPair {
  readonly gale = new TempestTwin('boss_tempest_gale', this, 1);
  readonly surge = new TempestTwin('boss_tempest_surge', this, -1);
  /** Who holds the shield now, null while nobody does. */
  holder: TempestTwin | null = null;
  /** Seconds until the shield changes sides. Below `SWAP_NOTICE` both horns glow. */
  swapIn: number = SWAP_PAUSE[0];
  /** The twin that lies dark, and the time at which it comes back. */
  fallen: { twin: TempestTwin; until: number } | null = null;
  phase = 1;

  private readonly script = new ScriptRunner();
  private lastStep = -1;
  private orbit = 0;
  private dazed = 0;
  private boltClock = 2;
  private formation: 'orbit' | 'line' | 'free' = 'orbit';

  constructor(private readonly storm: Storm) {}

  get twins(): readonly [TempestTwin, TempestTwin] {
    return [this.gale, this.surge];
  }

  get isSwapping(): boolean {
    return this.holder !== null && this.swapIn < SWAP_NOTICE;
  }

  /** Both stand without the shield. */
  get isExposed(): boolean {
    return this.holder === null;
  }

  other(twin: TempestTwin): TempestTwin {
    return twin === this.gale ? this.surge : this.gale;
  }

  enter(world: World, places: readonly [Vector3, Vector3]): void {
    for (const [index, twin] of this.twins.entries()) {
      const place = places[index];
      if (place) twin.position.copyFrom(place);
      twin.goal.copyFrom(twin.position);
      world.spawn(twin);
    }
    this.giveShield(world, this.gale);
    this.script.start(this.fight(world));
  }

  /** Runs once per simulation step, whichever twin asks first. */
  step(world: World): void {
    if (this.lastStep === world.time) return;
    const dt = this.lastStep < 0 ? 0 : world.time - this.lastStep;
    this.lastStep = world.time;
    if (this.twins.some(({ isAlive }) => !isAlive)) return;
    if (this.fallen && world.time >= this.fallen.until) this.revive(world, this.fallen.twin);
    this.updatePhase(world);
    this.stepShield(world, dt);
    this.stepFormation(world, dt);
    this.script.step(dt);
    this.guide();
  }

  /** The hull of a twin gave way. */
  fall(world: World, twin: TempestTwin): void {
    const other = this.other(twin);
    if (this.fallen) {
      // The second one within the time: now both are gone for good.
      this.script.stop();
      world.destroy(twin);
      world.destroy(other);
      return;
    }
    const factor = world.director.difficulty === 'easy' ? EASY_FALL_FACTOR : 1;
    this.fallen = { twin, until: world.time + FALL_SECONDS * factor };
    twin.isDown = true;
    twin.isUntouchable = true;
    twin.dash = null;
    twin.shapes = SHAPES;
    this.giveShield(world, null);
    this.formation = 'free';
    this.script.start(this.mourn(world, twin, other));
    world.events.emit('blast', {
      position: twin.position.clone(),
      radius: 60,
      damage: 'electric',
    });
  }

  private revive(world: World, twin: TempestTwin): void {
    this.fallen = null;
    twin.isDown = false;
    twin.isUntouchable = false;
    const change = twin.parts.repair('hull', REVIVED_SHARE);
    if (change) {
      const position = twin.position.clone();
      world.events.emit('partChanged', { entityId: twin.id, position, ...change });
    }
    this.giveShield(world, twin);
    this.formation = 'orbit';
    this.script.start(this.fight(world));
  }

  private updatePhase(world: World): void {
    const left = (this.gale.parts.conditionOf('hull') + this.surge.parts.conditionOf('hull')) / 2;
    const phase = left > 0.68 ? 1 : left > 0.36 ? 2 : 3;
    if (phase <= this.phase) return;
    this.phase = phase;
    if (phase === 3) this.storm.gusts = { calm: [5, 9], push: 190 };
    if (!this.fallen) this.script.start(this.fight(world));
  }

  private stepShield(world: World, dt: number): void {
    for (const twin of this.twins) {
      const other = this.other(twin);
      const mine = twin.parts.conditionOf('hull');
      // Hurting the weaker one further only makes the end harder.
      const isTooWeak = mine < 0.3 && other.parts.conditionOf('hull') > mine + 0.18;
      twin.priority = twin.isDown
        ? -Infinity
        : this.fallen
          ? 3000
          : twin.isShielded
            ? -2600
            : isTooWeak
              ? -5000
              : 0;
    }
    if (this.fallen) return;
    if (this.dazed > 0) {
      this.dazed -= dt;
      if (this.dazed <= 0) this.giveShield(world, this.weaker());
      return;
    }
    this.swapIn -= dt;
    if (this.swapIn > 0 || !this.holder) return;
    this.flash(world);
    this.giveShield(world, this.other(this.holder));
  }

  /** The one that needs it more. */
  private weaker(): TempestTwin {
    const { gale, surge } = this;
    return gale.parts.conditionOf('hull') <= surge.parts.conditionOf('hull') ? gale : surge;
  }

  private giveShield(world: World, twin: TempestTwin | null): void {
    this.holder = twin;
    this.swapIn = SWAP_PAUSE[this.phase - 1] ?? SWAP_PAUSE[0];
    for (const each of this.twins) {
      const isHolder = each === twin;
      if (each.isShielded === isHolder) continue;
      // Nothing gets through while it lasts: the way is to shoot at the other one.
      each.parts.shield = isHolder ? Infinity : 0;
      world.events.emit('shieldChanged', {
        entityId: each.id,
        isUp: isHolder,
        position: each.position.clone(),
      });
    }
  }

  /** Harmless arc from one to the other as the shield goes over. */
  private flash(world: World): void {
    world.events.emit('beamFired', {
      ownerId: this.gale.id,
      damage: 'electric',
      origin: this.gale.position.clone(),
      end: this.surge.position.clone(),
      radius: 4,
      seconds: 0.18,
    });
  }

  private stepFormation(world: World, dt: number): void {
    const prey = world.player;
    if (!prey?.isAlive) return;
    if (this.formation === 'orbit') {
      this.orbit += 0.2 * dt;
      for (const twin of this.twins) {
        const angle = this.orbit + (twin.side > 0 ? 0 : Math.PI);
        twin.pace = 260;
        twin.goal.set(Math.cos(angle) * 560, twin.side * 90, Math.sin(angle) * 560);
        twin.goal.addInPlace(prey.position);
        twin.goal.addInPlace(prey.velocity);
      }
    }
    this.boltClock -= dt;
    if (this.boltClock > 0) return;
    const beat = Math.floor(world.time * 5) % 11;
    this.boltClock = 0.2;
    for (const twin of this.twins) {
      const isFiring = twin.side > 0 ? beat < 3 : beat >= 5 && beat < 8;
      if (!isFiring || twin.isDown || twin.dash || this.dazed > 0) continue;
      if (Vector3.Distance(twin.position, prey.position) < 900) twin.bolt(world, prey);
    }
  }

  /** Keeps both inside the storm. */
  private guide(): void {
    for (const twin of this.twins) {
      const far = twin.goal.length();
      if (far > 2400) twin.goal.scaleInPlace(2400 / far);
    }
  }

  private *fight(world: World): Script {
    this.formation = 'orbit';
    yield 3 * world.director.pause;
    for (let round = 0; ; round++) {
      if (this.twins.every((twin) => twin.works('horn'))) {
        yield* this.sweep(world, 2 + this.phase);
      }
      yield 2.2 * world.director.pause;
      yield* this.pincer(world);
      yield (DAZED_SECONDS + 0.5) * Math.min(1, world.director.pause);
      yield* this.callClouds(world, this.phase + 1);
      yield 2.4 * world.director.pause;
    }
  }

  /** They take their places on both sides above the prey and dive; the arc sweeps down. */
  private *sweep(world: World, count: number): Script {
    const prey = world.player;
    if (!prey?.isAlive) return;
    this.formation = 'line';
    const along = forwardToRef(prey.flight.heading, new Vector3());
    const across = rightToRef(prey.flight.heading, new Vector3());
    const above = upToRef(prey.flight.heading, new Vector3());
    if (world.rng.chance(0.5)) above.scaleInPlace(-1);
    const setOut = (height: number, ahead: number): void => {
      for (const twin of this.twins) {
        twin.pace = 330;
        prey.position.addToRef(across.scaleToRef(twin.side * 430, scratch), twin.goal);
        twin.goal.addInPlace(above.scaleToRef(height, scratch));
        twin.goal.addInPlace(along.scaleToRef(ahead, scratch));
      }
    };
    const until = world.time + 4.5;
    yield () => {
      setOut(430, 220);
      const isPlaced = this.twins.every((twin) => Vector3.Distance(twin.position, twin.goal) < 170);
      return isPlaced || world.time > until;
    };
    setOut(-760, 420);
    for (let i = 0; i < count; i++) {
      this.arc(world);
      yield 0.8;
    }
    yield world.director.warningTime(ARC.warning);
    this.formation = 'orbit';
  }

  /** One discharge between the horns, aimed at where the twins will be when it lands. */
  private arc(world: World): void {
    const { gale, surge } = this;
    const landsAt = world.time + world.director.warningTime(ARC.warning);
    const shape = {
      kind: 'beam' as const,
      origin: new Vector3(),
      direction: new Vector3(0, 0, 1),
      length: 1,
      radius: ARC.radius,
    };
    const follow = (): void => {
      const left = Math.max(0, landsAt - world.time);
      gale.position.addToRef(gale.velocity.scaleToRef(left, scratch), shape.origin);
      surge.position.addToRef(surge.velocity.scaleToRef(left, scratch), shape.direction);
      shape.direction.subtractInPlace(shape.origin);
      shape.length = shape.direction.length();
      shape.direction.normalize();
    };
    follow();
    const { damage, warning } = ARC;
    announceBeam(world, { owner: gale, damage, kind: 'electric', warning }, shape, {
      lockBefore: 0.55,
      seconds: 0.4,
      track: follow,
    });
  }

  /** Both dash through the prey from opposite sides, on crossing lanes. */
  private *pincer(world: World): Script {
    const prey = world.player;
    if (!prey?.isAlive) return;
    this.formation = 'free';
    const across = rightToRef(prey.flight.heading, new Vector3());
    const until = world.time + 3.5;
    yield () => {
      for (const twin of this.twins) {
        twin.pace = 330;
        prey.position.addToRef(across.scaleToRef(twin.side * 660, scratch), twin.goal);
        twin.goal.addInPlace(prey.velocity);
        twin.goal.y += twin.side * 130;
      }
      const isPlaced = this.twins.every((twin) => Vector3.Distance(twin.position, twin.goal) < 200);
      return isPlaced || world.time > until;
    };
    const warning = world.director.warningTime(DASH.warning);
    let hits = 0;
    const landsAt = world.time + warning;
    for (const twin of this.twins) {
      const shape = {
        kind: 'corridor' as const,
        origin: twin.position.clone(),
        direction: new Vector3(),
        length: DASH.length,
        radius: DASH.radius,
      };
      const follow = (): void => {
        prey.velocity.scaleToRef(Math.max(0, landsAt - world.time), scratch);
        scratch.addInPlace(prey.position);
        twin.goal.copyFrom(scratch);
        shape.origin.copyFrom(twin.position);
        scratch.subtractToRef(shape.origin, shape.direction).normalize();
      };
      follow();
      // Stands on the brakes and aims: the hull has to follow the lane that was announced.
      twin.pace = 0;
      world.telegraphs.warn(world, {
        ownerId: twin.id,
        shape,
        delay: warning,
        lockBefore: 0.7,
        onTrack: follow,
        onLand: () => {
          if (twin.isDown) return;
          hits += world.strike(shape, DASH.damage, 'electric', twin.faction, twin.id);
          twin.startDash(shape.direction);
        },
      });
    }
    yield warning + DASH.seconds;
    this.formation = 'orbit';
    if (hits > 0 || this.fallen) return;
    // Both missed: they have lost sight of each other, and the shield with it.
    this.dazed = DAZED_SECONDS;
    this.giveShield(world, null);
    for (const twin of this.twins) twin.pace = 60;
  }

  /** Lightning from the clouds around, one bolt after the other, called down on the prey. */
  private *callClouds(world: World, count: number): Script {
    const prey = world.player;
    if (!prey?.isAlive || !this.twins.some((twin) => twin.works('coil'))) return;
    const near = [...this.storm.clouds]
      .filter(({ isStriking }) => !isStriking)
      .sort(
        (a, b) =>
          Vector3.DistanceSquared(a.position, prey.position) -
          Vector3.DistanceSquared(b.position, prey.position),
      )
      .slice(0, count);
    const callers = this.twins.filter((twin) => twin.works('coil'));
    for (const [index, cloud] of near.entries()) {
      const caller = callers[index % callers.length];
      if (!caller || caller.isDown) continue;
      cloud.charge = 1;
      world.events.emit('beamFired', {
        ownerId: caller.id,
        damage: 'electric',
        origin: caller.position.clone(),
        end: cloud.position.clone(),
        radius: 3,
        seconds: 0.18,
      });
      this.storm.strikeFrom(world, cloud, prey);
      yield 0.7;
    }
    yield 1.4;
  }

  /** The survivor stays with its twin and pours itself into it. Now it can be hurt. */
  private *mourn(world: World, twin: TempestTwin, other: TempestTwin): Script {
    for (;;) {
      other.pace = 150;
      other.goal.copyFrom(twin.position);
      other.goal.y += 210;
      if (Vector3.Distance(other.position, twin.position) < 700) {
        world.events.emit('beamFired', {
          ownerId: other.id,
          damage: 'electric',
          origin: other.position.clone(),
          end: twin.position.clone(),
          radius: 3,
          seconds: 0.15,
        });
      }
      yield 0.3;
    }
  }
}

const MUZZLE = new Vector3(0, -8, 70);
const course = new Vector3();
const toPlayer = new Vector3();
const scratch = new Vector3();
