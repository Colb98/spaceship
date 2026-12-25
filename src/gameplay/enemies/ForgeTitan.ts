import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';
import type { TelegraphShape } from '@/contracts/telegraph';

import type { ColliderShape } from '../collision';
import { Entity } from '../Entity';
import { MoltenWall } from '../hazards/MoltenWall';
import { SolarStorm } from '../hazards/SolarStorm';
import { clamp, dampFactor, forwardToRef, lookRotationToRef, rotateToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import type { Script } from '../Script';
import { isShaded } from '../shade';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { predict } from './attacks';
import { Boss } from './Boss';
import { box, capsule, sphere } from './shapes';
import { isPassing } from './ThrownBlock';

export const PLATES = ['plate_1', 'plate_2', 'plate_3', 'plate_4'] as const;
export type Plate = (typeof PLATES)[number];

/** Centres of the armour plates: chest left and right, shoulders left and right. */
const PLATE_PLACES: Readonly<Record<Plate, Vector3>> = {
  plate_1: new Vector3(-28, 40, 40),
  plate_2: new Vector3(28, 40, 40),
  plate_3: new Vector3(-76, 78, 4),
  plate_4: new Vector3(76, 78, 4),
};
const HAMMER = new Vector3(112, -18, 74);
const LADLE = new Vector3(-112, -14, 72);
const FURNACE = new Vector3(0, 34, 34);

/** 350 m from the soles to the chimney tops, 270 m across the arms. */
const SHAPES: readonly ColliderShape[] = [
  box('plate_1', [-28, 40, 40], [25, 32, 7]),
  box('plate_2', [28, 40, 40], [25, 32, 7]),
  box('plate_3', [-76, 78, 4], [20, 15, 28]),
  box('plate_4', [76, 78, 4], [20, 15, 28]),
  sphere('furnace', [FURNACE.x, FURNACE.y, FURNACE.z], 20),
  sphere('hammer', [HAMMER.x, HAMMER.y, HAMMER.z], 25),
  sphere('ladle', [LADLE.x, LADLE.y, LADLE.z], 23),
  box('hull', [0, 30, -4], [52, 56, 26]),
  box('hull', [0, -42, 0], [36, 20, 26]),
  box('hull', [0, 104, 8], [20, 18, 20]),
  // Arms with an elbow, legs with a knee: they follow the model `boss_forge_titan`.
  capsule('hull', [72, 57, 4], [101, 20, 22], 13),
  capsule('hull', [101, 20, 22], [109, -3, 50], 13),
  capsule('hull', [-72, 57, 4], [-101, 20, 22], 13),
  capsule('hull', [-101, 20, 22], [-109, 6, 48], 13),
  capsule('hull', [-33, -58, 0], [-45, -104, 9], 15),
  capsule('hull', [-45, -104, 9], [-53, -160, 6], 18),
  capsule('hull', [33, -58, 0], [45, -104, 9], 15),
  capsule('hull', [45, -104, 9], [53, -160, 6], 18),
  capsule('hull', [-28, 84, -24], [-28, 166, -30], 9),
  capsule('hull', [28, 84, -24], [28, 166, -30], 9),
];

const CORE_SHAPES: readonly ColliderShape[] = [sphere('hull', [0, 0, 0], 8.5)];
const NO_SHAPES: readonly ColliderShape[] = [];
const CORE_SPEED = 155;
const CORE_FUSE = 4.4;
/** Seconds before the burst at which a core stops: time to leave the red ball. */
const CORE_STOPS = 0.9;

const PLATE_ARMOUR = 0.7;
/** What the storm leaves of the armour of a titan that stands in the open. */
const STORM_ARMOUR = 0.1;
const HEAT_SECONDS = 6.5;
const HEAT_REPAIR = 0.35;
const SCORCH_SECONDS = 5;
const SCORCH_DAMAGE = 90;
/** A core that bursts this close to the titan melts a plate of its own. */
const SCORCH_RANGE = 340;

const PULL_SPEED = 92;
const PULL_RANGE = 950;
const SLAM_RADIUS = 165;
const WALL_RADIUS = 175;
const WALL_LENGTH = 1350;
const VENT_SECONDS = 5;

const KEEP_DISTANCE = 470;
/** It turns back for its shadow this late before a storm: too late when lured far out. */
const HOMEWARD_SECONDS = 6;
/** It follows its prey, but no further than this from its own shadow. */
const LEASH = 800;

/** Glowing core out of the furnace. It drifts after its prey until the fuse runs out. */
export class ForgeCore extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 42, isVital: true }]);
  shapes: readonly ColliderShape[] = CORE_SHAPES;
  readonly boundingRadius = 9;
  private isStill = false;
  private fuse = Infinity;

  constructor(
    private readonly prey: Entity,
    private readonly onBurst: (world: World, position: Vector3) => void,
  ) {
    super('forge_core', 'alien');
  }

  launch(world: World, from: Vector3): void {
    this.teleport(from);
    this.prey.position.subtractToRef(from, this.velocity).normalize().scaleInPlace(CORE_SPEED);
    world.spawn(this);
    const shape: TelegraphShape = { kind: 'sphere', center: from.clone(), radius: 112 };
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape,
      delay: world.director.warningTime(CORE_FUSE),
      lockBefore: CORE_STOPS,
      onTrack: () => {
        shape.center.copyFrom(this.position);
      },
      onLand: () => {
        world.strike(shape, 58, 'explosive', this.faction, this.id);
        world.events.emit('blast', {
          position: shape.center.clone(),
          radius: shape.radius,
          damage: 'explosive',
        });
        this.isAlive = false;
      },
    });
    this.fuse = world.time + world.director.warningTime(CORE_FUSE) - CORE_STOPS;
  }

  /** Shot early it bursts where it is, and its maker is the one who gets hurt. */
  override onDestroyed(world: World): void {
    this.onBurst(world, this.position);
  }

  step(world: World, dt: number): void {
    this.shapes = isPassing(world, this) ? NO_SHAPES : CORE_SHAPES;
    this.isStill ||= world.time >= this.fuse;
    if (this.isStill) {
      this.velocity.setAll(0);
      return;
    }
    this.prey.position.subtractToRef(this.position, way).normalize().scaleInPlace(CORE_SPEED);
    Vector3.LerpToRef(this.velocity, way, dampFactor(0.9, dt), this.velocity);
    this.position.addInPlace(this.velocity.scaleToRef(dt, way));
  }
}

