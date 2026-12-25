import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';
import type { TelegraphShape } from '@/contracts/telegraph';

import { closestOnSegmentToRef, Contact } from '../collision';
import type { ColliderShape } from '../collision';
import type { Damage, Entity } from '../Entity';
import { ColdBreath, GunFrost } from '../hazards/ColdBreath';
import {
  clamp,
  damp,
  dampFactor,
  forwardToRef,
  lookRotationToRef,
  rightToRef,
  smoothstep,
  unrotateToRef,
  upToRef,
} from '../mathUtils';
import { PartModel } from '../PartModel';
import type { Script } from '../Script';
import { Trail } from '../Trail';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { predict, scatter } from './attacks';
import { Boss } from './Boss';
import { JOINT_TOUGHNESS, LeviathanSegment, LINK_PITCH } from './LeviathanSegment';
import { capsule, sphere } from './shapes';
import { ThrownBlock } from './ThrownBlock';

/** Joints in the order of the body, the first behind the neck. Each holds two links. */
export const JOINTS = ['joint_1', 'joint_2', 'joint_3', 'joint_4', 'joint_5', 'joint_6'] as const;
/** Neck, two links per joint, tail. */
const LINKS = 2 + JOINTS.length * 2;
/** Metres from the origin of the head to the first link. */
const NECK = 28;

const HEAD_SHAPES: readonly ColliderShape[] = [
  // Open to the front, to both sides and from below: the upper jaw only covers the top.
  sphere('core', [0, -3, 25], 13),
  capsule('hull', [0, 0, -24], [0, 2, 0], 16),
  capsule('hull', [-8, 13, 10], [-6, 12, 36], 5),
  capsule('hull', [8, 13, 10], [6, 12, 36], 5),
];
const NO_SHAPES: readonly ColliderShape[] = [];

/** Speed in the water, so to speak, and agility for each phase. */
const SWIM: readonly { speed: number; turnRate: number }[] = [
  { speed: 115, turnRate: 0.75 },
  { speed: 145, turnRate: 0.95 },
  { speed: 185, turnRate: 1.35 },
];

/** A charge ends this far behind its prey, and is never longer than the limit. */
const RAM_OVERSHOOT = 750;
const RAM_LENGTH = 1800;
/** It comes this close before it charges, metres. */
const RAM_REACH = 1050;
const RAM_SPEED = 640;
const RAM_RADIUS = 27;
/** Wider than the gap at which alien ships are pushed out of rocks, or it would slip past. */
const PLOUGH_RADIUS = 30;
/** Ice at least this large stops a charge, metres. */
export const CRASH_RADIUS = 34;
/** Blocks up to this size shatter when the head hits them. */
const SHATTER_RADIUS = 170;
const CRASH_STUN = 4.5;

const COIL_REACH = 640;
const COIL_SPEED = 340;
const COIL_END_RADIUS = 98;
/** Large ice closer than this to the prey leaves no room for the ring. */
const COIL_ROOM = 130;
const COIL_SECONDS = 4;
const CRUSH_RADIUS = 118;

const BREATH_LENGTH = 720;
const BREATH_HALF_ANGLE = 0.3;
const FROST_SECONDS = 3.2;

/** Range of the spines that the joints shed at whoever swims alongside, metres. */
const SPINE_RANGE = 620;

/** Joints hide behind iris plates; they open when the body bends hard, or lies still. */
const JOINT_ARMOUR = 0.5;

type Mode = 'swim' | 'aim' | 'dash' | 'coil' | 'breathe';

/** The ring that closes around the player. Its open sides lie along the axis. */
export interface Coil {
  readonly center: Vector3;
  readonly axis: Vector3;
  radius: number;
}

/**
 * Boss of chapter 2, a machine serpent of 14 links that follow its head along the path it has
 * swum. Every joint that breaks takes two links with it and makes the rest faster. Phases: it
 * rams and hurls ice; from two joints on it also coils and breathes cold; with all six gone it
 * is short, furious, and its core lies open in the maw.
 */
export class Leviathan extends Boss {
  readonly phases = 3;
  readonly parts = new PartModel([
    { id: 'core', toughness: 640, isVital: true, armour: 1 },
    { id: 'hull', toughness: 1e6, overflow: 0, armour: 1 },
    ...JOINTS.map((id) => ({
      id,
      toughness: JOINT_TOUGHNESS,
      overflow: 0,
      armour: JOINT_ARMOUR,
    })),
  ]);
  shapes = HEAD_SHAPES;
  readonly boundingRadius = 46;
  override scrap = 220;
  protected readonly flight = { speed: 115, turnRate: 0.75, thrustResponse: 0.8 };

