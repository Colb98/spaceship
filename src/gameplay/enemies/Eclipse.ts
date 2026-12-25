import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';

import type { ColliderShape } from '../collision';
import type { Damage, Entity } from '../Entity';
import { GravityField } from '../hazards/GravityField';
import type { Well } from '../hazards/GravityField';
import {
  clamp,
  damp,
  dampFactor,
  forwardToRef,
  rotateToRef,
  turnLocal,
  unrotateToRef,
} from '../mathUtils';
import { PartModel } from '../PartModel';
import { aimMouth } from '../PortalSystem';
import type { BeamShape, Portal } from '../PortalSystem';
import type { Script } from '../Script';
import { turnTowards } from '../steering';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { predict } from './attacks';
import { Boss } from './Boss';
import { MEMORIES } from './eclipseMemories';
import { Interceptor } from './Interceptor';
import { box, capsule, sphere } from './shapes';

/** Six segments around her axis, clockwise from above when seen from the front of the player. */
const ANGLES = [30, 90, 150, 210, 270, 330].map((degrees) => (degrees * Math.PI) / 180);
export const GENERATOR_IDS = ANGLES.map((_, i) => `generator_${String(i + 1)}`);
const RIM = 205;
const RIM_Z = 34;
/** Middle of her heart, behind the disc. */
const CORE = new Vector3(0, 0, -58);
const EYE = new Vector3(0, 0, 96);

const around = (angle: number, radius: number, z: number): [number, number, number] => [
  Math.sin(angle) * radius,
  Math.cos(angle) * radius,
  z,
];

/** The black disc in front, the ring with the generators, and the long stern behind. */
const BODY: readonly ColliderShape[] = [
  sphere('core', [CORE.x, CORE.y, CORE.z], 42),
  box('hull', [0, 0, 70], [150, 62, 12]),
  box('hull', [0, 0, 70], [62, 150, 12]),
  box('hull', [0, 0, 70], [112, 112, 12]),
  // The keep behind the heart is round as well, 101 across from its axis.
  box('hull', [0, 0, -196], [97, 42, 34]),
  box('hull', [0, 0, -196], [42, 97, 34]),
  box('hull', [0, 0, -196], [74, 74, 34]),
  capsule('hull', [0, 0, -230], [0, 0, -430], 36),
  capsule('hull', [-74, 0, -420], [-74, 0, -330], 18),
  capsule('hull', [74, 0, -420], [74, 0, -330], 18),
  ...ANGLES.map((angle) =>
    capsule('hull', around(angle, 146, RIM_Z + 20), around(angle, 186, RIM_Z), 8),
  ),
];
/** What each generator keeps up: itself on the rim, and a sixth of the shell over the heart. */
const SEGMENTS: readonly (readonly ColliderShape[])[] = ANGLES.map((angle, i) => [
  sphere(GENERATOR_IDS[i] ?? '', around(angle, RIM, RIM_Z), 19),
  ...[-1, 0, 1].map((side) =>
    capsule(
      'door',
      around(angle + (side * Math.PI) / 9, 120, -150),
      around(angle + (side * Math.PI) / 9, 120, 46),
      25,
    ),
  ),
]);

const GENERATOR_TOUGHNESS = 600;
const CORE_TOUGHNESS = 4200;
/** Armour of a generator while her corona burns, and of the heart while anything feeds it. */
const COVERED = 0.72;
const FED = 0.92;

/** The main gun. It sweeps after the ship and does not care what stands in between. */
const TOTALITY = { damage: 78, radius: 25, length: 3600, load: 2.3, step: 0.44 } as const;
/** Metres per second at the distance of the prey, by phase: faster than an engine, not a sling. */
const SWEEP_SPEED = [310, 345, 380] as const;
/** Seconds after the last beam during which her corona stays dark and the generators bare. */
const DARK_SECONDS = 5.5;

const SEED = {
  core: 30,
  reach: 640,
  strength: 78,
  slowest: 0.3,
  opensIn: 1.8,
  seconds: 15,
} as const;
const SEED_BURST = { damage: 58, warning: 2.3, radius: 235 } as const;

const PULL_SPEED = 92;
const PULL_RANGE = 950;
const THREAD_GAP = 230;
const THREAD_SECONDS = 7;
const MOUTH_RADIUS = 36;

interface Seed {
  well: Well;
  burstsAt: number;
  isBursting: boolean;
}