/**
 * Boss of chapter 3, a walking war factory. Four plates cover its furnace; a plate is soft
 * while the titan heats it to mend itself, all of them are when a storm catches it outside a
 * shadow, and a core that bursts next to it melts one. Phases: hammer and cores; from two
 * plates on it also pours walls of metal; without plates the furnace lies open while it vents.
 */
export class ForgeTitan extends Boss {
  readonly phases = 3;
  readonly parts = new PartModel([
    { id: 'furnace', toughness: 860, isVital: true, armour: 1 },
    { id: 'hull', toughness: 1e6, overflow: 0, armour: 1 },
    ...PLATES.map((id) => ({ id, toughness: 330, overflow: 0, armour: PLATE_ARMOUR })),
    { id: 'hammer', toughness: 460, overflow: 0, armour: 0.74 },
    { id: 'ladle', toughness: 460, overflow: 0, armour: 0.74 },
  ]);
  readonly shapes = SHAPES;
  readonly boundingRadius = 195;
  override scrap = 280;
  protected readonly flight = { speed: 36, turnRate: 0.32, thrustResponse: 2.2 };

  /** Middle of its ground, in the shadow of the anvil rock. */
  readonly home = new Vector3();
  /** Plate that glows because the titan is mending it. */
  heated: Plate | null = null;
  /** Where the magnet pulls to while the hammer charges, or null. */
  magnet: Vector3 | null = null;
  /** The storm has softened the whole armour. */
  isSoft = false;
  /** Seconds during which the furnace lies open. */
  venting = 0;
  /** Grows while it walks, one step per unit: drives the legs of the model. */
  stride = 0;