  readonly links: LeviathanSegment[];
  coil: Coil | null = null;
  mode: Mode = 'swim';
  /** 0 to 1 while the tail strikes, for the view and the shape of the body. */
  whip = 0;
  /** Middle of its hunting ground: it does not follow its prey out of the ice for long. */
  readonly lair = new Vector3();
  /** Crashes into ice so far. */
  crashes = 0;

  private readonly trail = new Trail();
  private isAssembled = false;
  private wave = 0;
  private side = 1;
  private readonly course = new Vector3(0, 0, 1);
  private dashLeft = 0;
  private hasHit = false;
  private coilTime = 0;
  private coilAngle = 0;
  private coilStart = 0;
  private isCoilLocked = false;
  private readonly coilU = new Vector3();
  private readonly coilW = new Vector3();
  /** Seconds until each link sheds its next spine; the head comes last. */
  private readonly spines = Array.from({ length: LINKS + 1 }, (_, i) => 1 + i * 0.31);

  constructor() {
    super('boss_leviathan');
    this.links = Array.from({ length: LINKS }, (_, i) => {
      // Neck 0, links 1 to 12 in pairs with the joint on the second, tail 13.
      const joint = i > 0 && i % 2 === 0 ? (JOINTS[i / 2 - 1] ?? null) : null;
      const link = new LeviathanSegment(i, joint, i === LINKS - 1, (id, damage, world) => {
        this.onJointHit(id, damage, world);
      });
      link.parts.setArmour('joint', JOINT_ARMOUR);
      return link;
    });
  }

  /** The joints lie open: after a crash, while it coils, and while it breathes. */
  get isOpen(): boolean {
    return this.stunned > 0 || this.mode === 'coil' || this.mode === 'breathe';
  }

  override step(world: World, dt: number): void {
    if (!this.isAssembled) this.assemble(world);
    super.step(world, dt);
    this.trail.record(this.position);
    this.whip = Math.max(0, this.whip - dt / 0.9);
    this.placeLinks(dt);
    const armour = this.isOpen ? 0 : JOINT_ARMOUR;
    for (const link of this.links) link.parts.setArmour('joint', armour);
    for (const id of JOINTS) this.parts.setArmour(id, armour);
    this.parts.setArmour('core', this.phase < 3 ? 1 : this.isOpen ? 0 : 0.45);
  }

  override stun(world: World, seconds: number): void {
    super.stun(world, seconds);
    this.relax();
  }

  override onDestroyed(world: World): void {
    super.onDestroyed(world);
    this.coil = null;
    world.pickups.drop(world, 'core', 3, this.position, this.velocity);
    for (const link of this.links) world.destroy(link);
  }

  protected phaseByDamage(): number {
    const lost = this.parts.countBroken(JOINTS);
    return lost >= JOINTS.length ? 3 : lost >= 2 ? 2 : 1;
  }

  protected onPhase(_world: World, phase: number): void {
    Object.assign(this.flight, SWIM[phase - 1]);
    this.relax();
  }

  protected *attacks(world: World, phase: number): Script {
    const { pause } = world.director;
    yield 2.5;
    for (let round = 0; ; round++) {
      if (phase === 1) {
        yield* this.ram(world, 2.6);
        yield 4.5 * pause;
        if (round % 2 === 1) {
          yield* this.hurlIce(world, 4);
          yield 4 * pause;
        }
      } else if (phase === 2) {
        yield* this.ram(world, 2.2);
        yield 2.8 * pause;
        yield* this.embrace(world);
        yield 2.5 * pause;
        yield* this.breathe(world);
        yield 2.8 * pause;
        if (round % 2 === 1) {
          yield* this.hurlIce(world, 5);
          yield 3 * pause;
        }
      } else {
        for (let i = 0; i < 3; i++) {
          yield* this.ram(world, 1.5);
          yield 0.8 * pause;
        }
        yield 2.5 * pause;
        yield* this.breathe(world);
        yield 2.5 * pause;
        yield* this.hurlIce(world, 6);
        yield 2.5 * pause;
      }
    }
  }

