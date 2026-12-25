import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { PilotCommand } from '@/contracts/command';

import { Boss } from './enemies/Boss';
import { Phantom } from './enemies/Phantom';
import { Entity } from './Entity';
import { clamp, dampFactor, forwardToRef } from './mathUtils';
import { PartModel } from './PartModel';
import type { PlayerShip } from './PlayerShip';
import { Station } from './Station';
import type { World } from './World';

/** Metres at which a ship shows through ordinary fog. */
export const FOG_RANGE = 900;
/** Closer than this a jammer or a bank of fog hides nothing. */
const CLOSE_RANGE = 320;
/** Reach and speed of the radar pulse, metres and metres per second. */
export const PULSE_RANGE = 2400;
const PULSE_SPEED = 1500;
const PULSE_COOLDOWN = 6.5;
/** Seconds a contact stays on the radar after a pulse, a shot of its own, or a hit. */
const PULSE_SECONDS = 6.5;
const SHOT_SECONDS = 3;
const HIT_SECONDS = 4;
/** Seconds the player gives the own place away by a shot or a pulse. */
const SHOT_NOISE = 2.5;
const PULSE_NOISE = 4;
/** Enemies this close see the ship even inside a bank. */
const FACE_TO_FACE = 210;
/** A cloaked phantom is off the radar and has no marker. */
const HIDDEN_CLOAK = 0.6;

/** A ball of fog so dense that a silent ship disappears in it. */
export interface FogBank {
  readonly position: Vector3;
  readonly radius: number;
}

/** Something that blinds the radar around it. It may move. */
export interface JamSource {
  readonly position: Vector3;
  jamRadius: number;
}

/** What enemies chase while the player is hidden: the place where they last saw the ship. */
class LastSeen extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 1, isVital: true }]);
  readonly shapes = [];
  readonly boundingRadius = 8.5;

  constructor() {
    super('last_seen', 'player');
  }

  step(_world: World, dt: number): void {
    // They expect the ship to have kept its course for a little while.
    this.velocity.scaleInPlace(1 - dampFactor(1.6, dt));
    this.position.addInPlace(this.velocity.scaleToRef(dt, scratch));
  }
}

/**
 * Poor visibility, the rule of chapter 2. Enemies further away than `range` are neither on the
 * radar nor marked until a radar pulse, a shot of their own or a hit reveals them. It works
 * both ways: a ship that keeps quiet inside a fog bank is lost to its hunters.
 *
 * Switched on by a mission with `world.visibility = new Visibility(world)`. In fog the key for
 * the next target also sends the pulse.
 */
export class Visibility {
  readonly banks: FogBank[] = [];
  readonly jammers: JamSource[] = [];
  /** The wave of the last pulse, for the view: a sphere that grows until it fades. */
  pulse: { origin: Vector3; radius: number } | null = null;
  /** The player is inside a bank and has kept quiet. */
  isConcealed = false;

  private readonly revealedUntil = new Map<number, number>();
  private readonly lastSeen = new LastSeen();
  private cooldown = 0;
  private noise = 0;

  constructor(
    private readonly world: World,
    public range = FOG_RANGE,
  ) {
    world.events.on('shotFired', ({ shooterId }) => {
      if (shooterId === world.player?.id) this.noise = Math.max(this.noise, SHOT_NOISE);
      else this.reveal(shooterId, SHOT_SECONDS);
    });
    world.events.on('hit', ({ targetId }) => {
      if (targetId !== world.player?.id) this.reveal(targetId, HIT_SECONDS);
    });
    world.events.on('entityRemoved', ({ entityId }) => {
      this.revealedUntil.delete(entityId);
    });
  }

  /** 0 just sent, 1 ready. */
  get pulseReadiness(): number {
    return 1 - clamp(this.cooldown / PULSE_COOLDOWN, 0, 1);
  }

  /** Puts an entity on the radar for a while, however far away it is. */
  reveal(entityId: number, seconds: number): void {
    const until = this.world.time + seconds;
    if (until > (this.revealedUntil.get(entityId) ?? 0)) this.revealedUntil.set(entityId, until);
  }

  isRevealed(entityId: number): boolean {
    return (this.revealedUntil.get(entityId) ?? 0) > this.world.time;
  }