  private heatLeft = 0;
  private readonly scorched = new Map<Plate, number>();
  private flak = 3;

  constructor() {
    super('boss_forge_titan');
  }

  /** The plate is soft because it glows: it is being mended, or a core burst next to it. */
  isGlowing(plate: Plate): boolean {
    return plate === this.heated || (this.scorched.get(plate) ?? 0) > 0;
  }

  override step(world: World, dt: number): void {
    super.step(world, dt);
    this.updateArmour(world, dt);
  }

  override stun(world: World, seconds: number): void {
    super.stun(world, seconds);
    this.magnet = null;
  }

  override onDestroyed(world: World): void {
    super.onDestroyed(world);
    this.magnet = null;
    world.pickups.drop(world, 'core', 4, this.position, this.velocity);
  }

  protected phaseByDamage(): number {
    const lost = this.parts.countBroken(PLATES);
    return lost >= PLATES.length ? 3 : lost >= 2 ? 2 : 1;
  }

  protected onPhase(_world: World, phase: number): void {
    this.magnet = null;
    this.heated = null;
    this.flight.speed = phase === 3 ? 52 : 36;
  }

  protected *attacks(world: World, phase: number): Script {
    const { pause } = world.director;
    yield 2.5;
    for (let round = 0; ; round++) {
      if (phase === 1) {
        yield* this.hammerDown(world);
        yield 3 * pause;
        yield* this.throwCores(world, 2);
        yield 3 * pause;
        yield* this.mend();
        yield 3 * pause;
      } else if (phase === 2) {
        yield* this.pourWall(world, 1);
        yield 3 * pause;
        yield* this.mend();
        yield 2 * pause;
        yield* this.hammerDown(world);
        yield 2.5 * pause;
        yield* this.throwCores(world, 3);
        yield 3 * pause;
      } else {
        yield* this.hammerDown(world);
        yield* this.vent(world);
        yield 2 * pause;
        yield* this.pourWall(world, 2);
        yield* this.vent(world);
        yield 2 * pause;
        yield* this.throwCores(world, 3);
        yield 2.5 * pause;
      }
    }
  }

  /** Walks upright after its prey; before a storm it makes for its own shadow. */
  protected move(world: World, dt: number): void {
    const prey = this.findPrey(world);
    const storm = world.hazards.find((hazard) => hazard instanceof SolarStorm);
    goal.copyFrom(this.position);
    const isLate =
      storm?.phase === 'burning' ||
      (storm?.phase === 'warning' && storm.phaseEndsAt - world.time < HOMEWARD_SECONDS);
    if (isLate) goal.copyFrom(this.home);
    else if (prey) {
      prey.position.subtractToRef(this.position, way);
      const distance = Math.max(1, way.length());
      goal.addInPlace(way.scaleInPlace((distance - KEEP_DISTANCE) / distance));
      goal.subtractToRef(this.home, way);
      const stray = way.length();
      if (stray > LEASH) goal.copyFrom(this.home).addInPlace(way.scaleInPlace(LEASH / stray));
    }
    goal.subtractInPlace(this.position);
    const left = goal.length();
    const speed = this.flight.speed * clamp(left / 120, 0, 1);
    if (left > 1) goal.scaleInPlace(speed / left);
    const share = dampFactor(this.flight.thrustResponse, dt);
    Vector3.LerpToRef(this.velocity, goal, share, this.velocity);
    this.stride += (this.velocity.length() / 60) * dt;

    if (prey) {
      prey.position.subtractToRef(this.position, way);
      way.y = 0;
      if (way.lengthSquared() > 1) {
        lookRotationToRef(way.normalize(), Vector3.UpReadOnly, attitude);
        const angle = 2 * Math.acos(clamp(Math.abs(Quaternion.Dot(this.rotation, attitude)), 0, 1));
        const turn = Math.min(1, (this.flight.turnRate * dt) / Math.max(angle, 1e-4));
        Quaternion.SlerpToRef(this.rotation, attitude, turn, this.rotation);
      }
      this.shootFlak(world, prey, dt);
    }
    if (this.magnet) this.pull(world, this.magnet, dt);
  }

