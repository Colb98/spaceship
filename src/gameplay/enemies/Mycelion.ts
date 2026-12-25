import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';
import type { TelegraphShape } from '@/contracts/telegraph';
import { AT_ORIGIN } from '@/world/gen/places/place';
import { BODY_THICKNESS, generateStomach, HEART_ALONG, radiusAt } from '@/world/gen/places/stomach';

import type { ColliderShape } from '../collision';
import type { Damage } from '../Entity';
import { LivingBody } from '../hazards/LivingBody';
import { SporeField } from '../hazards/SporeField';
import type { SporeCloud } from '../hazards/SporeField';
import { PartModel } from '../PartModel';
import type { Script } from '../Script';
import type { WeakSpot } from '../weakSpots';
import type { World } from '../World';
import { announceBeam, announceBlast, predict, scatter } from './attacks';
import { Boss } from './Boss';
import type { Lane } from './Boss';
import { spawnDrones } from './Drone';
import type { Drone } from './Drone';
import { sphere } from './shapes';
import { SporeMine } from './SporeNest';

export const NODES = 6;
/** In the first phase two of the nodes still sleep. */
const AWAKE = [4, 6, 6] as const;
const NODE_IDS = Array.from({ length: NODES }, (_, i) => `node_${String(i + 1)}`);
const NODE_TOUGHNESS = 290;
const NODE_RADIUS = 16;
const HEART_TOUGHNESS = 6000;
const HEART_RADIUS = 24;
/** Shares of the heart at which it spits the ship out and the next phase begins. */
const PHASE_ENDS = [0.67, 0.34] as const;
/** The nodes feed the heart: as long as one lives, it takes only this much less. */
const FED_ARMOUR = 0.45;
/** Seconds a dead node rests, and the seconds it then takes to grow back, by phase. */
const REST_SECONDS = 7;
const REGROW_SECONDS = [38, 46, 42] as const;
const REGROWN_SHARE = 0.7;
/** Damage that throws a sprout back to the start. */
const SPROUT_TOUGHNESS = 150;

const LASH = { damage: 50, warning: 1.35, length: 640, radius: 26 } as const;
/** Seconds an arm lies where it struck before it pulls back. */
export const STRIKE_SECONDS = 1.2;
const INHALE = { length: 880, halfAngle: 0.44, warning: 2.1, seconds: 4.4, pull: 175 } as const;
const BLOOM = { damage: 38, warning: 1.6, radius: 82 } as const;
const ACID = { damage: 30, warning: 1.5, radius: 13 } as const;
/** Seconds it lies open once every node is down, and seconds a ship can stay inside. */
const GAPE_SECONDS = 20;
const DIGEST_SECONDS = 21;
/** Metres in front of the lips at which the way in is marked. */
const APPROACH = 330;
/** Metres behind the lips at which a ship counts as swallowed. */
const SWALLOWED = 96;
const MAX_CLOUDS = 7;
/** It lets ships that leave go: spores and guests only come within this distance. */
const REACH = 1250;
/** Mines wither a little after the cloud they hang in. */
const MINE_LIFE = 21;

export type MycelionMood = 'rooted' | 'inhaling' | 'gaping' | 'digesting' | 'spitting';

/** One arm of the giant. It hangs on a node and goes limp without it. */
export interface Tentacle {
  readonly index: number;
  /** Where it grows out of the skin, and the way outwards, in world space. */
  readonly root: Vector3;
  readonly out: Vector3;
  isLimp: boolean;
  /** Corridor it is about to hit or has just hit. */
  strike: Extract<TelegraphShape, { kind: 'corridor' }> | null;
  /** Simulation time at which the blow lands. */
  landsAt: number;
}

/**
 * Boss of chapter 4: a rooted giant whose body is a hollow stomach. Six nodes on its skin feed
 * the heart and move the tentacles, and they grow back. Once all of them are down together, the
 * maw falls open. It also swallows ships by force, and then the heart is within reach as well,
 * only better fed.
 */
