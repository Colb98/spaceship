import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { HudMarker } from '@/contracts/hud';
import type { SurfaceKind } from '@/contracts/surfaces';
import type { Text } from '@/contracts/text';

import type { Difficulty } from './CombatDirector';
import { spawnDrones } from './enemies/Drone';
import type { Drone } from './enemies/Drone';
import type { EnemyShip } from './enemies/EnemyShip';
import { Frigate } from './enemies/Frigate';
import { Interceptor } from './enemies/Interceptor';
import type { Entity } from './Entity';
import { forwardToRef, lookRotationToRef, rotateToRef } from './mathUtils';
import type { PlayerShip } from './PlayerShip';
import { Prop } from './Prop';
import { ScriptRunner } from './Script';
import type { Script } from './Script';
import { Station } from './Station';
import type { StationService } from './Station';
import type { World } from './World';

export type Speaker = 'commander' | 'engineer' | 'scout' | 'scientist' | 'trader' | 'alien';

export type MissionKind =
  'patrol' | 'race' | 'defend' | 'escort' | 'assault' | 'recon' | 'rescue' | 'sabotage' | 'boss';

export interface StationPlan {
  id: string;
  service: StationService;
  position: Vector3;
  /** Direction the docking bay opens to, radians around the vertical, 0 = towards +Z. */
  yaw: number;
}

/** A large rock or ice block that a mission needs at a fixed place: cover, or a wall to hit. */
export interface Landmark {
  position: Vector3;
  radius: number;
  /** Rock by default. */
  surface?: SurfaceKind;
  /** Damage it takes before it breaks. Unbreakable by default. */
  toughness?: number;
}

/** Everything about one mission. The script tells the story, the rest is known beforehand. */
export interface MissionDef {
  /** Chapter and number, for example `1-3`. The boss is number 5. */
  id: string;
  chapter: number;
  kind: MissionKind;
  title: Text;
  briefing: Text;
  /** The task in one line. */
  goal: Text;
  /** Kinds of enemies to expect, for the briefing. */
  threats: readonly string[];
  /** Kinds of everything else that appears and needs a model: allies, props, thrown things. */
  extras?: readonly string[];
  /** Extra goal for the third star. The second star is finishing without a broken part. */
  bonus: Text;
  /** Scrap paid on success, on top of what was collected. */
  reward: number;
  stations: readonly StationPlan[];
  start: { position: Vector3; yaw: number };
  /** Places that generation keeps free of obstacles. */
  clearings: readonly { position: Vector3; radius: number }[];
  /** Added to what generation places. Keep a clearing around them. */
  landmarks?: readonly Landmark[];
  /** Adds what the place needs beyond generation. Runs before anything is drawn. */
  terrain?: (world: World) => void;
  script: (mission: Mission) => Script;
}

export interface MissionMarker {
  kind: HudMarker['kind'];
  /** An entity to follow, or a fixed place. */
  target: Entity | Vector3;
  label: Text | null;
  /** The pilot is meant to shoot at it, although it is no enemy. */
  isTarget?: boolean;
  /**
   * What the label asks for right now, ahead of any fight: fly there (through it, when it is
   * a portal) or shoot at it. Guides the bot, which cannot read.
   */
  order?: 'fly' | 'shoot';
  /**
   * What the marks in space say, beyond what `kind` does. The bot takes no notice of it.
   * `shoot`: gold brackets, as on the parts of a boss. `through`: a ring to fly through.
   * `light`: neither of both, the light of a lamp has to get there.
   */
  cue?: 'shoot' | 'through' | 'light';
  /** The part of the target that is meant, when that is not its middle. */
  spot?: { position: Vector3; radius: number };
  /** For `cover`: the shadow there. It runs along `axis`, away from what it protects from. */
  shadow?: { radius: number; axis: Vector3 };
}

/** One of several jobs that the pilot may do in any order. */
export interface MissionJob {
  cue: 'fly' | 'shoot' | 'wait';
  text: Text;
  count: string;
  isDone: boolean;
}

/** Whether a marker asks for shots, and not for a visit. */
export function asksForShots({ kind, cue, order, isTarget }: MissionMarker): boolean {
  const isPeaceful = kind === 'objective' || kind === 'target';
  return cue === 'shoot' || isTarget === true || (order === 'shoot' && isPeaceful);
}

export type MissionStatus = 'running' | 'won' | 'lost';

/** One of the things a pilot may take, but only one. */
export interface MissionOption {
  id: string;
  name: Text;
  effect: Text;
  /** Icon of the interface. */
  glyph: string;
  /** Times it was taken already, and how often it can be taken at all. */
  taken: number;
  most: number;
}

/** A question to the pilot. The game stops until it is answered. */
export interface MissionChoice {
  title: Text;
  options: readonly MissionOption[];
}