  private works(part: string): boolean {
    return this.parts.stateOf(part) !== PartState.Broken;
  }

  private toWorld(local: Vector3): Vector3 {
    return rotateToRef(local, this.rotation, new Vector3()).addInPlace(this.position);
  }

  private shootFlak(world: World, prey: Entity, dt: number): void {
    this.flak -= dt;
    if (this.flak > 0 || Vector3.Distance(prey.position, this.position) > 950) return;
    this.flak = (this.phase === 3 ? 0.9 : 1.4) * world.director.pause;
    this.fireAt(world, ALIEN_WEAPONS.alienFlak, HEAD, prey, 0.03);
  }

  // ----------------------------------------------------------------- armour

  private updateArmour(world: World, dt: number): void {
    const storm = world.hazards.find((hazard) => hazard instanceof SolarStorm);
    this.isSoft = storm?.phase === 'burning' && !isShaded(world, this.position, storm.sun, this);
    this.venting = Math.max(0, this.venting - dt);
    for (const plate of PLATES) {
      const scorch = (this.scorched.get(plate) ?? 0) - dt;
      this.scorched.set(plate, scorch);
      const isGlowing = plate === this.heated || scorch > 0;
      this.parts.setArmour(plate, isGlowing ? 0 : this.isSoft ? STORM_ARMOUR : PLATE_ARMOUR);
    }
    const isOpen = this.venting > 0 || this.isSoft;
    this.parts.setArmour('furnace', this.phase < 3 ? 1 : isOpen ? 0 : 0.6);
    if (!this.heated) return;
    if (!this.works(this.heated)) {
      // Struck while the iron was hot: the shock runs through the whole machine.
      this.heated = null;
      this.stunned = Math.max(this.stunned, 2.5);
      this.magnet = null;
      world.telegraphs.cancelOwner(world, this.id);
      return;
    }
    this.heatLeft -= dt;
    if (this.heatLeft > 0) return;
    const change = this.parts.repair(this.heated, HEAT_REPAIR);
    if (change) {
      world.events.emit('partChanged', {
        entityId: this.id,
        position: this.toWorld(PLATE_PLACES[this.heated]),
        ...change,
      });
    }
    this.heated = null;
  }

  /** Heats the plate that has suffered most. It mends unless somebody uses the moment. */
  private *mend(): Script {
    const damaged = PLATES.filter((id) => this.works(id) && this.parts.conditionOf(id) < 0.97);
    damaged.sort((a, b) => this.parts.conditionOf(a) - this.parts.conditionOf(b));
    const [worst] = damaged;
    if (!worst) return;
    this.heated = worst;
    this.heatLeft = HEAT_SECONDS;
    yield () => this.heated === null;
  }

  /** The furnace needs air after every great effort. */
  private *vent(world: World): Script {
    this.venting = VENT_SECONDS;
    yield VENT_SECONDS * Math.min(1, world.director.pause);
  }

  // ------------------------------------------------------------------ hammer