export class Mycelion extends Boss {
  readonly phases = 3;
  readonly parts = new PartModel([
    { id: 'heart', toughness: HEART_TOUGHNESS, isVital: true, armour: FED_ARMOUR },
    ...NODE_IDS.map((id) => ({ id, toughness: NODE_TOUGHNESS, overflow: 0 })),
    { id: 'door', toughness: 1e6, overflow: 0, armour: 1 },
  ]);
  shapes: readonly ColliderShape[];
  readonly boundingRadius = 265;
  override scrap = 220;
  protected readonly flight = { speed: 0, turnRate: 0, thrustResponse: 1 };

  mood: MycelionMood = 'rooted';
  readonly stomach: LivingBody;
  readonly tentacles: readonly Tentacle[];
  /** 0 just died, 1 grown back, for every node. */
  readonly regrowth: number[] = Array.from({ length: NODES }, () => 1);
  /** Times the ship was swallowed against its will. */
  swallowed = 0;
  private readonly rest: number[] = Array.from({ length: NODES }, () => 0);
  private readonly skin: readonly ColliderShape[];
  private readonly veiled: readonly ColliderShape[];
  private guests: Drone[] = [];
  private acid: SporeCloud | null = null;
  private pauseFrom = 0;
  private readonly gullet: Lane;

  constructor(world: World, position: Vector3) {
    super('boss_mycelion');
    this.surface = 'flesh';
    this.position.copyFrom(position);
    this.gullet = {
      from: position.add(new Vector3(0, -30, -HEART_ALONG - APPROACH)),
      to: position.clone(),
    };
    this.stomach = new LivingBody(world, generateStomach('mycelion'), {
      position: position.clone(),
      rotation: AT_ORIGIN.rotation.clone(),
    });
    this.stomach.cramp(0, world.time);
    world.hazards.push(this.stomach);
    const seats: Vector3[] = [];
    this.tentacles = NODE_IDS.map((_, index) => {
      const angle = (index / NODES) * 2 * Math.PI + 0.5;
      const z = index % 2 === 0 ? -62 : 66;
      const out = new Vector3(Math.cos(angle), Math.sin(angle), index % 2 === 0 ? -0.35 : 0.35);
      const reach = radiusAt(z + HEART_ALONG) + BODY_THICKNESS;
      const seat = new Vector3(Math.cos(angle) * reach, Math.sin(angle) * reach, z);
      seats.push(seat);
      return {
        index,
        root: seat.add(position),
        out: out.normalize(),
        isLimp: false,
        strike: null,
        landsAt: 0,
      };
    });
    this.skin = [
      sphere('heart', [0, 0, 0], HEART_RADIUS),
      ...seats.map(({ x, y, z }, i) => sphere(NODE_IDS[i] ?? '', [x, y, z], NODE_RADIUS)),
    ];
    // Shots from outside end in the slime that hangs in the throat.
    this.veiled = [...this.skin, sphere('door', [0, -28, 72 - HEART_ALONG], 40)];
    this.shapes = this.veiled;
  }

  /** The heart lies open to a ship that flies in now. */
  get isGaping(): boolean {
    return this.mood === 'gaping';
  }

  override get wayIn(): Lane | null {
    return this.isGaping && !this.stomach.isPlayerInside ? this.gullet : null;
  }

  /** Middle of the open maw, a little way inside. */
  get throat(): Vector3 {
    return this.stomach.passage.pointToRef(120, new Vector3());
  }

  /** From outside a veil of slime stops every shot: the heart is reached by flying in. */
  override refineSpot(spot: WeakSpot): boolean {
    spot.isVeiled = spot.part === 'heart' && this.shapes === this.veiled;
    return true;
  }

  isAwake(index: number): boolean {
    return index < (AWAKE[Math.max(this.phase, 1) - 1] ?? NODES);
  }

  isNodeAlive(index: number): boolean {
    return this.parts.stateOf(NODE_IDS[index] ?? '') !== PartState.Broken;
  }

  /** Nodes that are awake and alive. */
  get nodesLeft(): number {
    return this.tentacles.filter(({ index }) => this.isAwake(index) && this.isNodeAlive(index))
      .length;
  }

