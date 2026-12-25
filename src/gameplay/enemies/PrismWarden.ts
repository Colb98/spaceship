import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';

import type { ColliderShape } from '../collision';
import type { Damage, Entity } from '../Entity';
import { clamp, damp, dampFactor, lookRotationToRef, rotateToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import type { PartSpec } from '../PartModel';
import { LightPath, traceLight } from '../reflection';
import type { MirrorBody } from '../reflection';
import type { Script } from '../Script';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { announceBeam, announceBlast, predict } from './attacks';
import { Boss, withoutParts } from './Boss';
import { EnemyShip } from './EnemyShip';
import { announceFoldedBeam, FOLD_LOCK_SECONDS } from './foldedBeam';
import { capsule, sphere } from './shapes';

const PRISMS: readonly { id: string; at: Vector3 }[] = [
  { id: 'prism_1', at: new Vector3(98, 0, 0) },
  { id: 'prism_2', at: new Vector3(0, 0, 98) },
  { id: 'prism_3', at: new Vector3(-98, 0, 0) },
  { id: 'prism_4', at: new Vector3(0, 0, -98) },
];
export const PRISM_IDS = PRISMS.map(({ id }) => id);

/** A heart inside a round shell, a spire above and below it, four prisms around its waist. */
const SHAPES: readonly ColliderShape[] = [
  ...PRISMS.map(({ id, at }) => sphere(id, [at.x, at.y, at.z], 24)),
  sphere('core', [0, 0, 0], 32),
  sphere('door', [0, 0, 0], 58),
  capsule('hull', [0, 60, 0], [0, 122, 0], 17),
  capsule('hull', [0, -60, 0], [0, -122, 0], 17),
];
const OPEN_SHAPES = withoutParts(SHAPES, new Set(['door']));
const RADIUS = 142;

const CORE_TOUGHNESS = 3700;
const SPECS: readonly PartSpec[] = [
  { id: 'core', toughness: CORE_TOUGHNESS, isVital: true, armour: 0.97 },
  { id: 'hull', toughness: 1e6, overflow: 0, armour: 1 },
  { id: 'door', toughness: 1e6, overflow: 0, armour: 1 },
  ...PRISMS.map(({ id }) => ({ id, toughness: 190, overflow: 0 })),
];

/** Radians per second. Its images turn the other way, as things in a mirror do. */
const SPIN = 0.3;
const MIRROR_COUNT = 4;
const MIRROR_ORBIT = 310;
const REGROW_SECONDS = 17;
const BEAM = { length: 2600, bounces: 3, radius: 16 };
/** Its own beam does this to the heart when the mirror it needs breaks in time. */
const BACKLASH_DAMAGE = 170;
const BACKLASH_SECONDS = 6.5;
/** Seconds in which its heart lies open while it grows a new set of mirrors. */
const BLIND_SECONDS = 7.5;
const SPLIT_SECONDS = 14;
const IMAGES = 3;
/** The arena it never leaves. */
const HOME_RADIUS = 700;

/** Mirror plate in orbit around the Warden. It stands still while a beam is on its way. */
export class WardenMirror extends EnemyShip implements MirrorBody {
  readonly parts = new PartModel([{ id: 'hull', toughness: 230, isVital: true }]);
  readonly shapes: readonly ColliderShape[] = [
    { kind: 'box', part: 'hull', center: Vector3.Zero(), half: new Vector3(28, 28, 4) },
  ];
  readonly boundingRadius = 40;
  readonly reflects = 'flat';
  readonly lightRadius = 32;
  readonly face = new Vector3(0, 0, 1);
  override scrap = 4;
  override readonly stunFactor = 0;
  override priority = 450;
  protected readonly flight = { speed: 90, turnRate: 2, thrustResponse: 0.5 };
  /** Seconds left of the beam that bends on it. Glows meanwhile: this is the moment to break it. */
  lit = 0;

  constructor(
    private readonly warden: PrismWarden,
    private angle: number,
    private readonly tilt: number,
  ) {
    super('prism_warden_mirror');
    this.surface = 'crystal';
    this.placeToRef(this.position);
  }

  override onDestroyed(world: World): void {
    super.onDestroyed(world);
    this.warden.loseMirror(world, this);
  }

  /** Turns the plate so that light from `source` leaves towards `goal`. */
  aim(source: Vector3, goal: Vector3): void {
    source.subtractToRef(this.position, toSource).normalize();
    goal.subtractToRef(this.position, toGoal).normalize();
    toSource.addToRef(toGoal, this.face);
    if (this.face.lengthSquared() < 1e-4) this.face.copyFrom(toSource);
    this.face.normalize();
    lookRotationToRef(this.face, Vector3.UpReadOnly, this.rotation);
  }

  protected think(world: World, dt: number): void {
    if (!this.warden.isAlive) {
      world.destroy(this);
      return;
    }
    this.lit = Math.max(0, this.lit - dt);
    this.priority = this.lit > 0 ? 1100 : 450;
    // The light that bends on it strains it: that is the moment to break it.
    this.parts.damageScale = this.lit > 0 ? 2.2 : 1;
    if (this.lit > 0) {
      this.velocity.scaleInPlace(1 - dampFactor(0.15, dt));
      return;
    }
    this.angle += 0.24 * dt;
    // Flies after its place in orbit, so it catches up smoothly after a pause.
    this.placeToRef(place).subtractInPlace(this.position);
    // Swings wide of nobody, but it does not run anybody over either.
    const { player } = world;
    const isClose = player && Vector3.Distance(player.position, this.position) < 170;
    const speed = Math.min(isClose ? 35 : 150, place.length() * 1.4);
    place.normalize().scaleInPlace(speed);
    Vector3.LerpToRef(this.velocity, place, dampFactor(0.3, dt), this.velocity);
    this.warden.position.subtractToRef(this.position, this.face).normalize();
    lookRotationToRef(this.face, Vector3.UpReadOnly, this.rotation);
  }

  private placeToRef(out: Vector3): Vector3 {
    out.set(
      Math.cos(this.angle) * MIRROR_ORBIT,
      Math.sin(this.angle) * this.tilt * MIRROR_ORBIT,
      Math.sin(this.angle) * MIRROR_ORBIT,
    );
    return out.addInPlace(this.warden.position);
  }
}

/**
 * Image of the Warden. It looks the same down to the scars, but casts no shadow, turns the
 * wrong way round and never sends a red line. Shot at, it shatters into everybody nearby.
 */
export class Mirage extends EnemyShip {
  readonly parts = new PartModel(SPECS);
  readonly shapes = OPEN_SHAPES;
  readonly boundingRadius = RADIUS;
  /** For drawing: light passes through it. */
  readonly castsShadow = false;
  readonly bornAt: number;
  override scrap = 0;
  override readonly stunFactor = 0;
  protected readonly flight = { speed: 0, turnRate: 0, thrustResponse: 1 };
  private strain = 0;

  constructor(
    private readonly warden: PrismWarden,
    now: number,
  ) {
    super('boss_prism_warden');
    this.surface = 'crystal';
    this.bornAt = now;
    this.rotation.copyFrom(warden.rotation);
    for (const id of this.parts.ids()) {
      const armour = this.parts.armourOf(id);
      const { toughness = 0 } = SPECS.find((spec) => spec.id === id) ?? {};
      this.parts.setArmour(id, 0);
      this.parts.damage(id, toughness * (1 - warden.parts.conditionOf(id)));
      this.parts.setArmour(id, id === 'core' ? 0 : armour);
    }
  }

  override onDamaged(damage: Damage, world: World): void {
    if (!this.isAlive || world.entity(damage.sourceId)?.faction !== 'player') return;
    this.strain += damage.amount;
    if (this.strain < 48) return;
    const attack = { owner: this.warden, damage: 44, kind: 'kinetic', warning: 1.3 } as const;
    announceBlast(world, attack, this.position, 230);
    world.vanish(this);
  }

  protected think(world: World, dt: number): void {
    if (!this.warden.isAlive) world.vanish(this);
    spin(this.rotation, -SPIN * dt);
  }
}

/**
 * Boss of chapter 5. Phases: it sends beams over the mirrors in its orbit; it splits into
 * images of itself; it closes cages of light around its prey. Its heart opens when it is
 * blind, when it is split, and when a mirror breaks under its own beam.
 */
export class PrismWarden extends Boss {
  readonly phases = 3;
  readonly parts = new PartModel(SPECS);
  shapes = SHAPES;
  readonly boundingRadius = RADIUS;
  override scrap = 200;
  /** For drawing: its images cast none. */
  readonly castsShadow = true;
  /** For drawing: 0 with the shell closed, 1 with the heart in the open. */
  openness = 0;
  /** Its images are out. */
  isSplit = false;
  protected readonly flight = { speed: 24, turnRate: 0, thrustResponse: 3 };

  private mirrors: WardenMirror[] = [];
  private images: Mirage[] = [];
  private openLeft = 0;
  private regrow = 0;
  private isBlind = false;
  private volley = 2;
  /** Backlash on its way from a broken mirror to the heart, for the eye. */
  private returning: { from: Vector3; left: number } | null = null;

  constructor() {
    super('boss_prism_warden');
    this.surface = 'crystal';
  }

  get isOpen(): boolean {
    return this.openLeft > 0;
  }

  override onDestroyed(world: World): void {
    super.onDestroyed(world);
    world.pickups.drop(world, 'core', 3, this.position, this.velocity);
  }

  /** One of its mirrors was shot. Under a beam, the light comes back to where it came from. */
  loseMirror(world: World, mirror: WardenMirror): void {
    this.mirrors = this.mirrors.filter((other) => other !== mirror);
    if (!this.isAlive) return;
    if (mirror.lit > 0) this.backlash(world, mirror);
    if (this.mirrors.length > 0 || this.isSplit) return;
    this.isBlind = true;
    this.regrow = BLIND_SECONDS;
    this.open(world, BLIND_SECONDS);
  }

  protected phaseByDamage(): number {
    const heart = this.parts.conditionOf('core');
    return heart > 0.68 ? 1 : heart > 0.34 ? 2 : 3;
  }

  protected onPhase(world: World, phase: number): void {
    if (phase === 1) this.growMirrors(world, MIRROR_COUNT);
    this.openLeft = Math.min(this.openLeft, 0.5);
  }

  protected move(world: World, dt: number): void {
    spin(this.rotation, SPIN * dt);
    const prey = this.findPrey(world);
    course.setAll(0);
    if (prey && !this.isSplit) {
      prey.position.subtractToRef(this.position, course);
      const pull = clamp((course.length() - 650) / 300, 0, 1) * this.flight.speed;
      course.normalize().scaleInPlace(pull);
      if (this.position.length() > HOME_RADIUS) {
        course.copyFrom(this.position).normalize().scaleInPlace(-this.flight.speed);
      }
    }
    const share = dampFactor(this.flight.thrustResponse, dt);
    Vector3.LerpToRef(this.velocity, course, share, this.velocity);

    this.openness = damp(this.openness, this.isOpen ? 1 : 0, 0.25, dt);
    if (this.openLeft > 0) {
      this.openLeft -= dt;
      if (this.openLeft <= 0) this.close(world);
    }
    // Everyone sees the open heart: that is what to shoot at now.
    this.priority = this.isOpen && !this.isSplit ? 3000 : 0;
    this.stepMirrors(world, dt);
    this.stepBacklash(world, dt);
    if (prey) this.fireShards(world, prey, dt);
  }

  protected *attacks(world: World, phase: number): Script {
    yield 1.4;
    if (phase === 2) yield* this.split(world, SPLIT_SECONDS);
    for (let round = 0; ; round++) {
      yield* this.beamOverMirrors(world, phase === 1 ? 1 : 2);
      yield 1.2 * world.director.pause;
      yield* this.shardRain(world, phase === 1 ? 8 : 11);
      yield 1.2 * world.director.pause;
      if (phase === 3) {
        yield* this.cage(world);
        yield 1.4 * world.director.pause;
      }
      yield* this.beamOverMirrors(world, 2);
      yield 1.2 * world.director.pause;
      if (phase === 2 && round % 2 === 1) yield* this.split(world, SPLIT_SECONDS);
      if (phase === 3 && round % 3 === 2) yield* this.split(world, SPLIT_SECONDS * 0.7);
    }
  }

  private open(world: World, seconds: number): void {
    const wasOpen = this.isOpen;
    this.openLeft = Math.max(this.openLeft, seconds);
    if (wasOpen) return;
    this.shapes = OPEN_SHAPES;
    this.parts.setArmour('core', 0);
    this.tellShell(world, PartState.Broken);
  }

  private close(world: World): void {
    this.openLeft = 0;
    this.shapes = SHAPES;
    this.parts.setArmour('core', 0.97);
    this.tellShell(world, PartState.Intact);
  }

  private tellShell(world: World, state: PartState): void {
    world.events.emit('partChanged', {
      entityId: this.id,
      part: 'door',
      previous: state === PartState.Broken ? PartState.Intact : PartState.Broken,
      state,
      position: this.position.clone(),
    });
  }

  private growMirrors(world: World, count: number): void {
    this.isBlind = false;
    const turn = world.rng.range(0, Math.PI * 2);
    for (let i = 0; i < count; i++) {
      const tilt = i % 2 === 0 ? 0.45 : -0.45;
      const angle = turn + ((i + this.mirrors.length) * Math.PI * 2) / MIRROR_COUNT;
      this.mirrors.push(world.spawn(new WardenMirror(this, angle, tilt)));
    }
  }

  private stepMirrors(world: World, dt: number): void {
    if (this.isSplit || this.mirrors.length >= MIRROR_COUNT) return;
    this.regrow -= dt;
    if (this.regrow > 0) return;
    // Blind it grows the whole set at once, otherwise one after the other.
    this.growMirrors(world, this.isBlind ? MIRROR_COUNT : 1);
    this.regrow = REGROW_SECONDS;
  }

  private backlash(world: World, mirror: WardenMirror): void {
    this.returning = { from: mirror.position.clone(), left: 0.6 };
    this.open(world, BACKLASH_SECONDS);
    const into = this.position.subtract(mirror.position).normalize();
    const at = this.position.subtract(into.scale(32));
    const away = into.scale(-1);
    world.damageEntity(this, 'core', BACKLASH_DAMAGE, 'laser', at, away, into, mirror.id);
  }

  private stepBacklash(world: World, dt: number): void {
    const { returning } = this;
    if (!returning) return;
    const before = Math.floor(returning.left / 0.12);
    returning.left -= dt;
    if (Math.floor(returning.left / 0.12) !== before) {
      world.events.emit('beamFired', {
        ownerId: this.id,
        damage: 'laser',
        origin: returning.from.clone(),
        end: this.position.clone(),
        radius: 6,
        seconds: 0.16,
      });
    }
    if (returning.left <= 0) this.returning = null;
  }

  /** Beams from the heart over one or two mirrors, so that they come from the side. */
  private *beamOverMirrors(world: World, count: number): Script {
    const prey = this.findPrey(world);
    if (!prey) return;
    const free = this.mirrors.filter((mirror) => mirror.lit <= 0);
    for (let i = 0; i < count && free.length > 0; i++) {
      const [mirror] = free.splice(world.rng.int(0, free.length - 1), 1);
      if (!mirror) break;
      this.beamOver(world, mirror, prey, i === 0 ? FOLD_LOCK_SECONDS : 0.2);
      yield 0.55;
    }
    yield world.director.warningTime(2);
  }

  private beamOver(world: World, mirror: WardenMirror, prey: Entity, lead: number): void {
    const attack = { owner: mirror, damage: 52, kind: 'laser', warning: 2.1 } as const;
    mirror.lit = world.director.warningTime(attack.warning) + 0.05;
    const path = new LightPath();
    const follow = (): void => {
      prey.position.addToRef(prey.velocity.scaleToRef(lead, goal), goal);
      mirror.position.subtractToRef(this.position, aim).normalize();
      this.position.addToRef(aim.scaleToRef(66, origin), origin);
      mirror.aim(origin, goal);
      traceLight(world, origin, aim, BEAM, path);
    };
    follow();
    announceFoldedBeam(world, attack, path, { track: follow, seconds: 0.5 });
  }

  /** Splinters of its spires come down like rain: parallel lanes with room between them. */
  private *shardRain(world: World, count: number): Script {
    const prey = this.findPrey(world);
    if (!prey) return;
    const middle = predict(prey, 1.4);
    this.position.addToRef(goal.set(0, 520, 0), origin);
    middle.subtractToRef(origin, aim).normalize();
    lookRotationToRef(aim, Vector3.UpReadOnly, slant);
    const fall = aim.clone();
    const phase = world.rng.range(0, Math.PI * 2);
    for (let i = 0; i < count; i++) {
      // One lane through the middle, the others in a ring around it that is never closed.
      const angle = phase + (i / count) * Math.PI * 1.7;
      const reach = i === 0 ? 0 : 58 + (i % 3) * 34;
      rotateToRef(goal.set(Math.cos(angle) * reach, Math.sin(angle) * reach, -620), slant, goal);
      const from = middle.add(goal);
      const shape = {
        kind: 'corridor',
        origin: from,
        direction: fall.clone(),
        length: 1240,
        radius: 13,
      } as const;
      world.telegraphs.warn(world, {
        ownerId: this.id,
        shape,
        delay: world.director.warningTime(1.5),
        onLand: () => {
          world.strike(shape, 42, 'kinetic', this.faction, this.id);
        },
      });
      yield 0.15;
    }
    yield 1.5;
  }

  /**
   * Bars of light around the way its prey is flying. The outer ring lands first, then a tighter
   * one turned by half a gap, then the middle: out through a gap, after the first flash.
   */
  private *cage(world: World): Script {
    const prey = this.findPrey(world);
    if (!prey) return;
    const middle = predict(prey, 1.5);
    const along = prey.velocity.lengthSquared() > 100 ? prey.velocity.normalizeToNew() : SIDE;
    lookRotationToRef(along, Vector3.UpReadOnly, slant);
    const attitude = slant.clone();
    const attack = { owner: this, damage: 46, kind: 'laser', warning: 1.7 } as const;
    let turn = world.rng.range(0, Math.PI);
    for (const { bars, reach, radius } of CAGE) {
      turn += Math.PI / Math.max(1, bars);
      for (let i = 0; i < bars; i++) {
        const angle = turn + (i / bars) * Math.PI * 2;
        const offset = new Vector3(Math.cos(angle) * reach, Math.sin(angle) * reach, -700);
        announceBeam(world, attack, {
          kind: 'beam',
          origin: rotateToRef(offset, attitude, offset).addInPlace(middle),
          direction: along.clone(),
          length: 1400,
          radius,
        });
      }
      yield 0.8;
    }
    yield 1.7;
  }

  /** Shatters its mirrors into images of itself. All of them show their heart, one has one. */
  private *split(world: World, seconds: number): Script {
    const prey = this.findPrey(world);
    if (!prey) return;
    try {
      this.isSplit = true;
      this.isUntouchable = true;
      for (const mirror of [...this.mirrors]) world.vanish(mirror);
      this.mirrors = [];
      yield 0.7;
      const places = this.splitPlaces(world, prey);
      const real = world.rng.int(0, places.length - 1);
      for (const [index, spot] of places.entries()) {
        if (index === real) {
          this.teleport(spot);
          this.velocity.setAll(0);
          continue;
        }
        const image = new Mirage(this, world.time);
        image.teleport(spot);
        this.images.push(world.spawn(image));
      }
      this.isUntouchable = false;
      this.open(world, seconds);
      for (let left = seconds; left > 0; left -= 3.4) {
        yield 1.9;
        // The one red line of this phase comes from the one that is real.
        this.straightBeam(world);
        yield 1.5;
      }
    } finally {
      this.isSplit = false;
      this.isUntouchable = false;
      for (const image of this.images) world.vanish(image);
      this.images = [];
      this.isBlind = true;
      this.regrow = 1;
    }
  }

  private splitPlaces(world: World, prey: Entity): Vector3[] {
    const middle = prey.position.clone();
    if (middle.length() > HOME_RADIUS) middle.normalize().scaleInPlace(HOME_RADIUS);
    const turn = world.rng.range(0, Math.PI * 2);
    const places: Vector3[] = [];
    for (let i = 0; places.length <= IMAGES && i < 24; i++) {
      const angle = turn + (i * Math.PI * 2) / (IMAGES + 1) + Math.floor(i / 4) * 0.35;
      const height = (i % 2 === 0 ? 1 : -1) * world.rng.range(60, 170);
      const spot = new Vector3(Math.cos(angle) * 640, height, Math.sin(angle) * 640);
      spot.addInPlace(middle);
      const isTaken =
        world.obstacles.near(spot, RADIUS).some(({ position, radius }) => {
          return Vector3.Distance(position, spot) < radius + RADIUS;
        }) || places.some((other) => Vector3.Distance(other, spot) < RADIUS * 3);
      if (!isTaken) places.push(spot);
    }
    return places.length > 0 ? places : [this.position.clone()];
  }

  private straightBeam(world: World): void {
    const prey = this.findPrey(world);
    if (!prey) return;
    const path = new LightPath();
    const follow = (): void => {
      prey.position.addToRef(prey.velocity.scaleToRef(FOLD_LOCK_SECONDS, goal), goal);
      goal.subtractToRef(this.position, aim).normalize();
      this.position.addToRef(aim.scaleToRef(66, origin), origin);
      traceLight(world, origin, aim, BEAM, path);
    };
    follow();
    const attack = { owner: this, damage: 50, kind: 'laser', warning: 1.8 } as const;
    announceFoldedBeam(world, attack, path, { track: follow, seconds: 0.5 });
  }

  private fireShards(world: World, prey: Entity, dt: number): void {
    this.volley -= dt;
    if (this.volley > 0 || this.isSplit || this.isUntouchable) return;
    const distance = Vector3.Distance(prey.position, this.position);
    const working = PRISMS.filter(({ id }) => this.parts.stateOf(id) !== PartState.Broken);
    // Bursts of five from two prisms at a time, then a pause to come closer.
    const beat = Math.floor(world.time * 6) % 13;
    this.volley = beat < 5 ? 0.15 : 0.3;
    if (distance > 1000 || beat >= 5) return;
    const first = Math.floor(world.time / 2.2);
    for (let i = 0; i < Math.min(2, working.length); i++) {
      const prism = working[(first + i) % working.length];
      if (prism) this.fireAt(world, ALIEN_WEAPONS.crystalShard, prism.at, prey, 0.026);
    }
  }
}

function spin(rotation: Quaternion, angle: number): void {
  Quaternion.RotationAxisToRef(Vector3.UpReadOnly, angle, turning);
  turning.multiplyToRef(rotation, rotation);
  rotation.normalize();
}

const CAGE = [
  { bars: 10, reach: 135, radius: 9 },
  { bars: 7, reach: 78, radius: 9 },
  { bars: 1, reach: 0, radius: 32 },
] as const;
const SIDE = new Vector3(1, 0, 0);
const turning = new Quaternion();
const slant = new Quaternion();
const place = new Vector3();
const course = new Vector3();
const goal = new Vector3();
const aim = new Vector3();
const origin = new Vector3();
const toSource = new Vector3();
const toGoal = new Vector3();
