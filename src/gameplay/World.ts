import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { PilotCommand } from '@/contracts/command';
import type { GameEvents } from '@/contracts/events';
import type { DamageKind, Faction, SurfaceKind } from '@/contracts/surfaces';
import type { TelegraphShape } from '@/contracts/telegraph';
import { EventBus } from '@/core/EventBus';
import { STEP_SECONDS } from '@/core/FixedLoop';
import { Rng } from '@/core/Rng';

import {
  closestOnSegmentToRef,
  Contact,
  overlapShapes,
  sweepShapes,
  sweepSphere,
} from './collision';
import type { Entity } from './Entity';
import { FoldedTelegraphs } from './FoldedTelegraphs';
import { clamp } from './mathUtils';
import type { Hazard } from './Hazard';
import { ObstacleField } from './ObstacleField';
import type { Obstacle } from './ObstacleField';
import type { PlayerShip } from './PlayerShip';
import { CombatDirector } from './CombatDirector';
import type { Difficulty } from './CombatDirector';
import { PickupSystem } from './PickupSystem';
import { PortalSystem } from './PortalSystem';
import { ProjectileSystem } from './ProjectileSystem';
import { bounceShot, isMirror, isReflectiveObstacle } from './reflection';
import type { ShieldDome } from './ShieldDome';
import type { TelegraphSystem } from './TelegraphSystem';
import type { Visibility } from './Visibility';

/** Planet, moon or star: a sphere that never moves during a mission. */
export interface CelestialBody {
  id: string;
  position: Vector3;
  radius: number;
}

/** Time that passes more slowly in some places, see `hazards/GravityField.ts`. */
export interface SlowTime {
  /** Share of its normal speed at which time passes there, from just above 0 to 1. */
  paceAt(place: Vector3): number;
  /** The same for a ship. Some keep to their own time wherever they are. */
  paceOf(entity: Entity): number;
}

/** What a moving object ran into. The world reuses one instance: read it before the next query. */
export class WorldHit {
  entity: Entity | null = null;
  obstacle: Obstacle | null = null;
  body: CelestialBody | null = null;
  dome: ShieldDome | null = null;
  readonly contact = new Contact();

  get surface(): SurfaceKind {
    if (this.dome) return 'shield';
    return this.entity?.surface ?? this.obstacle?.surface ?? 'planet';
  }

  clear(): void {
    this.entity = null;
    this.obstacle = null;
    this.body = null;
    this.dome = null;
  }
}

/** Strength of the aliens in one mission. The guns of the player grow, so theirs have to as well. */
export interface Threat {
  /** Factor on the toughness of every alien. */
  hardness: number;
  /** Factor on all damage the player takes, on top of the difficulty. */
  bite: number;
  /** Factor on speed and turn rate of its ships, on top of the difficulty. 1 when left out. */
  agility?: number;
}

const PLAIN_THREAT: Threat = { hardness: 1, bite: 1 };

const BURN_INTERVAL = 0.3;
/** Enemies smaller than this are hard to hit: the aim assist widens shots at them, metres. */
const SMALL = 20;
/** Damage that counts as severity 1 for effects and camera shake. */
const FULL_SEVERITY_DAMAGE = 90;

/** The whole simulation of one mission area. Runs without a scene, a DOM or a clock. */
export class World {
  readonly events = new EventBus<GameEvents>();
  readonly obstacles = new ObstacleField();
  readonly projectiles = new ProjectileSystem();
  readonly telegraphs: TelegraphSystem = new FoldedTelegraphs();
  readonly portals = new PortalSystem();
  /** Shields that stop shots from outside, whoever fired them. */
  readonly domes: ShieldDome[] = [];
  readonly pickups = new PickupSystem();
  readonly director: CombatDirector;
  readonly bodies: CelestialBody[] = [];
  readonly entities: Entity[] = [];
  hazards: Hazard[] = [];
  /** Fog and radar pulses, in places where it is hard to see. Null in clear space. */
  visibility: Visibility | null = null;
  /** Null where time runs as usual, which is nearly everywhere. */
  slowTime: SlowTime | null = null;
  readonly rng: Rng;
  player: PlayerShip | null = null;
  /** How this mission compares with the plans of the aliens, see `src/chapters/threat.ts`. */
  threat: Threat = PLAIN_THREAT;
  time = 0;