  override step(world: World, dt: number): void {
    // Rooted: nothing moves it, not even the walls of its own stomach.
    this.velocity.setAll(0);
    if (this.stunned > 0) this.stunned -= dt;
    else this.think(world, dt);
  }

  override onDamaged({ part, amount }: Damage): void {
    const index = NODE_IDS.indexOf(part);
    if (index < 0 || this.isNodeAlive(index)) return;
    // A sprout that is hit has to start again.
    this.regrowth[index] = Math.max(0, (this.regrowth[index] ?? 0) - amount / SPROUT_TOUGHNESS);
  }

  override onDestroyed(world: World): void {
    super.onDestroyed(world);
    world.pickups.drop(world, 'core', 4, this.position, this.velocity);
    for (const guest of this.guests) if (guest.isAlive) world.destroy(guest);
    // The dead muscles let go, and the last breath carries the ship out.
    this.stomach.release(0, world.time, OPEN);
    if (this.stomach.isPlayerInside) this.stomach.startCough(4, -190);
    if (this.acid) this.acid.isFading = true;
  }

  protected phaseByDamage(): number {
    const left = this.parts.conditionOf('heart');
    return left > PHASE_ENDS[0] ? 1 : left > PHASE_ENDS[1] ? 2 : 3;
  }

  protected onPhase(_world: World, phase: number): void {
    this.tentacles.forEach((tentacle) => {
      tentacle.strike = null;
      const id = NODE_IDS[tentacle.index] ?? '';
      this.parts.setArmour(id, tentacle.index < (AWAKE[phase - 1] ?? NODES) ? 0 : 1);
    });
    if (phase > 1) this.reviveNodes(1);
  }

  protected move(world: World, dt: number): void {
    const { stomach, mood } = this;
    this.growNodes(world, dt);
    const isInside = stomach.isPlayerInside && stomach.player.along > 40;
    const isNear = Math.abs(stomach.player.along) < 60 && stomach.player.offset < 90;
    this.shapes = isInside || isNear ? this.skin : this.veiled;
    const isFed = this.nodesLeft > 0 && mood !== 'gaping';
    this.parts.setArmour('heart', isFed ? FED_ARMOUR : 0);
    if (mood === 'inhaling') this.inhaleAt(world, dt);
  }

  protected *attacks(world: World, phase: number): Script {
    // A phase begins with the ship inside: the wounded giant throws it up first.
    if (this.stomach.isPlayerInside) yield* this.spit(world);
    this.mood = 'rooted';
    yield 1.6;
    for (let round = 0; ; round++) {
      if (this.nodesLeft === 0) {
        yield* this.gape(world);
        continue;
      }
      if (this.stomach.isPlayerInside && this.stomach.player.along > SWALLOWED) {
        yield* this.digest(world);
        continue;
      }
      yield* this.lash(world, phase, round);
      yield 1 * world.director.pause;
      if (this.nodesLeft === 0) continue;
      if (round % 2 === 0) this.breatheSpores(world, phase);
      else if (this.isInFront(world)) yield* this.inhale(world);
      else if (phase > 1) this.bloom(world);
      if (phase > 1 && round % 4 === 1) this.callGuests(world, 4);
      yield () => this.nodesLeft === 0 || !this.isResting(world, 1.25);
    }
  }

  /** True until that many seconds have passed since the first question. */
  private isResting(world: World, seconds: number): boolean {
    if (this.pauseFrom === 0) this.pauseFrom = world.time;
    if (world.time - this.pauseFrom < seconds * world.director.pause) return true;
    this.pauseFrom = 0;
    return false;
  }