  /** Whether the pilot knows where the entity is. */
  canSee(entity: Entity): boolean {
    const { player } = this.world;
    // Friends and stations answer the radio, and nothing hides a boss.
    if (!player || entity.faction === 'player' || entity instanceof Station) return true;
    if (entity instanceof Boss || this.isRevealed(entity.id)) return true;
    const distance = Vector3.Distance(entity.position, player.position) - entity.boundingRadius;
    if (distance < CLOSE_RANGE) return true;
    if (distance > this.range || this.isJammed(player.position)) return false;
    return !this.isInBank(entity.position);
  }

  isInBank(point: Vector3, depth = 0): boolean {
    return this.banks.some((bank) => Vector3.Distance(bank.position, point) < bank.radius - depth);
  }

  isJammed(point: Vector3): boolean {
    return this.jammers.some(
      (jammer) => Vector3.Distance(jammer.position, point) < jammer.jamRadius,
    );
  }

  /** What an enemy at `from` takes for the player: the ship, or the place where it vanished. */
  playerSeenFrom(from: Vector3, player: PlayerShip): Entity {
    if (!this.isConcealed) return player;
    return Vector3.Distance(from, player.position) < FACE_TO_FACE ? player : this.lastSeen;
  }

  step(command: Readonly<PilotCommand>, dt: number): void {
    const { player } = this.world;
    if (!player?.isAlive) return;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.noise = Math.max(0, this.noise - dt);
    if (command.nextTarget && this.cooldown <= 0) this.sendPulse(player);
    this.growPulse(dt);
    this.conceal(player, dt);
    this.dropHiddenTarget(player);
  }

  private sendPulse(player: PlayerShip): void {
    this.cooldown = PULSE_COOLDOWN;
    this.noise = Math.max(this.noise, PULSE_NOISE);
    const position = player.position.clone();
    this.pulse = { origin: position, radius: 0 };
    this.world.events.emit('abilityUsed', {
      entityId: player.id,
      ability: 'radarPulse',
      position: position.clone(),
    });
  }

  private growPulse(dt: number): void {
    const { pulse, world } = this;
    if (!pulse) return;
    const before = pulse.radius;
    pulse.radius += PULSE_SPEED * dt;
    // Inside the noise of a jammer the echo never comes back.
    const isLost = world.player !== null && this.isJammed(world.player.position);
    for (const entity of world.entities) {
      if (isLost || entity.faction === 'player') continue;
      const distance = Vector3.Distance(entity.position, pulse.origin);
      if (distance < before || distance >= pulse.radius) continue;
      this.reveal(entity.id, PULSE_SECONDS);
      // The pulse tears a cloak just like a hit does.
      if (entity instanceof Phantom) entity.onDamaged();
    }
    if (pulse.radius >= PULSE_RANGE) this.pulse = null;
  }

  private conceal(player: PlayerShip, dt: number): void {
    const { lastSeen, world } = this;
    this.isConcealed =
      this.noise <= 0 && !player.flight.isBoosting && this.isInBank(player.position, 12);
    if (this.isConcealed) {
      lastSeen.step(world, dt);
      return;
    }
    lastSeen.position.copyFrom(player.position);
    lastSeen.velocity.copyFrom(player.velocity);
    lastSeen.rotation.copyFrom(player.rotation);
  }

  /** Nobody can lock on to something that is not on the radar. */
  private dropHiddenTarget(player: PlayerShip): void {
    const { targeting } = player;
    const target = this.world.entity(targeting.targetId);
    if (!target || !isHidden(this.world, target)) return;
    forwardToRef(player.flight.aim, forward);
    let best = -Infinity;
    targeting.targetId = 0;
    targeting.lockProgress = 0;
    for (const entity of this.world.entities) {
      if (entity.faction !== 'alien' || !entity.isAlive || isHidden(this.world, entity)) continue;
      entity.position.subtractToRef(player.position, scratch);
      const distance = Math.max(1, scratch.length());
      const score = Vector3.Dot(scratch, forward) / distance - distance / 2500;
      if (score <= best) continue;
      best = score;
      targeting.targetId = entity.id;
    }
  }
}

/** Off the radar and without a marker: cloaked, or lost in the fog. */
export function isHidden(world: World, entity: Entity): boolean {
  if (entity instanceof Phantom && entity.cloak > HIDDEN_CLOAK) return true;
  return world.visibility !== null && !world.visibility.canSee(entity);
}

const scratch = new Vector3();
const forward = new Vector3();