  /** Fires started by thermal ammunition: they eat into a part for a few seconds. */
  private burns: { target: Entity; part: string; left: number; sourceId: number }[] = [];
  private burnClock = 0;
  private readonly byId = new Map<number, Entity>();
  /** Pace of time at which ships in slow time lived through the last step, by id. */
  private readonly paces = new Map<number, number>();
  private nextId = 1;
  private readonly hit = new WorldHit();

  constructor(seed: string, difficulty: Difficulty = 'normal') {
    this.rng = new Rng(seed);
    this.director = new CombatDirector(difficulty);
  }

  /** Unique id for entities and obstacles. */
  takeId(): number {
    return this.nextId++;
  }

  /** How fast alien ships fly and turn here, compared with their plans. */
  get agility(): number {
    return this.director.agility * (this.threat.agility ?? 1);
  }

  spawn<T extends Entity>(entity: T): T {
    entity.id = this.takeId();
    if (entity.faction === 'alien') {
      entity.parts.hardness = this.threat.hardness * this.director.toughness;
    }
    entity.rememberState();
    this.entities.push(entity);
    this.byId.set(entity.id, entity);
    this.events.emit('entitySpawned', { entityId: entity.id });
    return entity;
  }

  spawnPlayer(player: PlayerShip): PlayerShip {
    player.parts.damageScale = this.director.playerDamage * this.threat.bite;
    this.player = this.spawn(player);
    return player;
  }

  entity(id: number): Entity | undefined {
    return this.byId.get(id);
  }

  /** Share of its normal speed at which time passes at a place. */
  paceAt(place: Vector3): number {
    return this.slowTime?.paceAt(place) ?? 1;
  }

  /**
   * One step of the simulation. Ships and shots in slow time live through less of it; the
   * warnings and every clock of a mission always keep to the full step.
   */
  step(command: Readonly<PilotCommand>): void {
    const dt = STEP_SECONDS;
    this.time += dt;
    this.player?.setCommand(command);
    this.portals.step(this);
    // Entities may spawn others while stepping: the copy makes those start at the next step.
    for (const entity of [...this.entities]) {
      if (!entity.isAlive) continue;
      entity.rememberState();
      const pace = this.slowTime?.paceOf(entity) ?? 1;
      const lived = dt * pace;
      // Between two steps `velocity` is what everybody else sees. The ship itself knows nothing
      // of slow time and flies as fast as ever.
      const before = this.paces.get(entity.id) ?? 1;
      if (before !== 1) entity.velocity.scaleInPlace(1 / before);
      if (entity.parts.step(lived)) {
        this.events.emit('shieldChanged', {
          entityId: entity.id,
          isUp: true,
          position: entity.position.clone(),
        });
      }
      entity.step(this, lived);
      if (pace !== 1) entity.velocity.scaleInPlace(pace);
      if (pace !== before) this.paces.set(entity.id, pace);
      this.portals.carry(this, entity);
    }
    for (const hazard of this.hazards) hazard.step(this, dt);
    if (this.hazards.some(({ isActive }) => !isActive)) {
      this.hazards = this.hazards.filter(({ isActive }) => isActive);
    }
    this.projectiles.step(this, dt);
    this.telegraphs.step(this, dt);
    this.pickups.step(this, dt);
    this.stepBurns(dt);
    this.visibility?.step(command, dt);
    this.removeDead();
  }