  private growNodes(world: World, dt: number): void {
    const seconds = REGROW_SECONDS[Math.max(this.phase, 1) - 1] ?? 30;
    const isHalted = this.mood === 'gaping' || this.mood === 'digesting' || this.nodesLeft === 0;
    for (const tentacle of this.tentacles) {
      const { index } = tentacle;
      if (world.time > tentacle.landsAt + STRIKE_SECONDS) tentacle.strike = null;
      if (this.isNodeAlive(index)) {
        tentacle.isLimp = !this.isAwake(index);
        this.regrowth[index] = 1;
        this.rest[index] = REST_SECONDS;
        continue;
      }
      if (!tentacle.isLimp) {
        tentacle.isLimp = true;
        this.regrowth[index] = 0;
      }
      if (isHalted) continue;
      const rest = (this.rest[index] ?? 0) - dt;
      this.rest[index] = rest;
      if (rest > 0) continue;
      const grown = Math.min(1, (this.regrowth[index] ?? 0) + dt / seconds);
      this.regrowth[index] = grown;
      if (grown >= 1) this.heal(world, index, REGROWN_SHARE);
    }
  }

  private heal(world: World, index: number, share: number): void {
    const change = this.parts.repair(NODE_IDS[index] ?? '', share);
    if (!change) return;
    const position = this.tentacles[index]?.root.clone() ?? this.position.clone();
    world.events.emit('partChanged', { entityId: this.id, position, ...change });
  }

  /** After a visit of its stomach all nodes come back, a little weaker each time. */
  private reviveNodes(share: number): void {
    for (const { index } of this.tentacles) {
      if (this.isAwake(index)) this.parts.repair(NODE_IDS[index] ?? '', share);
    }
  }

  private isNear({ player }: World): boolean {
    return player !== null && Vector3.Distance(player.position, this.position) < REACH;
  }

  private isInFront(world: World): boolean {
    const { player } = world;
    if (!player?.isAlive) return false;
    maw.copyFrom(this.position).addInPlaceFromFloats(0, -30, -HEART_ALONG);
    player.position.subtractToRef(maw, offset);
    return offset.z < -40 && offset.length() < INHALE.length * 0.95;
  }

  /** Arms that can reach the prey: they do not strike through their own body. */
  private armsFor(target: Vector3): Tentacle[] {
    return this.tentacles
      .filter((tentacle) => {
        if (tentacle.isLimp || tentacle.strike) return false;
        target.subtractToRef(tentacle.root, offset);
        const gap = offset.length();
        return gap < LASH.length + 60 && Vector3.Dot(offset, tentacle.out) > -0.05 * gap;
      })
      .sort(
        (a, b) => Vector3.DistanceSquared(a.root, target) - Vector3.DistanceSquared(b.root, target),
      );
  }

  /** One arm, then two that cross, then a row of blows that follows the ship. */
  private *lash(world: World, phase: number, round: number): Script {
    const prey = this.findPrey(world);
    if (!prey || this.stomach.isPlayerInside) return;
    const arms = this.armsFor(prey.position);
    if (arms.length === 0) {
      // Out of reach: it shells the ship with clouds instead.
      if (round % 2 === 1) this.breatheSpores(world, phase);
      return;
    }
    const blows = phase === 1 ? 1 + (round % 2) : phase === 2 ? 2 : 3;
    for (let i = 0; i < Math.min(blows, arms.length); i++) {
      const arm = arms[i];
      if (arm) this.strikeAt(world, arm, predict(prey, 1.1 + i * 0.5));
      yield phase === 3 ? 0.6 : 0.42;
    }
    yield 1.1;
  }