/**
 * Boss of chapter 10: a dreadnought like an eclipsed sun, a black disc in front of a burning
 * heart. Six generators on her rim hold six segments of a shell. They lie bare only while the
 * main gun drinks all her light, so the most dangerous moment is also the chance. Her own wells
 * lend the speed to stay ahead of the beam. In between she remembers: one attack of each boss
 * of the campaign, three in every phase. With all segments gone the heart lies open.
 */
export class Eclipse extends Boss {
  readonly phases = 3;
  readonly parts = new PartModel([
    { id: 'core', toughness: CORE_TOUGHNESS, isVital: true, armour: FED },
    { id: 'hull', toughness: 1e6, overflow: 0, armour: 1 },
    { id: 'door', toughness: 1e6, overflow: 0, armour: 1 },
    ...GENERATOR_IDS.map((id) => ({
      id,
      toughness: GENERATOR_TOUGHNESS,
      overflow: 0,
      armour: COVERED,
    })),
  ]);
  shapes: readonly ColliderShape[] = [...SEGMENTS.flat(), ...BODY];
  readonly boundingRadius = 470;
  override scrap = 420;
  override readonly stunFactor = 0;
  protected readonly flight = { speed: 26, turnRate: 0.15, thrustResponse: 4 };

  /** Middle of the place she holds. */
  readonly home = new Vector3();
  /** Attitude without the slow roll about her own axis. */
  readonly heading = new Quaternion();
  /** World position of the heart and of the eye that the main gun fires from. */
  readonly core = new Vector3();
  readonly muzzle = new Vector3();
  /** 0 with a burning corona, 1 in total darkness while the main gun drinks. For the view. */
  darkness = 0;
  /** Simulation time up to which the generators lie bare. */
  bareUntil = 0;
  /** Where the remembered hammer pulls to, or null. */
  magnet: Vector3 | null = null;
  /** Kind of the machine she remembered last, for the radio. */
  remembered: string | null = null;
  /** Portals near the player that lead to her heart. */
  thread: { portal: Portal; at: Vector3; way: Vector3; gap: number; burntOutAt: number } | null =
    null;
  /** Times the main gun hit the ship. */
  hits = 0;

  private seeds: Seed[] = [];
  private fighters: Entity[] = [];
  private roll = 0;
  private shotClock = 2;
  private volley = 0;
  private sway = 0;

  constructor() {
    super('boss_eclipse');
  }

  get isBare(): boolean {
    return this.bareUntil > 0;
  }

  get segmentsLeft(): number {
    return GENERATOR_IDS.length - this.parts.countBroken(GENERATOR_IDS);
  }

  /** Fighters of hers that still fly. */
  get escorts(): number {
    return this.fighters.filter((fighter) => fighter.isAlive).length;
  }

  addEscorts(fighters: readonly Entity[]): void {
    this.fighters = [...this.fighters.filter((fighter) => fighter.isAlive), ...fighters];
  }

  toWorld(local: Vector3): Vector3 {
    return rotateToRef(local, this.rotation, new Vector3()).addInPlace(this.position);
  }

  /** Puts her into space, looking at `prey`. */
  settle(at: Vector3, prey: Vector3): this {
    this.home.copyFrom(at);
    turnTowards(this.heading, prey.subtract(at), Infinity, 1);
    this.teleport(at, this.heading);
    this.placePoints();
    return this;
  }

  override onDamaged({ part }: Damage): void {
    if (!GENERATOR_IDS.includes(part) || this.parts.stateOf(part) !== PartState.Broken) return;
    this.shapes = [...SEGMENTS.filter((_, i) => !this.isSegmentGone(i)).flat(), ...BODY];
    if (this.segmentsLeft === 0) this.parts.setArmour('core', 0);
  }

  isSegmentGone(index: number): boolean {
    return this.parts.stateOf(GENERATOR_IDS[index] ?? '') === PartState.Broken;
  }

  override onDestroyed(world: World): void {
    super.onDestroyed(world);
    world.pickups.drop(world, 'core', 8, this.position, this.velocity);
    world.portals.closeOwned(world, this.id);
    for (const { well } of this.seeds) well.close(1.5);
    for (const fighter of this.fighters) world.destroy(fighter);
  }

  protected phaseByDamage(): number {
    const left = this.segmentsLeft;
    return left === 0 ? 3 : left <= 3 ? 2 : 1;
  }