  /**
   * First thing touched by a sphere moving from `start` to `end`. Entities of `faction` are
   * ignored, so nobody shoots their own side.
   */
  sweep(
    start: Vector3,
    end: Vector3,
    radius: number,
    faction: Faction,
    margin = 0,
  ): WorldHit | null {
    const { hit } = this;
    hit.clear();
    let best = Infinity;
    for (const entity of this.entities) {
      if (!entity.isAlive || entity.isUntouchable || entity.faction === faction) continue;
      const wide = entity.boundingRadius < SMALL ? radius + margin : radius;
      const reach = entity.boundingRadius + wide;
      if (sweepSphere(start, end, entity.position, reach, normal) < 0) continue;
      if (!sweepShapes(start, end, wide, entity.shapes, entity, contact)) continue;
      if (contact.distance >= best) continue;
      best = contact.distance;
      hit.clear();
      hit.entity = entity;
      copyContact(contact, hit.contact);
    }
    const obstacle = this.obstacles.sweep(start, end, radius, contact);
    if (obstacle && contact.distance < best) {
      best = contact.distance;
      hit.clear();
      hit.obstacle = obstacle;
      copyContact(contact, hit.contact);
    }
    for (const body of this.bodies) {
      const t = sweepSphere(start, end, body.position, body.radius + radius, normal);
      if (t < 0 || t >= best) continue;
      best = t;
      hit.clear();
      hit.body = body;
      hit.contact.distance = t;
      hit.contact.part = 'hull';
      hit.contact.normal.copyFrom(normal);
      Vector3.LerpToRef(start, end, t, hit.contact.point);
    }
    for (const dome of this.domes) {
      const t = dome.sweep(start, end, normal);
      if (t < 0 || t >= best) continue;
      best = t;
      hit.clear();
      hit.dome = dome;
      hit.contact.distance = t;
      hit.contact.part = 'hull';
      hit.contact.normal.copyFrom(normal);
      Vector3.LerpToRef(start, end, t, hit.contact.point);
    }
    return best === Infinity ? null : hit;
  }

  /** Deepest overlap of a sphere with anything except `self`. */
  overlap(center: Vector3, radius: number, self: Entity): WorldHit | null {
    const { hit } = this;
    hit.clear();
    let deepest = 0;
    for (const entity of this.entities) {
      if (entity === self || !entity.isAlive) continue;
      const reach = entity.boundingRadius + radius;
      if (Vector3.DistanceSquared(center, entity.position) > reach * reach) continue;
      if (!overlapShapes(center, radius, entity.shapes, entity, contact)) continue;
      if (contact.distance <= deepest) continue;
      deepest = contact.distance;
      hit.clear();
      hit.entity = entity;
      copyContact(contact, hit.contact);
    }
    const obstacle = this.obstacles.overlap(center, radius, contact);
    if (obstacle && contact.distance > deepest) {
      deepest = contact.distance;
      hit.clear();
      hit.obstacle = obstacle;
      copyContact(contact, hit.contact);
    }
    for (const body of this.bodies) {
      center.subtractToRef(body.position, normal);
      const distance = normal.length();
      const depth = body.radius + radius - distance;
      if (depth <= deepest) continue;
      deepest = depth;
      hit.clear();
      hit.body = body;
      hit.contact.distance = depth;
      hit.contact.part = 'hull';
      hit.contact.normal.copyFrom(normal.scaleInPlace(1 / Math.max(distance, 1e-6)));
      body.position.addToRef(normal.scaleToRef(body.radius, scratch), hit.contact.point);
    }
    return deepest > 0 ? hit : null;
  }

  /** Applies a direct hit and tells the presentation about it. */
  resolveHit(
    hit: WorldHit,
    direction: Vector3,
    amount: number,
    kind: DamageKind,
    sourceId: number,
  ): void {
    const { contact: at } = hit;
    if (hit.entity) {
      this.damageEntity(
        hit.entity,
        at.part,
        amount,
        kind,
        at.point,
        at.normal,
        direction,
        sourceId,
      );
      return;
    }
    this.events.emit('hit', {
      targetId: hit.obstacle?.id ?? hit.dome?.ownerId ?? 0,
      faction: 'neutral',
      surface: hit.surface,
      damage: kind,
      position: at.point.clone(),
      normal: at.normal.clone(),
      direction: direction.clone(),
      severity: clamp(amount / FULL_SEVERITY_DAMAGE, 0, 1),
      isDeflected: hit.dome !== null,
    });
    if (kind === 'laser' && hit.obstacle && isReflectiveObstacle(hit.obstacle)) {
      bounceShot(this, hit.obstacle, at.point, at.normal, direction, amount, sourceId);
    }
    if (hit.obstacle) this.damageObstacle(hit.obstacle, amount);
  }

