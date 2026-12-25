import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';

import { throwBoulder } from '../Boulder';
import type { ColliderShape } from '../collision';
import type { Damage, Entity } from '../Entity';
import { clamp, dampFactor, forwardToRef, lookRotationToRef, rotateToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import { aimMouth } from '../PortalSystem';
import type { MouthPlan, Portal } from '../PortalSystem';
import type { Script } from '../Script';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { announceBeam, announceBlast, predict, scatter } from './attacks';
import { Blinker } from './Blinker';
import { Boss, withoutParts } from './Boss';
import { box, capsule, sphere } from './shapes';

/** Six legs in a wheel around the body, seen from behind. Angles in degrees clockwise from above. */
const LEGS = [30, 90, 150, 210, 270, 330].map((degrees, index) => {
  const angle = (degrees * Math.PI) / 180;
  const [x, y] = [Math.sin(angle), Math.cos(angle)];
  return { id: `leg_${String(index + 1)}`, x, y };
});
const LEG_IDS = LEGS.map(({ id }) => id);

/** The loom: the glowing gland at her back that spins the threads. */
const LOOM = new Vector3(0, 0, -52);
const SHAPES: readonly ColliderShape[] = [
  sphere('loom', [LOOM.x, LOOM.y, LOOM.z], 15),
  capsule('hull', [0, 0, -26], [0, 0, 26], 24),
  box('hull', [0, 0, 44], [30, 26, 7]),
  ...LEGS.flatMap(({ id, x, y }) => [
    sphere(id, [x * 60, y * 60, 22], 8.5),
    capsule(id, [x * 20, y * 20, 6], [x * 60, y * 60, 22], 4.5),
    capsule(id, [x * 60, y * 60, 22], [x * 100, y * 100, -12], 3.5),
  ]),
];

const PORTAL_RADIUS = 36;
/** Free way between the loom and the mouth behind it: room to come out of it and turn. */
const LOOM_GAP = 230;
/** Distance from the middle of her web at which she turns back, metres. */
const LEASH = 1000;
/** Damage to the loom in one go that makes her flinch and close every way to it. */
const FLINCH_DAMAGE = 1000;
/** Armour of the loom while she guards it: a lucky shot past her flank does little. */
const COVERED = 0.6;
/** The way back stays open this long after a thread has burnt. */
const OPEN_SECONDS = 7.5;
const THREAD = { damage: 58, kind: 'rift' } as const;

/**
 * Boss of chapter 8, a spider two hundred metres across that never shows her back. Her threads
 * leave the loom at her back, enter a mouth behind her and come out behind the player. The mouth
 * stays open for a while: the way of the thread is also the way to the loom.
 *
 * Phases: single threads and rocks thrown through space; then she swaps places with her prey
 * and spins nets; in the end two threads at once, with Blinkers to help.
 */
export class Riftweaver extends Boss {
  readonly phases = 3;
  readonly parts = new PartModel([
    { id: 'loom', toughness: 14_000, isVital: true, armour: COVERED },
    { id: 'hull', toughness: 1e6, overflow: 0, armour: 1 },
    ...LEG_IDS.map((id) => ({ id, toughness: 330, overflow: 0 })),
  ]);
  shapes = SHAPES;
  readonly boundingRadius = 108;
  override scrap = 300;
  protected readonly flight = { speed: 62, turnRate: 0.75, thrustResponse: 2.2 };

  /** Mouths near the player that lead to her back right now, newest last. */
  threads: { portal: Portal; at: Vector3; burntOutAt: number }[] = [];
  /** World position of the loom. */
  readonly loom = new Vector3();
  /** Middle of her web. */
  readonly home = new Vector3();
  /** Seconds during which she has lost sight of her prey after a swap. */
  dazed = 0;
  private readonly helpers: Blinker[] = [];
  private brokenLegs = 0;
  private pain = 0;
  private volley = 0;
  private shotClock = 2;

  constructor() {
    super('boss_riftweaver');
  }

  override onDestroyed(world: World): void {
    super.onDestroyed(world);
    world.pickups.drop(world, 'core', 5, this.position, this.velocity);
    world.portals.closeOwned(world, this.id);
    for (const helper of this.helpers) world.destroy(helper);
  }

  override onDamaged(damage: Damage, world: World): void {
    if (damage.part === 'loom') this.suffer(damage.amount, world);
    const lost = this.parts.countBroken(LEG_IDS);
    if (lost === this.brokenLegs) return;
    this.brokenLegs = lost;
    const gone = LEG_IDS.filter((id) => this.parts.stateOf(id) === PartState.Broken);
    this.shapes = withoutParts(SHAPES, new Set(gone));
  }

  protected phaseByDamage(): number {
    const condition = this.parts.conditionOf('loom');
    return condition < 0.36 ? 3 : condition < 0.7 ? 2 : 1;
  }

  protected onPhase(): void {
    // Every phase only adds to what she does; the open threads stay.
  }

  protected move(world: World, dt: number): void {
    const prey = this.findPrey(world);
    this.dazed = Math.max(0, this.dazed - dt);
    course.setAll(0);
    if (prey) {
      prey.position.subtractToRef(this.position, course);
      const distance = Math.max(course.length(), 1);
      if (this.dazed <= 0) this.turnTowards(course.normalize(), dt);
      else course.scaleInPlace(1 / distance);
      // Hangs back, sidling along.
      const pull = clamp((distance - 620) / 260, -1, 1);
      Vector3.CrossToRef(Vector3.UpReadOnly, course, side);
      course.scaleInPlace(pull).addInPlace(side.scaleInPlace(0.5));
      // Her web hangs here: she never strays far from the middle of it.
      this.home.subtractToRef(this.position, scratch);
      course.addInPlace(scratch.scaleInPlace(1 / Math.max(scratch.length(), LEASH)));
      course.scaleInPlace(this.dazed > 0 ? 0 : this.flight.speed);
      this.shootEyes(world, prey, distance, dt);
    }
    const share = dampFactor(this.flight.thrustResponse, dt);
    Vector3.LerpToRef(this.velocity, course, share, this.velocity);
    this.threads = this.threads.filter(({ portal }) => world.portals.active.includes(portal));
    this.placeLoom();
    this.guardLoom(prey);
    for (const { portal, burntOutAt } of this.threads) {
      this.placeBackMouth(portal);
      const [, mouth] = portal.mouths;
      // Once the thread has burnt out the mouth turns after the prey: it is easy to shoot into.
      if (prey && world.time > burntOutAt) {
        aimMouth(mouth, prey.position.subtract(mouth.position));
      }
    }
  }

  protected *attacks(world: World, phase: number): Script {
    yield 2;
    if (phase === 3) this.callHelpers(world);
    for (let round = 0; ; round++) {
      yield* this.spin(world, phase === 3 ? 2 : 1);
      yield 1.5 * world.director.pause;
      yield* this.hurlRocks(world, phase);
      yield 2 * world.director.pause;
      if (phase === 1) continue;
      if (round % 2 === 0) yield* this.swap(world);
      else yield* this.spinNet(world, this.brokenLegs >= 4 ? 2 : phase + 1);
      yield 2 * world.director.pause;
      if (phase === 3 && round % 3 === 2) this.callHelpers(world);
    }
  }

  /** So much and no more at a time: then the threads snap and she has to begin again. */
  private suffer(amount: number, world: World): void {
    this.pain += amount;
    if (this.pain < FLINCH_DAMAGE) return;
    this.pain = 0;
    this.dazed = 0;
    for (const { portal } of this.threads) world.portals.close(world, portal);
    this.threads = [];
    world.telegraphs.cancelOwner(world, this.id);
    const position = this.loom.clone();
    world.events.emit('abilityUsed', { entityId: this.id, ability: 'flinch', position });
  }

  /** A few legs less, and she cannot turn as fast as a ship flies around her. */
  private turnTowards(direction: Vector3, dt: number): void {
    lookRotationToRef(direction, Vector3.UpReadOnly, attitude);
    const angle = 2 * Math.acos(clamp(Math.abs(Quaternion.Dot(this.rotation, attitude)), 0, 1));
    const rate = this.flight.turnRate * (1 - 0.11 * this.brokenLegs);
    const share = Math.min(1, (rate * dt) / Math.max(angle, 1e-4));
    Quaternion.SlerpToRef(this.rotation, attitude, share, this.rotation);
    this.rotation.normalize();
  }

  /** The loom lies bare while a thread leads to it, and to whoever got behind her. */
  private guardLoom(prey: Entity | null): void {
    const isBehind = prey !== null && this.facing(prey.position) < -0.2;
    const isBare = this.threads.length > 0 || this.dazed > 0 || isBehind;
    this.parts.setArmour('loom', isBare ? 0 : COVERED);
  }

  private placeLoom(): void {
    rotateToRef(LOOM, this.rotation, this.loom).addInPlace(this.position);
  }

  private placeBackMouth(portal: Portal): void {
    const [mouth] = portal.mouths;
    forwardToRef(this.rotation, nose);
    mouth.position.copyFrom(this.loom).addInPlace(nose.scaleToRef(-LOOM_GAP, scratch));
    aimMouth(mouth, nose.scale(-1));
  }

  /** Opens the way from the loom to `exit`. */
  private openThread(world: World, exit: MouthPlan, delay: number): Portal {
    this.placeLoom();
    const portal = world.portals.open(world, {
      kind: 'thread',
      radius: PORTAL_RADIUS,
      ownerId: this.id,
      lifetime: delay + OPEN_SECONDS,
      mouths: [{ position: this.loom, forward: Vector3.Backward() }, exit],
    });
    portal.focus = this.loom;
    this.placeBackMouth(portal);
    this.threads.push({
      portal,
      at: portal.mouths[1].position,
      burntOutAt: world.time + delay + 0.5,
    });
    return portal;
  }

  /** Threads that come out of nowhere behind the prey, and stay open to be answered. */
  private *spin(world: World, count: number): Script {
    const warning = 2;
    const delay = world.director.warningTime(warning);
    for (let i = 0; i < count; i++) {
      const prey = this.findPrey(world);
      if (!prey) return;
      forwardToRef(prey.rotation, nose);
      // The second one closes in from the side.
      const from = i === 0 ? nose.scale(-1) : Vector3.Cross(Vector3.UpReadOnly, nose);
      from.y += world.rng.range(-0.35, 0.35);
      const place = predict(prey, 0.8).addInPlace(from.normalize().scaleInPlace(330));
      const towards = predict(prey, delay).subtractInPlace(place);
      const exit = { position: place, forward: towards };
      const portal = this.openThread(world, exit, delay);
      const [back, mouth] = portal.mouths;
      const beam = {
        kind: 'beam' as const,
        origin: this.loom.clone(),
        direction: back.position.subtract(this.loom).normalize(),
        length: LOOM_GAP + 1500,
        radius: 9,
      };
      announceBeam(world, { owner: this, warning, ...THREAD }, beam, {
        lockBefore: 0.6,
        seconds: 0.45,
        track: (shape) => {
          if (!prey.isAlive) return;
          // The mouth turns after the prey; the thread runs through the middle of both.
          const left = Math.max(0, delay - (world.time - portal.opensAt));
          aimMouth(mouth, predict(prey, left * 0.8).subtractInPlace(mouth.position));
          shape.origin.copyFrom(this.loom);
          back.position.subtractToRef(this.loom, shape.direction).normalize();
        },
      });
      yield 1.1;
    }
    // Her answer is due: the thread burns, and the way back lies open.
    yield delay + 4.5;
  }

  /** Rocks that vanish in front of her and arrive from the flank. */
  private *hurlRocks(world: World, phase: number): Script {
    for (let i = 0; i < phase; i++) {
      const prey = this.findPrey(world);
      if (!prey || this.dazed > 0) return;
      const nearSide = i % 2 === 0 ? 1 : -1;
      const speed = 460;
      const warning = world.director.warningTime(1.5);
      forwardToRef(this.rotation, nose);
      const from = this.position.add(nose.scale(80));
      const entry = this.position.add(nose.scale(180));
      const goal = predict(prey, warning + (100 + 420) / speed);
      const away = Vector3.Cross(Vector3.UpReadOnly, forwardToRef(prey.rotation, scratch));
      away.scaleInPlace(nearSide).addInPlaceFromFloats(0, world.rng.range(-0.6, 0.6), 0);
      const exit = goal.add(away.normalize().scaleInPlace(420));
      world.portals.open(world, {
        kind: 'rift',
        radius: PORTAL_RADIUS,
        ownerId: this.id,
        lifetime: warning + 1.6,
        mouths: [
          { position: entry, forward: nose },
          { position: exit, forward: goal.subtract(exit) },
        ],
      });
      throwBoulder(world, {
        from,
        direction: nose.clone(),
        length: 100 + 1100,
        radius: 13,
        speed,
        damage: 52,
        warning,
        ownerId: this.id,
      });
      yield 0.9;
    }
    yield 1.6;
  }

  /**
   * Trades places with her prey if it stays in the red sphere, and leaves a bomb where she was.
   * Whoever gets away from that finds her with the back turned.
   */
  private *swap(world: World): Script {
    const prey = world.player;
    if (!prey?.isAlive) return;
    const shape = { kind: 'sphere' as const, center: predict(prey, 0.9), radius: 90 };
    const outcome = { hasSwapped: false };
    const delay = world.director.warningTime(1.8);
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape,
      delay,
      lockBefore: 0.9,
      onTrack: () => {
        shape.center.copyFrom(predict(prey, 0.9));
      },
      onLand: () => {
        const isInside = Vector3.Distance(prey.position, shape.center) < shape.radius;
        if (!prey.isAlive || prey.isUntouchable || prey.docking || !isInside) return;
        outcome.hasSwapped = true;
        const here = this.position.clone();
        const there = prey.position.clone();
        prey.teleport(here);
        this.teleport(there, this.rotation);
        this.velocity.setAll(0);
        // She arrives facing the way she was looking, away from where the prey is now.
        lookRotationToRef(there.subtract(here).normalize(), Vector3.UpReadOnly, this.rotation);
        this.rememberState();
        this.placeLoom();
        this.dazed = 4.2;
        const turn = Quaternion.Identity();
        const passage = { portalId: 0, turn };
        world.events.emit('portalPassed', { entityId: prey.id, from: there, to: here, ...passage });
        world.events.emit('portalPassed', { entityId: this.id, from: here, to: there, ...passage });
        const attack = { owner: this, damage: 55, kind: 'rift', warning: 1.5 } as const;
        announceBlast(world, attack, here, 130);
      },
    });
    yield delay + 0.1;
    yield outcome.hasSwapped ? 4.5 : 0.8;
  }

  /**
   * A cat's cradle of threads around the prey: every mouth sends the thread on to the next one.
   * Between the threads is room. Whoever shoots back along one hits the loom.
   */
  private *spinNet(world: World, chords: number): Script {
    const prey = this.findPrey(world);
    if (!prey) return;
    const delay = world.director.warningTime(2.3);
    const center = predict(prey, delay * 0.8);
    const reach = 270;
    const exits: MouthPlan[] = [];
    const entries: MouthPlan[] = [];
    for (let i = 0; i < chords; i++) {
      const direction = scatter(world, Vector3.Zero(), 1);
      direction.y *= 0.5;
      if (direction.lengthSquared() < 0.01) direction.set(1, 0, 0);
      direction.normalize();
      // One thread through the prey, the others close by.
      const middle = i === 0 ? center : scatter(world, center, 150);
      const half = direction.scale(reach);
      exits.push({ position: middle.subtract(half), forward: direction });
      entries.push({ position: middle.add(half), forward: direction });
    }
    const [firstExit, ...others] = exits;
    if (!firstExit) return;
    const portal = this.openThread(world, firstExit, delay);
    others.forEach((exit, i) => {
      const entry = entries[i];
      if (!entry) return;
      world.portals.open(world, {
        kind: 'rift',
        radius: PORTAL_RADIUS,
        ownerId: this.id,
        lifetime: delay + OPEN_SECONDS,
        mouths: [entry, exit],
      });
    });
    const [back] = portal.mouths;
    announceBeam(
      world,
      { owner: this, warning: 2.3, ...THREAD },
      {
        kind: 'beam',
        origin: this.loom.clone(),
        direction: back.position.subtract(this.loom).normalize(),
        length: LOOM_GAP + chords * reach * 2 + 500,
        radius: 9,
      },
      { seconds: 0.5 },
    );
    yield delay + 5;
  }

  private callHelpers(world: World): void {
    if (this.helpers.some((helper) => helper.isAlive)) return;
    for (const x of [-1, 1]) {
      const helper = new Blinker();
      rotateToRef(new Vector3(x * 160, 40, 60), this.rotation, helper.position);
      helper.position.addInPlace(this.position);
      helper.rotation.copyFrom(this.rotation);
      this.helpers.push(world.spawn(helper));
    }
  }

  /** Light fire from the eyes, so that flying straight at her is never quite free. */
  private shootEyes(world: World, prey: Entity, distance: number, dt: number): void {
    this.shotClock -= dt;
    if (this.shotClock > 0 || this.dazed > 0) return;
    if (distance > 950 || this.facing(prey.position) < 0.85) {
      this.shotClock = 0.4;
      return;
    }
    if (this.volley === 0) this.volley = 5;
    this.volley--;
    this.shotClock = this.volley === 0 ? 2.6 * world.director.pause : 0.16;
    this.fireAt(world, ALIEN_WEAPONS.riftBolt, this.volley % 2 ? EYE_L : EYE_R, prey, 0.022);
  }
}

const EYE_L = new Vector3(-14, 6, 53);
const EYE_R = new Vector3(14, 6, 53);
const attitude = new Quaternion();
const course = new Vector3();
const side = new Vector3();
const nose = new Vector3();
const scratch = new Vector3();