  protected onPhase(world: World, phase: number): void {
    this.bareUntil = 0;
    this.magnet = null;
    this.flight.turnRate = phase === 3 ? 0.1 : 0.15;
    if (phase === 1) return;
    // The breath she needs is a breath for everybody.
    world.projectiles.pool.forEach((shot) => {
      if (shot.isActive && shot.faction === 'alien') shot.isActive = false;
    });
  }

  protected move(world: World, dt: number): void {
    const prey = this.findPrey(world);
    this.sway += dt;
    this.roll += 0.045 * dt;
    if (prey) {
      prey.position.subtractToRef(this.position, course);
      course.y *= 0.6;
      turnTowards(this.heading, course, this.flight.turnRate, dt);
    }
    this.rotation.copyFrom(this.heading);
    turnLocal(this.rotation, 'z', this.roll);
    course.set(Math.sin(this.sway * 0.11) * 160, Math.sin(this.sway * 0.17) * 60, 0);
    course.addInPlace(this.home).subtractInPlace(this.position).scaleInPlace(0.12);
    if (course.length() > this.flight.speed) course.normalize().scaleInPlace(this.flight.speed);
    const share = dampFactor(this.flight.thrustResponse, dt);
    Vector3.LerpToRef(this.velocity, course, share, this.velocity);
    this.placePoints();

    if (this.bareUntil > 0 && world.time > this.bareUntil) this.bareUntil = 0;
    this.darkness = damp(this.darkness, this.isBare ? 1 : 0, this.isBare ? 0.5 : 0.9, dt);
    for (const id of GENERATOR_IDS) this.parts.setArmour(id, this.isBare ? 0 : COVERED);
    this.stepSeeds(world);
    this.stepThread(world, prey);
    if (this.magnet) this.drag(world, this.magnet, dt);
    if (prey) this.shoot(world, prey, dt);
  }

  protected *attacks(world: World, phase: number): Script {
    const { pause } = world.director;
    const first = (phase - 1) * 3;
    const memories = MEMORIES.slice(first, first + 3);
    yield 3;
    for (let round = 0; ; round++) {
      yield* this.recall(world, memories[round % 3]);
      yield 1.4 * pause;
      this.sowWell(world, phase);
      yield 1.6 * pause;
      yield* this.totality(world, 3 + phase);
      yield (DARK_SECONDS - 1.5) * Math.min(1, pause);
      if (phase > 1 && round % 2 === 0) this.launchFighters(world, phase);
      if (round % 2 === 0) continue;
      yield* this.recall(world, memories[(round + 1) % 3]);
      yield 1.4 * pause;
    }
  }

  private *recall(world: World, memory: (typeof MEMORIES)[number] | undefined): Script {
    if (!memory) return;
    this.remembered = memory.of;
    yield* memory.recall(world, this);
  }

  private launchFighters(world: World, phase: number): void {
    if (this.escorts > 1) return;
    const fighters = Array.from({ length: phase - 1 }, (_, i) => {
      const fighter = new Interceptor();
      fighter.position.copyFrom(this.toWorld(new Vector3((i - 1) * 60, -250, -120)));
      fighter.rotation.copyFrom(this.heading);
      return world.spawn(fighter);
    });
    this.addEscorts(fighters);
  }

  private placePoints(): void {
    rotateToRef(CORE, this.rotation, this.core).addInPlace(this.position);
    rotateToRef(EYE, this.rotation, this.muzzle).addInPlace(this.position);
  }

  // --------------------------------------------------------------------- the main gun