  damageEntity(
    entity: Entity,
    part: string,
    amount: number,
    kind: DamageKind,
    position: Vector3,
    surfaceNormal: Vector3,
    direction: Vector3,
    sourceId: number,
  ): void {
    if (!entity.isAlive) return;
    if (kind === 'laser' && isMirror(entity)) {
      bounceShot(this, entity, position, surfaceNormal, direction, amount, sourceId);
    }
    const ignoresShield = kind === 'collision' || kind === 'corrosive';
    const result = entity.parts.damage(part, amount, ignoresShield);
    const at = position.clone();
    this.events.emit('hit', {
      targetId: entity.id,
      faction: entity.faction,
      surface: result.wasShielded ? 'shield' : entity.surface,
      damage: kind,
      position: at,
      normal: surfaceNormal.clone(),
      direction: direction.clone(),
      severity: clamp(amount / FULL_SEVERITY_DAMAGE, 0, 1),
      isDeflected: result.wasDeflected,
      part,
      sourceId,
    });
    if (result.shieldCollapsed) {
      this.events.emit('shieldChanged', { entityId: entity.id, isUp: false, position: at });
    }
    for (const change of result.changes) {
      this.events.emit('partChanged', { entityId: entity.id, position: at, ...change });
    }
    entity.onDamaged(
      { amount, kind, part, position: at, normal: surfaceNormal, direction, sourceId },
      this,
    );
    if (result.isFatal) this.destroy(entity);
  }

  /** Kills an entity at once, with its explosion. */
  destroy(entity: Entity): void {
    if (!entity.isAlive) return;
    entity.isAlive = false;
    this.telegraphs.cancelOwner(this, entity.id);
    const position = entity.position.clone();
    const velocity = entity.velocity.clone();
    this.events.emit('explosion', {
      entityId: entity.id,
      position,
      velocity,
      size: entity.boundingRadius,
      surface: entity.surface,
    });
    entity.onDestroyed(this);
    if (entity === this.player) this.events.emit('playerDestroyed', { position, velocity });
  }

  /** Takes an entity away without a wreck: it warped out, or it was never really there. */
  vanish(entity: Entity): void {
    if (!entity.isAlive || !this.byId.delete(entity.id)) return;
    this.telegraphs.cancelOwner(this, entity.id);
    this.director.endAttack(entity.id);
    this.entities.splice(this.entities.indexOf(entity), 1);
    this.events.emit('entityRemoved', { entityId: entity.id });
    entity.isAlive = false;
  }

  damageObstacle(obstacle: Obstacle, amount: number): void {
    obstacle.toughness -= amount;
    if (obstacle.toughness > 0) return;
    this.obstacles.remove(obstacle.id);
    this.events.emit('obstacleDestroyed', {
      obstacleId: obstacle.id,
      position: obstacle.position.clone(),
      radius: obstacle.radius,
      surface: obstacle.surface,
      variant: obstacle.variant,
    });
  }

  /** Area damage that fades towards the edge. The side of `faction` is spared. */
  blast(
    center: Vector3,
    radius: number,
    amount: number,
    kind: DamageKind,
    faction: Faction,
    sourceId: number,
  ): void {
    for (const entity of [...this.entities]) {
      if (!entity.isAlive || entity.isUntouchable || entity.faction === faction) continue;
      const reach = entity.boundingRadius + radius;
      if (Vector3.DistanceSquared(center, entity.position) > reach * reach) continue;
      if (!overlapShapes(center, radius, entity.shapes, entity, contact)) continue;
      const share = clamp(contact.distance / radius, 0.25, 1);
      entity.position.subtractToRef(center, away).normalize();
      this.damageEntity(
        entity,
        contact.part,
        amount * share,
        kind,
        contact.point,
        contact.normal,
        away,
        sourceId,
      );
    }
    for (const obstacle of [...this.obstacles.near(center, radius)]) {
      const reach = obstacle.radius + radius;
      if (Vector3.DistanceSquared(center, obstacle.position) > reach * reach) continue;
      this.damageObstacle(obstacle, amount);
    }
  }