  protected move(world: World, dt: number): void {
    const prey = this.findPrey(world);
    this.wave += dt;
    if (prey) this.shedSpines(world, prey, dt);
    if (this.mode === 'dash') this.dash(world, dt);
    else if (this.mode === 'coil') this.tighten(world, prey, dt);
    else if (this.mode === 'swim' || !prey) this.swim(world, prey, dt);
    else {
      // Head up and almost still: the moment before the strike.
      this.flight.turnRate = 2.4;
      if (this.mode === 'breathe') {
        prey.position.subtractToRef(this.position, this.course).normalize();
        this.flight.turnRate = 1.2;
      }
      this.fly(world, this.course, 22, dt);
      this.flight.turnRate = SWIM[this.phase - 1]?.turnRate ?? 1;
    }
  }

  // ---------------------------------------------------------------- swimming

  /** Circles its prey in wide waves, never straight at it. */
  private swim(world: World, prey: Entity | null, dt: number): void {
    if (!prey) {
      this.fly(world, forwardToRef(this.rotation, direction), this.flight.speed, dt);
      return;
    }
    const stray = Vector3.Distance(prey.position, this.lair);
    const homesick = clamp((stray - 800) / 1600, 0, 0.6);
    Vector3.LerpToRef(prey.position, this.lair, homesick, direction);
    direction.subtractInPlace(this.position);
    const distance = Math.max(1, direction.length());
    direction.scaleInPlace(1 / distance);
    Vector3.CrossToRef(Vector3.UpReadOnly, direction, across);
    if (across.lengthSquared() < 0.01) across.set(1, 0, 0);
    across.normalize().scaleInPlace(this.side);
    direction.scaleInPlace(clamp((distance - 380) / 260, -0.8, 1.6));
    direction.addInPlace(across);
    direction.y += Math.sin(this.wave * 0.85) * 0.65;
    direction.addInPlace(across.scaleInPlace(Math.sin(this.wave * 1.5) * 0.5));
    // Far from its prey it hurries.
    const haste = 1 + clamp((distance - 700) / 900, 0, 1);
    this.fly(world, direction, this.flight.speed * haste, dt);
  }

  /** Every joint fires on its own, so a long body is a broadside and a short one has to spit. */
  private shedSpines(world: World, prey: Entity, dt: number): void {
    if (this.mode === 'dash') return;
    const { pause } = world.director;
    this.spines.forEach((left, index) => {
      const link = this.links[index];
      const isHead = index === LINKS;
      if (!isHead && !(link?.isAlive && link.joint)) return;
      this.spines[index] = left - dt;
      if (left > 0) return;
      const from = isHead ? this.position : (link?.position ?? this.position);
      if (Vector3.Distance(from, prey.position) > SPINE_RANGE) {
        this.spines[index] = 0.5;
        return;
      }
      const isBurst = isHead && this.phase === 3 && Math.floor(world.time * 0.8) % 2 === 0;
      this.spines[index] = isBurst ? 0.14 : world.rng.range(1.2, 2.1) * pause;
      from.subtractToRef(this.position, muzzle);
      unrotateToRef(muzzle, this.rotation, muzzle);
      this.fireAt(world, ALIEN_WEAPONS.iceSpine, muzzle, prey, 0.03);
    });
  }

  private relax(): void {
    this.mode = 'swim';
    this.coil = null;
    this.setSolid(true);
  }

  private setSolid(isSolid: boolean): void {
    this.shapes = isSolid ? HEAD_SHAPES : NO_SHAPES;
    for (const link of this.links) link.setSolid(isSolid);
  }

  // --------------------------------------------------------------------- ram