  private strikeAt(world: World, arm: Tentacle, goal: Vector3): void {
    const direction = goal.subtract(arm.root).normalize();
    const shape = {
      kind: 'corridor',
      origin: arm.root.clone(),
      direction,
      length: LASH.length,
      radius: LASH.radius,
    } as const;
    const delay = world.director.warningTime(LASH.warning);
    arm.strike = shape;
    arm.landsAt = world.time + delay;
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape,
      delay,
      onLand: () => {
        // Its node died in the meantime: the arm falls short.
        if (arm.isLimp) return;
        world.strike(shape, LASH.damage, 'kinetic', this.faction, this.id);
        for (const share of [0.45, 0.72, 1]) {
          const position = shape.origin.add(shape.direction.scale(shape.length * share));
          world.events.emit('blast', { position, radius: 20, damage: 'kinetic' });
        }
      },
    });
  }

  /** Clouds that swell up around the course of the ship, with mines in them later on. */
  private breatheSpores(world: World, phase: number): void {
    const prey = this.findPrey(world);
    if (!prey || !this.isNear(world)) return;
    const field = SporeField.of(world);
    const count = Math.min(phase === 1 ? 2 : 3, MAX_CLOUDS - field.clouds.length);
    for (let i = 0; i < count; i++) {
      const position = scatter(world, predict(prey, 2.6 + i * 0.7), 130);
      field.add({ position, radius: 92, growth: 3, density: 0.95, life: 17 });
      if (phase === 1) continue;
      for (let k = 0; k < 2; k++) {
        world.spawn(new SporeMine(scatter(world, position, 60), MINE_LIFE));
      }
    }
  }

  /** Dead nodes burst open once more. */
  private bloom(world: World): void {
    const prey = this.findPrey(world);
    if (!prey) return;
    const stumps = this.tentacles
      .filter(({ index }) => !this.isNodeAlive(index))
      .sort(
        (a, b) =>
          Vector3.DistanceSquared(a.root, prey.position) -
          Vector3.DistanceSquared(b.root, prey.position),
      );
    const attack = { owner: this, kind: 'corrosive', ...BLOOM } as const;
    for (const { root, out } of stumps.slice(0, 2)) {
      announceBlast(world, attack, root.add(out.scale(30)), BLOOM.radius);
    }
  }

  private callGuests(world: World, count: number): void {
    this.guests = this.guests.filter(({ isAlive }) => isAlive);
    if (this.guests.length > 2 || !this.isNear(world)) return;
    const [arm] = this.tentacles.filter(({ isLimp }) => !isLimp);
    if (arm) this.guests.push(...spawnDrones(world, count, arm.root.add(arm.out.scale(90))));
  }

  /** A deep breath: whatever is in the red cone when it lands is dragged into the maw. */
  private *inhale(world: World): Script {
    const { stomach } = this;
    const origin = stomach.passage.pointToRef(0, new Vector3());
    const delay = world.director.warningTime(INHALE.warning);
    stomach.release(0, world.time, OPEN);
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape: {
        kind: 'cone',
        origin,
        direction: new Vector3(0, 0, -1),
        length: INHALE.length,
        halfAngle: INHALE.halfAngle,
      },
      delay,
      onLand: () => {
        this.mood = 'inhaling';
      },
    });
    yield delay + 0.05;
    let left: number = INHALE.seconds;
    while (left > 0 && !(stomach.isPlayerInside && stomach.player.along > SWALLOWED)) {
      yield 0.1;
      left -= 0.1;
    }
    if (left > 0) {
      this.swallowed++;
      yield* this.digest(world);
      return;
    }
    this.mood = 'rooted';
    stomach.clench(0, world.time);
    yield 1;
  }

  /** The pull of the open maw. Mines and clouds go down as well, and mines do not agree with it. */
  private inhaleAt(world: World, dt: number): void {
    const { passage, player: place } = this.stomach;
    passage.pointToRef(0, maw);
    for (const entity of [...world.entities]) {
      if (!entity.isAlive || entity === this || entity.boundingRadius > 20) continue;
      if (entity === world.player && place.along > 30 && place.offset < 60) {
        // Past the lips there is no way back.
        passage.pointToRef(place.along + 40, offset).subtractInPlace(entity.position);
        entity.position.addInPlace(offset.normalize().scaleInPlace(150 * dt));
        continue;
      }
      entity.position.subtractToRef(maw, offset);
      const gap = offset.length();
      if (gap > INHALE.length || -offset.z < gap * Math.cos(INHALE.halfAngle)) continue;
      const pull = INHALE.pull * (0.55 + 0.45 * (1 - gap / INHALE.length));
      entity.position.addInPlace(offset.scaleInPlace((-pull * dt) / Math.max(gap, 1)));
      if (!(entity instanceof SporeMine)) continue;
      entity.home.copyFrom(entity.position);
      if (gap > 60) continue;
      world.destroy(entity);
      const up = Vector3.Up();
      const at = this.position.clone();
      world.damageEntity(this, 'heart', 40, 'corrosive', at, up, up, 0);
    }
  }

  /** Every node is down: the jaw muscles give way. */
  private *gape(world: World): Script {
    const { stomach } = this;
    this.mood = 'gaping';
    stomach.release(0, world.time, OPEN);
    let left = GAPE_SECONDS;
    // It does not bite whoever is already between its lips.
    while (left > 0 || (stomach.isPlayerInside && left > -6)) {
      yield 0.1;
      left -= 0.1;
      if (!stomach.isPlayerInside || stomach.player.along < SWALLOWED) continue;
      yield* this.digest(world);
      return;
    }
    this.mood = 'rooted';
    stomach.clench(0, world.time);
    this.reviveNodes(REGROWN_SHARE);
    yield 1.2;
  }

  /** The ship is in the stomach: a short fight next to the heart, until it is thrown up again. */
  private *digest(world: World): Script {
    const { stomach } = this;
    const wasGaping = this.mood === 'gaping';
    this.mood = wasGaping ? 'gaping' : 'digesting';
    stomach.clench(0, world.time);
    if (this.phase > 1) {
      this.guests = this.guests.filter(({ isAlive }) => isAlive);
      this.guests.push(...spawnDrones(world, 3, stomach.passage.pointToRef(320, new Vector3())));
    }
    let left: number = DIGEST_SECONDS;
    let acidIn = 2.4;
    while (left > 0 && world.player?.isAlive) {
      yield 0.2;
      left -= 0.2;
      acidIn -= 0.2;
      if (acidIn <= 0) {
        acidIn = (this.phase === 1 ? 3.6 : this.phase === 2 ? 3 : 2.4) * world.director.pause;
        this.squirt(world);
        if (this.phase === 3) {
          yield 0.4;
          this.squirt(world);
        }
      }
      if (left < DIGEST_SECONDS * 0.55 && !this.acid) {
        // Spores fill the stomach: nobody can stay for ever.
        this.acid = SporeField.of(world).add({
          position: this.position,
          radius: 128,
          growth: 7,
          regrowth: 0.2,
          resistance: 6,
        });
      }
    }
    yield* this.spit(world);
    this.reviveNodes(REGROWN_SHARE);
  }

  /** A jet of acid from wall to wall. */
  private squirt(world: World): void {
    const { player } = world;
    if (!player?.isAlive) return;
    const goal = predict(player, 0.7);
    const angle = world.rng.range(0, 2 * Math.PI);
    const lean = world.rng.range(-0.4, 0.4);
    const way = new Vector3(Math.cos(angle), Math.sin(angle), lean).normalize();
    const reach = 125;
    const attack = { owner: this, kind: 'corrosive', ...ACID } as const;
    announceBeam(
      world,
      attack,
      {
        kind: 'beam',
        origin: goal.subtract(way.scale(reach)),
        direction: way,
        length: reach * 2,
        radius: ACID.radius,
      },
      { seconds: 0.45 },
    );
  }

  /** Throws the ship up, back through the maw and far out. */
  private *spit(world: World): Script {
    const { stomach } = this;
    this.mood = 'spitting';
    if (this.acid) this.acid.isFading = true;
    this.acid = null;
    stomach.release(0, world.time, OPEN);
    yield 0.9;
    stomach.startCough(5, -230);
    let left = 5;
    while (stomach.isPlayerInside && left > 0) {
      yield 0.05;
      left -= 0.05;
    }
    const { player } = world;
    if (player?.isAlive && left > 0) player.velocity.addInPlaceFromFloats(0, 30, -330);
    stomach.startCough(0, 0);
    world.events.emit('blast', {
      position: stomach.passage.pointToRef(0, new Vector3()),
      radius: 90,
      damage: 'corrosive',
    });
    stomach.clench(0, world.time);
    this.mood = 'rooted';
    yield 1.4 * world.director.pause;
  }
}

/** A maw that opens now and stays open. */
const OPEN = { period: 1e7, closing: 1.4, shut: 0.2, opening: 1 } as const;
const maw = new Vector3();
const offset = new Vector3();