  /**
   * Damages every enemy of `faction` inside a telegraph shape. Heavy attacks land through this
   * method with the very shape they announced, so the warning can never lie. Attacks made of
   * several shapes share a `struck` set: nobody is hurt twice by them.
   */
  strike(
    shape: TelegraphShape,
    amount: number,
    kind: DamageKind,
    faction: Faction,
    sourceId: number,
    struck?: Set<Entity>,
  ): number {
    let hits = 0;
    for (const entity of [...this.entities]) {
      if (!entity.isAlive || entity.isUntouchable || entity.faction === faction) continue;
      if (struck?.has(entity) || (kind === 'laser' && isMirror(entity))) continue;
      let radius: number;
      if (shape.kind === 'sphere') {
        center.copyFrom(shape.center);
        radius = shape.radius;
      } else {
        shape.origin.addToRef(shape.direction.scaleToRef(shape.length, scratch), end);
        closestOnSegmentToRef(entity.position, shape.origin, end, center);
        radius =
          shape.kind === 'cone'
            ? Vector3.Distance(shape.origin, center) * Math.tan(shape.halfAngle)
            : shape.radius;
      }
      const reach = entity.boundingRadius + radius;
      if (Vector3.DistanceSquared(center, entity.position) > reach * reach) continue;
      if (!overlapShapes(center, radius, entity.shapes, entity, contact)) continue;
      if (shape.kind === 'sphere') entity.position.subtractToRef(center, away).normalize();
      else away.copyFrom(shape.direction);
      hits++;
      struck?.add(entity);
      this.damageEntity(
        entity,
        contact.part,
        amount,
        kind,
        contact.point,
        contact.normal,
        away,
        sourceId,
      );
    }
    return hits;
  }

  /** Sets a part on fire. Several hits on the same part feed the same fire. */
  burn(target: Entity, part: string, amount: number, sourceId: number): void {
    const fire = this.burns.find((entry) => entry.target === target && entry.part === part);
    if (fire) fire.left = Math.min(fire.left + amount, amount * 12);
    else this.burns.push({ target, part, left: amount, sourceId });
  }

  private stepBurns(dt: number): void {
    this.burnClock += dt;
    if (this.burns.length === 0 || this.burnClock < BURN_INTERVAL) return;
    this.burnClock = 0;
    for (const fire of this.burns) {
      const { target } = fire;
      const bite = Math.min(fire.left, Math.max(1, fire.left * 0.25));
      fire.left -= bite;
      if (!target.isAlive) fire.left = 0;
      else {
        const up = Vector3.Up();
        this.damageEntity(
          target,
          fire.part,
          bite,
          'corrosive',
          target.position,
          up,
          up,
          fire.sourceId,
        );
      }
    }
    this.burns = this.burns.filter(({ left }) => left > 0.05);
  }

  private removeDead(): void {
    if (this.entities.every((entity) => entity.isAlive)) return;
    const dead = this.entities.filter((entity) => !entity.isAlive);
    const alive = this.entities.filter((entity) => entity.isAlive);
    this.entities.splice(0, this.entities.length, ...alive);
    for (const { id } of dead) {
      this.byId.delete(id);
      this.paces.delete(id);
      this.events.emit('entityRemoved', { entityId: id });
    }
  }
}

function copyContact(from: Contact, to: Contact): void {
  to.distance = from.distance;
  to.part = from.part;
  to.point.copyFrom(from.point);
  to.normal.copyFrom(from.normal);
}

const contact = new Contact();
const normal = new Vector3();
const scratch = new Vector3();
const away = new Vector3();
const center = new Vector3();
const end = new Vector3();