  /** The magnet drags the ship in while the hammer rises; then it comes down. */
  private *hammerDown(world: World): Script {
    if (!this.works('hammer')) return;
    const shape: TelegraphShape = {
      kind: 'sphere',
      center: this.toWorld(HAMMER),
      radius: SLAM_RADIUS,
    };
    this.magnet = shape.center;
    let isOver = false;
    const delay = world.director.warningTime(2.8);
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape,
      delay,
      lockBefore: 0.4,
      onTrack: () => {
        rotateToRef(HAMMER, this.rotation, shape.center).addInPlace(this.position);
        // A broken hammer neither pulls nor strikes.
        if (!this.works('hammer')) this.magnet = null;
      },
      onLand: () => {
        isOver = true;
        this.magnet = null;
        if (!this.works('hammer')) return;
        world.strike(shape, 74, 'kinetic', this.faction, this.id);
        world.events.emit('blast', {
          position: shape.center.clone(),
          radius: SLAM_RADIUS,
          damage: 'kinetic',
        });
      },
    });
    const giveUpAt = world.time + delay + 0.5;
    yield () => isOver || world.time > giveUpAt;
    this.magnet = null;
  }

  private pull(world: World, to: Vector3, dt: number): void {
    const { player } = world;
    if (!player?.isAlive || player.docking || player.isUntouchable) return;
    to.subtractToRef(player.position, way);
    const distance = way.length();
    if (distance > PULL_RANGE || distance < 40) return;
    // Weaker far away, never stronger than an engine on full thrust.
    const strength = PULL_SPEED * clamp(1.35 - distance / PULL_RANGE, 0.3, 1);
    player.position.addInPlace(way.scaleInPlace((strength * dt) / distance));
  }

  // ---------------------------------------------------------- metal and cores

  /** Ladles a wall of molten metal at the prey: round, wide, and not fast. */
  private *pourWall(world: World, count: number): Script {
    for (let i = 0; i < count; i++) {
      const prey = this.findPrey(world);
      if (!prey || !this.works('ladle')) return;
      const origin = this.toWorld(LADLE);
      const shape: Extract<TelegraphShape, { kind: 'corridor' }> = {
        kind: 'corridor',
        origin,
        direction: predict(prey, 1).subtractInPlace(origin).normalize(),
        length: WALL_LENGTH,
        radius: WALL_RADIUS,
      };
      world.telegraphs.warn(world, {
        ownerId: this.id,
        shape,
        delay: world.director.warningTime(1.8),
        onLand: () => {
          world.hazards.push(new MoltenWall(world, this, shape, 60));
        },
      });
      yield 2.6;
    }
  }

  private *throwCores(world: World, count: number): Script {
    for (let i = 0; i < count; i++) {
      const prey = this.findPrey(world);
      if (!prey) return;
      const core = new ForgeCore(prey, (_world, position) => {
        this.scorch(world, position);
      });
      core.launch(world, this.toWorld(i % 2 === 0 ? MOUTH_L : MOUTH_R));
      yield 1.1;
    }
  }

  /** A core went off nearby: the closest plate takes the heat. */
  private scorch(world: World, at: Vector3): void {
    if (!this.isAlive || Vector3.Distance(at, this.position) > SCORCH_RANGE) return;
    let nearest: Plate | null = null;
    let best = Infinity;
    for (const id of PLATES) {
      if (!this.works(id)) continue;
      const distance = Vector3.Distance(this.toWorld(PLATE_PLACES[id]), at);
      if (distance >= best) continue;
      best = distance;
      nearest = id;
    }
    const part = nearest ?? 'furnace';
    if (nearest) {
      this.scorched.set(nearest, SCORCH_SECONDS);
      this.parts.setArmour(nearest, 0);
    }
    const place = this.toWorld(nearest ? PLATE_PLACES[nearest] : FURNACE);
    const inwards = this.position.subtract(at).normalize();
    world.damageEntity(
      this,
      part,
      SCORCH_DAMAGE,
      'explosive',
      place,
      inwards.scale(-1),
      forwardToRef(this.rotation, inwards),
      world.player?.id ?? 0,
    );
  }
}

const HEAD = new Vector3(0, 108, 32);
const MOUTH_L = new Vector3(-20, 8, 62);
const MOUTH_R = new Vector3(20, 8, 62);
const goal = new Vector3();
const way = new Vector3();
const attitude = new Quaternion();