  /**
   * Her corona goes dark, and one beam after the other lands behind the ship, each closer than
   * the last. Whoever is faster than the sweep, or leaves its plane, is safe; rocks are not.
   */
  private *totality(world: World, count: number): Script {
    const prey = this.findPrey(world);
    if (!prey) return;
    this.bareUntil = Infinity;
    const start = prey.position.clone();
    const line = start.subtract(this.muzzle);
    const distance = Math.max(line.length(), 1);
    line.scaleInPlace(1 / distance);
    const sense = prey.velocity.subtract(line.scale(Vector3.Dot(prey.velocity, line)));
    const pace = sense.length();
    if (pace < 20) sense.copyFrom(rotateToRef(RIGHT, this.heading, new Vector3()));
    sense.normalize();
    const { load, step, damage, length, radius } = TOTALITY;
    const loading = world.director.warningTime(load);
    const sweep = SWEEP_SPEED[this.phase - 1] ?? SWEEP_SPEED[0];
    for (let i = 0; i < count; i++) {
      // Begins well behind the ship, and gains on it if it only flies on as it did.
      const reach = pace * loading - 190 + (sweep * i * step * distance) / Math.max(distance, 700);
      const goal = start.add(sense.scale(reach));
      const shape = {
        kind: 'beam' as const,
        origin: this.muzzle.clone(),
        direction: goal.subtract(this.muzzle).normalize(),
        length,
        radius,
      };
      this.fireTotality(world, shape, damage, loading);
      yield step;
    }
    yield loading;
    this.bareUntil = world.time + DARK_SECONDS;
    yield 1;
  }