/** One attempt at a mission: runs its script and keeps track of goals and messages. */
export class Mission {
  status: MissionStatus = 'running';
  lossReason: Text | null = null;
  objective: {
    title: Text;
    detail: Text;
    progress: (() => number) | null;
    jobs: readonly MissionJob[];
  } | null = null;
  message: { speaker: Speaker; text: Text; until: number } | null = null;
  readonly markers: MissionMarker[] = [];
  readonly stations = new Map<string, Station>();
  /** Simulation time at which the clock runs out, or null. */
  deadline: number | null = null;
  bonusFailed = false;
  bonusDone = false;
  /** A part of the ship broke at some point. */
  wasPartBroken = false;
  kills = 0;
  /** The radio asked not to shoot yet: an ambush. Only a request, the guns still work. */
  holdsFire = false;
  /** A break between two fights: time to dock, for nothing is coming. */
  isResting = false;
  /** Waits for an answer of the pilot. */
  choice: MissionChoice | null = null;
  private onChosen: ((id: string) => void) | null = null;

  private readonly runner = new ScriptRunner();
  private readonly guards: { isLost: () => boolean; reason: Text }[] = [];
  private readonly watchers: (() => void)[] = [];

  constructor(
    readonly def: MissionDef,
    readonly world: World,
    readonly player: PlayerShip,
  ) {
    def.landmarks?.forEach((landmark, index) => {
      placeLandmark(world, landmark, index);
    });
    for (const plan of def.stations) {
      const rotation = Quaternion.RotationAxis(Vector3.UpReadOnly, plan.yaw);
      const station = world.spawn(new Station(plan.service, plan.position, rotation));
      this.stations.set(plan.id, station);
    }
    def.terrain?.(world);
    player.place(def.start.position, Quaternion.RotationAxis(Vector3.UpReadOnly, def.start.yaw));
    world.events.on('explosion', ({ entityId }) => {
      if (world.entity(entityId)?.faction === 'alien') this.kills++;
    });
    world.events.on('partChanged', ({ entityId, state }) => {
      if (entityId === player.id && state === 3) this.wasPartBroken = true;
    });
    this.runner.start(def.script(this));
  }

  get difficulty(): Difficulty {
    return this.world.director.difficulty;
  }

  /** 1 for winning, 2 without a broken part, 3 with the bonus goal as well. */
  get stars(): number {
    if (this.status !== 'won') return 0;
    return 1 + (this.wasPartBroken ? 0 : 1) + (this.bonusDone && !this.bonusFailed ? 1 : 0);
  }

  step(dt: number): void {
    if (this.status !== 'running') return;
    if (!this.player.isAlive) {
      this.lose(DESTROYED);
      return;
    }
    for (const { isLost, reason } of this.guards) {
      if (!isLost()) continue;
      this.lose(reason);
      return;
    }
    for (const look of this.watchers) look();
    if (this.message && this.world.time > this.message.until) this.message = null;
    this.runner.step(dt);
    if (!this.runner.isRunning) {
      this.status = 'won';
      this.objective = null;
      this.markers.length = 0;
    }
  }

  lose(reason: Text): void {
    if (this.status !== 'running') return;
    this.status = 'lost';
    this.lossReason = reason;
    this.runner.stop();
  }

  /** The mission is lost as soon as the condition holds. */
  loseWhen(isLost: () => boolean, reason: Text): void {
    this.guards.push({ isLost, reason });
  }

  /** Runs on every step until the mission ends: bonus goals, markers that come and go. */
  watch(look: () => void): void {
    this.watchers.push(look);
  }

  goal(
    title: Text,
    detail: Text,
    progress: (() => number) | null = null,
    jobs: readonly MissionJob[] = [],
  ): void {
    this.objective = { title, detail, progress, jobs };
  }

  /** Asks the pilot to take one of several things. Scripts wait until `choice` is null again. */
  offer(choice: MissionChoice, onChosen: (id: string) => void): void {
    this.choice = choice;
    this.onChosen = onChosen;
  }

  /** The answer to `choice`. Ignores what was not on offer. */
  choose(id: string): void {
    if (!this.choice?.options.some((option) => option.id === id)) return;
    this.choice = null;
    this.onChosen?.(id);
  }

  /** The task is done: only the last words remain, without goals and markers. */
  concludeGoals(): void {
    this.objective = null;
    this.markers.length = 0;
    this.deadline = null;
  }

  /** Radio message. Later messages replace earlier ones. */
  say(speaker: Speaker, text: Text, seconds = 6): void {
    this.message = { speaker, text, until: this.world.time + seconds };
  }

  mark(
    target: Entity | Vector3,
    kind: HudMarker['kind'] = 'objective',
    label: Text | null = null,
    order?: MissionMarker['order'],
  ): MissionMarker {
    const marker: MissionMarker = { kind, target, label, ...(order && { order }) };
    this.markers.push(marker);
    return marker;
  }

  /** Marks something harmless that has to be shot: ice on a hull, a lock, a cable. */
  markTarget(target: Entity, label: Text | null = null): MissionMarker {
    const marker = this.mark(target, 'objective', label);
    marker.isTarget = true;
    return marker;
  }

  /** Puts the gold brackets of a target around something, without making it the next goal. */
  pointOut(target: Entity, label: Text | null = null): MissionMarker {
    const marker = this.mark(target, 'target', label);
    marker.cue = 'shoot';
    return marker;
  }