  /** Charges down a marked corridor. Whoever stands in front of a large block can dodge. */
  private *ram(world: World, warning: number): Script {
    const prey = this.findPrey(world);
    if (!prey) return;
    const approachUntil = world.time + 5;
    yield () =>
      Vector3.Distance(prey.position, this.position) < RAM_REACH || world.time > approachUntil;
    if (Vector3.Distance(prey.position, this.position) > RAM_REACH) return;
    this.mode = 'aim';
    const shape: Extract<TelegraphShape, { kind: 'corridor' }> = {
      kind: 'corridor',
      origin: this.position.clone(),
      direction: prey.position.subtract(this.position).normalize(),
      length: RAM_LENGTH,
      radius: RAM_RADIUS,
    };
    this.course.copyFrom(shape.direction);
    const delay = world.director.warningTime(warning);
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape,
      delay,
      lockBefore: 0.55,
      onTrack: () => {
        shape.origin.copyFrom(this.position);
        predict(prey, 0.4).subtractToRef(this.position, shape.direction).normalize();
        this.course.copyFrom(shape.direction);
        const distance = Vector3.Distance(prey.position, this.position);
        shape.length = Math.min(RAM_LENGTH, distance + RAM_OVERSHOOT);
      },
      onLand: () => {
        this.startDash(world, shape);
      },
    });
    // Over when it swims again: after the charge, a crash, or an EMP that called it off.
    const giveUpAt = world.time + delay + 3.5;
    yield () => this.mode === 'swim' || world.time > giveUpAt;
    this.relax();
  }

  private startDash(world: World, shape: Extract<TelegraphShape, { kind: 'corridor' }>): void {
    this.mode = 'dash';
    this.position.copyFrom(shape.origin);
    this.course.copyFrom(shape.direction);
    this.dashLeft = shape.length;
    this.hasHit = false;
    this.setSolid(false);
    // The corridor stays red for as long as the charge lasts.
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape,
      delay: Math.max(1, shape.length / RAM_SPEED),
      onLand: () => undefined,
    });
  }

  private dash(world: World, dt: number): void {
    const stride = Math.min(RAM_SPEED * dt, this.dashLeft);
    this.course.scaleToRef(stride, next).addInPlace(this.position);
    const rock = this.plough(world, this.position, next);
    if (rock) {
      this.crash(world, rock);
      return;
    }
    if (!this.hasHit) {
      const reach = {
        kind: 'corridor',
        origin: this.position,
        direction: this.course,
        length: stride,
        radius: RAM_RADIUS,
      } as const;
      this.hasHit = world.strike(reach, 66, 'kinetic', this.faction, this.id) > 0;
    }
    this.position.copyFrom(next);
    lookRotationToRef(this.course, upToRef(this.rotation, up), this.rotation);
    // The base class adds this on top: enough for the slide at the end, too little to crash.
    this.course.scaleToRef(40, this.velocity);
    this.dashLeft -= stride;
    if (this.dashLeft <= 1) this.relax();
  }

  /** Smashes the small rocks between two places and returns the first that is too large. */
  private plough(world: World, from: Vector3, to: Vector3): { id: number; radius: number } | null {
    for (let i = 0; i < 6; i++) {
      const rock = world.obstacles.sweep(from, to, PLOUGH_RADIUS, contact);
      if (!rock) return null;
      if (rock.radius >= CRASH_RADIUS) return rock;
      world.damageObstacle(rock, Infinity);
    }
    return null;
  }

  private crash(world: World, rock: { id: number; radius: number }): void {
    this.crashes++;
    world.events.emit('collision', {
      entityId: this.id,
      surface: 'ice',
      position: contact.point.clone(),
      normal: contact.normal.clone(),
      impactSpeed: RAM_SPEED,
      isGraze: false,
    });
    contact.normal.scaleToRef(30, this.velocity);
    const block = world.obstacles.all.get(rock.id);
    if (block && block.radius < SHATTER_RADIUS) world.damageObstacle(block, Infinity);
    this.relax();
    this.daze(world, CRASH_STUN);
  }

  /** Lies stunned with open joints. Unlike an EMP this always works in full. */
  private daze(world: World, seconds: number): void {
    world.telegraphs.cancelOwner(world, this.id);
    this.stunned = Math.max(this.stunned, seconds);
  }

  // -------------------------------------------------------------------- coil

  /** Winds itself around the prey and crushes what is still inside when the ring closes. */
  private *embrace(world: World): Script {
    const prey = this.findPrey(world);
    if (!prey) return;
    const approachUntil = world.time + 4;
    yield () =>
      Vector3.Distance(prey.position, this.position) < COIL_REACH || world.time > approachUntil;
    const hasRoom = !world.obstacles
      .near(prey.position, COIL_ROOM)
      .some(
        ({ position, radius }) =>
          radius >= CRASH_RADIUS && Vector3.Distance(position, prey.position) < COIL_ROOM + radius,
      );
    if (!hasRoom || Vector3.Distance(prey.position, this.position) > COIL_REACH) return;
    this.startCoil(prey);
    yield 1.4;
    const { coil } = this;
    if (!coil) return;
    const shape: TelegraphShape = {
      kind: 'sphere',
      center: coil.center.clone(),
      radius: CRUSH_RADIUS,
    };
    let isOver = false;
    const delay = world.director.warningTime(2.6);
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape,
      delay,
      lockBefore: 1.3,
      onTrack: () => {
        shape.center.copyFrom(coil.center);
      },
      onLand: () => {
        isOver = true;
        world.strike(shape, 68, 'kinetic', this.faction, this.id);
        world.events.emit('blast', {
          position: shape.center.clone(),
          radius: CRUSH_RADIUS,
          damage: 'kinetic',
        });
      },
    });
    yield world.director.warningTime(2.6) - 1.3;
    this.isCoilLocked = true;
    const giveUpAt = world.time + delay + 1;
    yield () => isOver || this.coil === null || world.time > giveUpAt;
    this.relax();
  }

  private startCoil(prey: Entity): void {
    this.position.subtractToRef(prey.position, this.coilU);
    this.coilStart = this.coilU.length();
    this.coilU.normalize();
    // The ring lies across the course of the prey, so that flying on is not a way out.
    const axis = new Vector3();
    Vector3.CrossToRef(this.coilU, forwardToRef(prey.rotation, direction), axis);
    if (axis.lengthSquared() < 0.05) Vector3.CrossToRef(this.coilU, Vector3.UpReadOnly, axis);
    if (axis.lengthSquared() < 0.05) axis.set(1, 0, 0);
    axis.normalize();
    Vector3.CrossToRef(axis, this.coilU, this.coilW);
    // Turns the way it is swimming already.
    if (Vector3.Dot(this.coilW, this.velocity) < 0) this.coilW.scaleInPlace(-1);
    this.coil = { center: prey.position.clone(), axis, radius: this.coilStart };
    this.coilTime = 0;
    this.coilAngle = 0;
    this.isCoilLocked = false;
    this.mode = 'coil';
  }

  private tighten(world: World, prey: Entity | null, dt: number): void {
    const { coil } = this;
    if (!coil) {
      this.relax();
      return;
    }
    this.coilTime += dt;
    if (prey && !this.isCoilLocked) {
      Vector3.LerpToRef(coil.center, prey.position, dampFactor(0.3, dt), coil.center);
    }
    const share = smoothstep(0, COIL_SECONDS, this.coilTime);
    coil.radius = this.coilStart + (COIL_END_RADIUS - this.coilStart) * share;
    this.coilAngle += (COIL_SPEED / coil.radius) * dt;
    this.coilU.scaleToRef(Math.cos(this.coilAngle) * coil.radius, next);
    next.addInPlace(this.coilW.scaleToRef(Math.sin(this.coilAngle) * coil.radius, across));
    next.addInPlace(coil.center);
    this.plough(world, this.position, next);
    next.subtractToRef(this.position, direction);
    if (direction.lengthSquared() > 0.01) {
      lookRotationToRef(direction.normalize(), upToRef(this.rotation, up), attitude);
      Quaternion.SlerpToRef(this.rotation, attitude, dampFactor(0.08, dt), this.rotation);
    }
    this.position.copyFrom(next);
    forwardToRef(this.rotation, this.velocity).scaleInPlace(30);
  }

  // ------------------------------------------------------------------ breath

  /** Cold that jams the guns. The maw is open while it draws breath: shoot into it. */
  private *breathe(world: World): Script {
    const prey = this.findPrey(world);
    if (!prey) return;
    const approachUntil = world.time + 5;
    yield () => Vector3.Distance(prey.position, this.position) < 560 || world.time > approachUntil;
    this.mode = 'breathe';
    const shape: Extract<TelegraphShape, { kind: 'cone' }> = {
      kind: 'cone',
      origin: this.position.clone(),
      direction: forwardToRef(this.rotation, new Vector3()),
      length: BREATH_LENGTH,
      halfAngle: BREATH_HALF_ANGLE,
    };
    const aim = (): void => {
      forwardToRef(this.rotation, shape.direction);
      shape.direction.scaleToRef(26, shape.origin).addInPlace(this.position);
    };
    aim();
    const delay = world.director.warningTime(1.9);
    const breath = { hasBlown: false };
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape,
      delay,
      lockBefore: 0.5,
      onTrack: aim,
      onLand: () => {
        breath.hasBlown = true;
        this.freeze(world, shape);
      },
    });
    const giveUpAt = world.time + delay + 0.5;
    yield () => breath.hasBlown || this.mode !== 'breathe' || world.time > giveUpAt;
    if (breath.hasBlown) yield 0.9;
    this.relax();
  }

  private freeze(world: World, shape: Extract<TelegraphShape, { kind: 'cone' }>): void {
    const { origin, direction: way, length, halfAngle } = shape;
    const { player } = world;
    const isCaught = player?.isAlive === true && !player.isUntouchable && isInCone(shape, player);
    world.strike(shape, 16, 'electric', this.faction, this.id);
    world.hazards.push(new ColdBreath(origin.clone(), way.clone(), length, halfAngle, 0.9));
    if (isCaught) world.hazards.push(new GunFrost(FROST_SECONDS));
  }

  // -------------------------------------------------------------------- tail

  /** Slaps a block of ice with its tail and sends the pieces at the prey. */
  private *hurlIce(world: World, count: number): Script {
    const prey = this.findPrey(world);
    const tail = this.links[LINKS - 1];
    if (!prey || !tail?.isAlive) return;
    this.whip = 1;
    yield 0.45;
    const source = tail.position.clone();
    const block = [...world.obstacles.near(source, 420)]
      .filter(({ radius, surface }) => surface === 'ice' && radius > 10 && radius < 34)
      .sort(
        (a, b) =>
          Vector3.DistanceSquared(a.position, source) - Vector3.DistanceSquared(b.position, source),
      )[0];
    if (block) {
      source.copyFrom(block.position);
      world.damageObstacle(block, Infinity);
    }
    for (let i = 0; i < count; i++) {
      const seconds = 2 + i * 0.12;
      const ahead = predict(prey, seconds * 0.8);
      new ThrownBlock('ice_chunk', 'ice', 9, 26).launch(world, {
        from: source,
        // The first goes where the prey is heading, the others close off the sides.
        to: i === 0 ? ahead : scatter(world, ahead, 170),
        seconds,
        damage: 42,
        damageKind: 'kinetic',
        blastRadius: 44,
      });
      yield 0.28;
    }
  }

  // -------------------------------------------------------------------- body

  private assemble(world: World): void {
    this.isAssembled = true;
    forwardToRef(this.rotation, direction);
    this.trail.reset(this.position, direction, NECK + LINKS * LINK_PITCH + 60);
    this.placeLinks(1);
    for (const link of this.links) {
      link.position.copyFrom(link.nextPosition);
      link.rotation.copyFrom(link.nextRotation);
      world.spawn(link);
    }
  }

  private placeLinks(dt: number): void {
    this.trail.rewind(this.position);
    let place = 0;
    for (const link of this.links) {
      if (!link.isAlive) continue;
      // Behind a gap the body closes up instead of jumping.
      link.slot = damp(link.slot, place, 0.7, dt);
      const distance = NECK + link.slot * LINK_PITCH;
      this.trail.readToRef(distance, link.nextPosition);
      this.trail.readToRef(distance + LINK_PITCH - 6, back);
      link.nextPosition.subtractToRef(back, front);
      if (front.lengthSquared() > 0.01) {
        lookRotationToRef(front.normalize(), upToRef(link.rotation, up), link.nextRotation);
      }
      if (this.whip > 0) {
        const reach = clamp((place - this.links.length + 6) / 5, 0, 1);
        rightToRef(link.nextRotation, across).scaleInPlace(
          Math.sin(this.whip * Math.PI) * reach * reach * 60,
        );
        link.nextPosition.addInPlace(across);
      }
      place++;
    }
  }

  /** The joint keeps its own damage; the zones on the boss panel follow it. */
  private onJointHit(joint: string, { amount, position }: Damage, world: World): void {
    const { changes } = this.parts.damage(joint, amount);
    if (!changes.some(({ state }) => state === PartState.Broken)) return;
    const number = Number(joint.slice('joint_'.length));
    for (const index of [number * 2 - 1, number * 2]) {
      const link = this.links[index];
      if (link) world.destroy(link);
    }
    world.pickups.drop(world, 'scrap', 12, position, Vector3.Zero());
    this.side = -this.side;
    // A ring with a gap holds nobody.
    if (this.mode === 'coil') {
      this.relax();
      this.daze(world, 2.5);
    }
  }
}

function isInCone(shape: Extract<TelegraphShape, { kind: 'cone' }>, ship: Entity): boolean {
  shape.direction.scaleToRef(shape.length, back).addInPlace(shape.origin);
  closestOnSegmentToRef(ship.position, shape.origin, back, front);
  const width = Vector3.Distance(shape.origin, front) * Math.tan(shape.halfAngle);
  return Vector3.Distance(front, ship.position) < width + 3;
}

const direction = new Vector3();
const muzzle = new Vector3();
const across = new Vector3();
const next = new Vector3();
const front = new Vector3();
const back = new Vector3();
const up = new Vector3();
const attitude = new Quaternion();
const contact = new Contact();