  /** Nothing gives cover from this gun: rocks in its way burst as it fires. */
  private fireTotality(world: World, shape: BeamShape, damage: number, delay: number): void {
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape,
      delay,
      onLand: () => {
        this.burnRocks(world, shape);
        const struck = new Set<Entity>();
        world.strike(shape, damage, 'plasma', this.faction, this.id, struck);
        if (world.player && struck.has(world.player)) this.hits++;
        world.events.emit('beamFired', {
          ownerId: this.id,
          damage: 'plasma',
          origin: shape.origin.clone(),
          end: shape.origin.add(shape.direction.scale(shape.length)),
          radius: shape.radius,
          seconds: 0.55,
        });
      },
    });
  }

  private burnRocks(world: World, { origin, direction, length, radius }: BeamShape): void {
    for (let along = 0; along < length; along += 300) {
      direction.scaleToRef(along, probe).addInPlace(origin);
      for (const rock of [...world.obstacles.near(probe, 200)]) {
        rock.position.subtractToRef(origin, course);
        const ahead = Vector3.Dot(course, direction);
        const aside = Math.sqrt(Math.max(0, course.lengthSquared() - ahead * ahead));
        if (ahead < 0 || ahead > length || aside > rock.radius * 0.8 + radius) continue;
        world.damageObstacle(rock, Infinity);
      }
    }
  }

  // ------------------------------------------------------------------------- her wells

  /** A knot of gravity beside the way of the ship: a trap, and a sling for whoever dares. */
  private sowWell(world: World, phase: number): void {
    const { player } = world;
    if (!player?.isAlive || this.seeds.length >= (phase === 1 ? 1 : 2)) return;
    const ahead = predict(player, 2.4);
    forwardToRef(player.rotation, course);
    Vector3.CrossToRef(Vector3.UpReadOnly, course, probe);
    if (probe.lengthSquared() < 0.01) probe.set(1, 0, 0);
    probe.normalize().scaleInPlace(world.rng.chance(0.5) ? 250 : -250);
    const at = ahead.add(probe);
    at.y += world.rng.range(-90, 90);
    // Never inside herself, and never on top of a station.
    at.subtractToRef(this.position, course);
    if (course.length() < 780) at.copyFrom(this.position).addInPlace(course.normalize().scale(780));
    const isTaken = world.entities.some(
      (entity) =>
        entity.kind.startsWith('station') &&
        Vector3.Distance(entity.position, at) < SEED.reach * 0.75,
    );
    if (isTaken) return;
    const well = GravityField.of(world).open({ position: at, ...SEED });
    this.seeds.push({ well, burstsAt: world.time + SEED.seconds, isBursting: false });
    world.events.emit('abilityUsed', { entityId: this.id, ability: 'well', position: at.clone() });
  }

  private stepSeeds(world: World): void {
    for (const seed of this.seeds) {
      if (world.time < seed.burstsAt) continue;
      if (seed.isBursting) {
        // Called off by a change of phase: it just closes.
        if (world.time > seed.burstsAt + 4) seed.well.close(0.5);
        continue;
      }
      seed.isBursting = true;
      this.burst(world, seed);
    }
    this.seeds = this.seeds.filter(({ well }) => !well.isClosed);
  }

  /** In the end every well falls in on itself. Speed is the way out, and it has plenty. */
  private burst(world: World, { well }: Seed): void {
    const shape = {
      kind: 'sphere' as const,
      center: well.position.clone(),
      radius: SEED_BURST.radius,
    };
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape,
      delay: world.director.warningTime(SEED_BURST.warning),
      onLand: () => {
        world.strike(shape, SEED_BURST.damage, 'rift', this.faction, this.id);
        world.events.emit('blast', {
          position: shape.center.clone(),
          radius: SEED_BURST.radius,
          damage: 'rift',
        });
        well.close(0.3);
      },
    });
  }

  // ------------------------------------------------------------------ what she remembers

  /** The hammer of the Forge Titan, as it was. */
  private drag(world: World, to: Vector3, dt: number): void {
    const { player } = world;
    if (!player?.isAlive || player.docking || player.isUntouchable) return;
    to.subtractToRef(player.position, course);
    const distance = course.length();
    if (distance > PULL_RANGE || distance < 40) return;
    const strength = PULL_SPEED * clamp(1.35 - distance / PULL_RANGE, 0.3, 1);
    player.position.addInPlace(course.scaleInPlace((strength * dt) / distance));
  }

  /** Opens the way from her heart to a place behind the ship. */
  openThread(world: World, exit: Vector3, delay: number): { way: Vector3; gap: number } {
    const way = this.sideTowards(world.player?.position ?? exit);
    const portal = world.portals.open(world, {
      kind: 'thread',
      radius: MOUTH_RADIUS,
      ownerId: this.id,
      lifetime: delay + THREAD_SECONDS,
      mouths: [
        { position: this.core.add(way.scale(THREAD_GAP)), forward: way },
        { position: exit, forward: (world.player?.position ?? this.position).subtract(exit) },
      ],
    });
    portal.focus = this.core;
    this.thread = {
      portal,
      at: portal.mouths[1].position,
      way,
      gap: THREAD_GAP,
      burntOutAt: world.time + delay + 0.5,
    };
    return this.thread;
  }

  aimThread(world: World, prey: Entity): void {
    const { thread } = this;
    if (!thread) return;
    const left = Math.max(0, thread.burntOutAt - 0.5 - world.time);
    const [, mouth] = thread.portal.mouths;
    aimMouth(mouth, predict(prey, left * 0.8).subtractInPlace(mouth.position));
  }

  private stepThread(world: World, prey: Entity | null): void {
    const { thread } = this;
    if (!thread) return;
    if (!world.portals.active.includes(thread.portal)) {
      this.thread = null;
      return;
    }
    const [back, mouth] = thread.portal.mouths;
    thread.way.scaleToRef(THREAD_GAP, back.position).addInPlace(this.core);
    aimMouth(back, thread.way);
    if (prey && world.time > thread.burntOutAt) {
      aimMouth(mouth, prey.position.subtract(mouth.position));
    }
  }

  // --------------------------------------------------------------------------- the rest

  /** Unit vector from her axis towards a place: the side on which nothing hides the heart. */
  private sideTowards(place: Vector3): Vector3 {
    const local = place.subtract(this.position);
    unrotateToRef(local, this.heading, local);
    local.z = 0;
    if (local.lengthSquared() < 1) local.set(1, 0, 0);
    return rotateToRef(local.normalize(), this.heading, local);
  }

  /** Place from which the heart lies open to a ship: beside her, between disc and stern. */
  besideCoreToRef(place: Vector3, out: Vector3): Vector3 {
    return out.copyFrom(this.sideTowards(place)).scaleInPlace(470).addInPlace(this.core);
  }

  /** Light fire from the rim: three guns in turn, never a wall of shots. */
  private shoot(world: World, prey: Entity, dt: number): void {
    this.shotClock -= dt;
    if (this.shotClock > 0) return;
    if (Vector3.Distance(prey.position, this.position) > 1500) {
      this.shotClock = 0.5;
      return;
    }
    if (this.volley === 0) this.volley = 7;
    this.volley--;
    this.shotClock = this.volley === 0 ? 1.5 * world.director.pause : 0.15;
    const angle = ANGLES[Math.floor(world.time / 2.4) % ANGLES.length] ?? 0;
    const muzzle = new Vector3(...around(angle, 140, 88));
    const weapon = this.volley === 5 ? ALIEN_WEAPONS.alienFlak : ALIEN_WEAPONS.riftBolt;
    this.fireAt(world, weapon, muzzle, prey, 0.024);
  }
}

const RIGHT = new Vector3(1, 0, 0);
const course = new Vector3();
const probe = new Vector3();