  /**
   * Shows where nothing can reach the ship: `axis` leads away from the storm or the beam. Without
   * a label only the shadow itself is drawn, for a ship that is in it already.
   */
  markCover(place: Vector3, radius: number, axis: Vector3, label: Text | null): MissionMarker {
    const marker = this.mark(place, 'cover', label);
    marker.shadow = { radius, axis };
    return marker;
  }

  unmark(marker: MissionMarker): void {
    const index = this.markers.indexOf(marker);
    if (index >= 0) this.markers.splice(index, 1);
  }

  station(id: string): Station {
    const station = this.stations.get(id);
    if (!station) throw new Error(`Mission ${this.def.id} has no station ${id}`);
    return station;
  }

  /** Point relative to the ship as it flies now: ahead, to the right, above. */
  around(ahead: number, right = 0, above = 0): Vector3 {
    const offset = new Vector3(right, above, ahead);
    rotateToRef(offset, this.player.flight.heading, offset);
    return offset.addInPlace(this.player.position);
  }

  distanceTo(point: Vector3): number {
    return Vector3.Distance(this.player.position, point);
  }

  drones(count: number, at: Vector3, prey?: Entity): Drone[] {
    return this.brief(spawnDrones(this.world, count, this.clear(at)), prey);
  }

  interceptors(count: number, at: Vector3, prey?: Entity): Interceptor[] {
    const ships = Array.from({ length: count }, (_, i) => {
      const ship = new Interceptor();
      const place = at.add(new Vector3((i - (count - 1) / 2) * 60, (i % 2) * 30, 0));
      return this.enter(ship, this.clear(place));
    });
    return this.brief(ships, prey);
  }

  /** Ships of any type side by side, facing the player. */
  squad<T extends EnemyShip>(count: number, create: () => T, at: Vector3, prey?: Entity): T[] {
    const ships = Array.from({ length: count }, (_, i) => {
      const place = at.add(new Vector3((i - (count - 1) / 2) * 90, (i % 2) * 40, 0));
      return this.enter(create(), this.clear(place));
    });
    return this.brief(ships, prey);
  }

  frigate(at: Vector3, anchor: Vector3 | null = null, prey?: Entity): Frigate {
    const frigate = this.enter(new Frigate(), this.clear(at, 160));
    frigate.anchor = anchor;
    this.brief([frigate], prey);
    return frigate;
  }

  /** Places something that only floats there. `damage` from 0 to 1 is how battered it looks. */
  prop(kind: string, at: Vector3, radius: number, damage = 0): Prop {
    const prop = new Prop(kind, radius, { damage });
    prop.position.copyFrom(at);
    return this.world.spawn(prop);
  }

  /** Spawns an enemy that faces the player. */
  enter<T extends EnemyShip>(ship: T, at: Vector3): T {
    const toPlayer = this.player.position.subtract(at).normalize();
    lookRotationToRef(toPlayer, Vector3.UpReadOnly, ship.rotation);
    ship.position.copyFrom(at);
    forwardToRef(ship.rotation, ship.velocity).scaleInPlace(80);
    return this.world.spawn(ship);
  }

  /** Condition for scripts: at most `left` of the entities are still alive. */
  gone(entities: readonly Entity[], left = 0): () => boolean {
    return () => entities.filter((entity) => entity.isAlive).length <= left;
  }

  /** Share of the entities that are destroyed, for progress displays. */
  share(entities: readonly Entity[]): () => number {
    return () => entities.filter((entity) => !entity.isAlive).length / entities.length;
  }

  /** Moves a spawn point out of rocks and planets. */
  private clear(at: Vector3, radius = 40): Vector3 {
    const place = at.clone();
    for (let i = 0; i < 24; i++) {
      const rock = this.world.obstacles.near(place, radius).find((obstacle) => {
        return Vector3.Distance(obstacle.position, place) < obstacle.radius + radius;
      });
      if (!rock) break;
      const away = place.subtract(rock.position);
      if (away.lengthSquared() < 1) away.set(0, 1, 0);
      place.copyFrom(rock.position).addInPlace(away.normalize().scale(rock.radius + radius * 1.1));
    }
    for (const body of this.world.bodies) {
      const away = place.subtract(body.position);
      const reach = body.radius + radius * 4;
      if (away.length() < reach) {
        place.copyFrom(body.position).addInPlace(away.normalize().scale(reach));
      }
    }
    return place;
  }

  private brief<T extends EnemyShip>(ships: T[], prey: Entity | undefined): T[] {
    if (prey) for (const ship of ships) ship.preferredPreyId = prey.id;
    return ships;
  }
}

function placeLandmark(world: World, landmark: Landmark, index: number): void {
  const { position, radius, surface = 'rock', toughness = Infinity } = landmark;
  world.obstacles.add({
    id: world.takeId(),
    position: position.clone(),
    rotation: Quaternion.RotationYawPitchRoll(index * 1.7, index * 0.9, index * 2.3),
    radius,
    shapes: null,
    surface,
    variant: index,
    toughness,
  });
}

const DESTROYED: Text = {
  vi: 'Tàu của bạn đã bị phá huỷ',
  en: 'Your ship was destroyed',
};
