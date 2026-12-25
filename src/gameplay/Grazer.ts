import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { TelegraphShape } from '@/contracts/telegraph';

import { box, capsule } from './enemies/shapes';
import { Entity } from './Entity';
import type { Damage } from './Entity';
import { SporeField } from './hazards/SporeField';
import { clamp, forwardToRef, lookRotationToRef, rotateToRef } from './mathUtils';
import { PartModel } from './PartModel';
import type { World } from './World';

/** Radius of the body, and how far above the skin the probe reads best. */
const BODY_RADIUS = 36;
const RIDE_HEIGHT = 28;
/** Ends of a vein along the body. */
const VEIN_FROM = -112;
const VEIN_TO = 104;
/** Metres around the reading point within which the probe works. */
export const PROBE_RANGE = 32;
/** Share of a run that has to be read for a sample. */
export const SAMPLE_SHARE = 0.6;
/** Angles of the veins around the body: over and under the fins. */
const VEINS = [0.8, -0.85, 2.3, 3.95] as const;
const FLINCH = { damage: 26, warning: 1.6, radius: 86, from: -165, length: 295 } as const;
const FLINCH_PAUSE = 9;
const FIRST_FLINCH = 6;
const MINE_DAMAGE = 55;
const MINE_SECONDS = 0.2;

export interface GrazerPlan {
  /** Size against a grown one. */
  scale?: number;
  /** Metres per second. */
  speed?: number;
  /** Radius of the circle it swims, metres. */
  circle?: number;
  /** Seconds in which a pulse runs from the tail to the head. */
  run?: number;
  /** Samples that can be taken from it. */
  samples?: number;
  toughness?: number;
}

/** A beat of light in a vein of the creature. The probe has to follow it to take a sample. */
export interface NervePulse {
  vein: number;
  /** 0 at the tail, 1 at the head. */
  share: number;
  /** Share of the run that was read so far. */
  read: number;
  /** It waits at the tail until the ship is there. */
  isRunning: boolean;
  /** Where the ship has to be, and how that place moves. */
  readonly place: Vector3;
  readonly velocity: Vector3;
  /** Place on the skin where the light sits. */
  readonly spot: Vector3;
  isInRange: boolean;
}

/**
 * Chapter 4. A gentle giant of 320 m that grazes on the gas. Its tissue is taken by flying along
 * with the pulses of its nerves. It flinches when it is hurt, and it must not die.
 */
export class Grazer extends Entity {
  readonly parts: PartModel;
  readonly shapes;
  readonly boundingRadius: number;
  /** Size against a grown one, for the view. */
  readonly scale: number;
  readonly pulse: NervePulse = {
    vein: 0,
    share: 0,
    read: 0,
    isRunning: false,
    place: new Vector3(),
    velocity: new Vector3(),
    spot: new Vector3(),
    isInRange: false,
  };
  samples = 0;
  /** Shots of the player that hit it. */
  strays = 0;
  /** Seconds between two flinches of its own accord, 0 while it is at peace. */
  unrest = 0;
  /** Seconds between two breaths of spores, 0 for none. */
  breath = 0;
  private readonly speed: number;
  private readonly turnRate: number;
  private readonly run: number;
  private readonly wanted: number;
  /** Moments of the last flinch and of the next one it makes by itself. */
  private lastFlinch = -Infinity;
  private nextFlinch = 0;
  private breathAt = 0;
  private lookAt = 0;
  private yaw: number;

  constructor(position: Vector3, yaw: number, plan: GrazerPlan = {}) {
    super('grazer', 'neutral');
    const { scale = 1, speed = 40, circle = 1140, run = 24, samples = 3, toughness = 1100 } = plan;
    this.surface = 'flesh';
    this.scale = scale;
    this.speed = speed;
    this.turnRate = speed / circle;
    this.run = run;
    this.wanted = samples;
    this.parts = new PartModel([{ id: 'hull', toughness, isVital: true }]);
    const s = scale;
    this.shapes = [
      capsule('hull', [0, 0, -90 * s], [0, 0, 90 * s], BODY_RADIUS * s),
      capsule('hull', [0, -4 * s, 90 * s], [0, -6 * s, 122 * s], 27 * s),
      capsule('hull', [0, 2 * s, -90 * s], [0, 8 * s, -165 * s], 14 * s),
      box('hull', [62 * s, 0, 10 * s], [30 * s, 4 * s, 32 * s]),
      box('hull', [-62 * s, 0, 10 * s], [30 * s, 4 * s, 32 * s]),
    ];
    this.boundingRadius = 185 * scale;
    this.yaw = yaw;
    this.position.copyFrom(position);
    this.turnTo();
    this.placePulse(0);
  }

  get isSampled(): boolean {
    return this.samples >= this.wanted;
  }

  override onDamaged({ sourceId, kind }: Damage, world: World): void {
    if (sourceId !== world.player?.id || kind === 'collision') return;
    this.strays++;
    if (world.time > this.lastFlinch + FLINCH_PAUSE) this.flinch(world);
  }

  step(world: World, dt: number): void {
    this.yaw += this.turnRate * dt;
    this.turnTo();
    forwardToRef(this.rotation, this.velocity).scaleInPlace(this.speed);
    this.position.addInPlace(this.velocity.scaleToRef(dt, offset));
    // Restless from now on: the first shudder leaves time to hear the warning.
    if (this.unrest === 0) this.nextFlinch = world.time + FIRST_FLINCH;
    else if (world.time > this.nextFlinch) this.flinch(world);
    if (this.breath > 0 && world.time > this.breathAt) this.exhale(world);
    if (!this.isSampled) this.stepPulse(world, dt);
    if (world.time > this.lookAt) {
      this.lookAt = world.time + MINE_SECONDS;
      this.meetMines(world);
    }
  }

  /** A shudder runs through the body and throws off whatever is close. */
  private flinch(world: World): void {
    this.lastFlinch = world.time;
    this.nextFlinch = world.time + this.unrest;
    const shape: Extract<TelegraphShape, { kind: 'corridor' }> = {
      kind: 'corridor',
      origin: new Vector3(),
      direction: new Vector3(),
      length: FLINCH.length * this.scale,
      radius: FLINCH.radius * this.scale + 6,
    };
    const follow = (): void => {
      rotateToRef(offset.set(0, 0, FLINCH.from * this.scale), this.rotation, shape.origin);
      shape.origin.addInPlace(this.position);
      forwardToRef(this.rotation, shape.direction);
    };
    follow();
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape,
      delay: world.director.warningTime(FLINCH.warning),
      lockBefore: 0,
      onTrack: follow,
      onLand: () => {
        world.strike(shape, FLINCH.damage, 'kinetic', this.faction, this.id);
        const { player } = world;
        if (!player?.isAlive) return;
        player.position.subtractToRef(this.position, offset);
        if (offset.length() > this.boundingRadius) return;
        forwardToRef(this.rotation, ahead);
        offset.subtractInPlace(ahead.scaleInPlace(Vector3.Dot(offset, ahead)));
        const gap = offset.length();
        if (gap < shape.radius) player.velocity.addInPlace(offset.scaleInPlace(130 / gap));
      },
    });
  }

  /** The blowhole sits on the back: the breath hangs over the upper veins. */
  private exhale(world: World): void {
    this.breathAt = world.time + this.breath;
    const position = rotateToRef(
      offset.set(0, 64 + 36 * this.scale, 15),
      this.rotation,
      new Vector3(),
    );
    SporeField.of(world).add({
      position: position.addInPlace(this.position),
      radius: 74,
      growth: 2.6,
      density: 0.8,
      life: 11,
      drift: this.velocity.scale(0.86).addInPlaceFromFloats(0, 5, 0),
    });
  }

  private stepPulse(world: World, dt: number): void {
    const { pulse } = this;
    const { player } = world;
    pulse.isInRange =
      player !== null &&
      player.isAlive &&
      Vector3.Distance(player.position, pulse.place) < PROBE_RANGE;
    if (pulse.isInRange) pulse.isRunning = true;
    if (pulse.isRunning) {
      pulse.share += dt / this.run;
      if (pulse.isInRange) pulse.read += dt / this.run;
      if (pulse.share >= 1) this.endRun(world);
    }
    this.placePulse(pulse.isRunning ? 1 : 0);
  }

  private endRun(world: World): void {
    const { pulse } = this;
    const isTaken = pulse.read >= SAMPLE_SHARE;
    if (isTaken) {
      this.samples++;
      pulse.vein = this.samples % VEINS.length;
      world.events.emit('pickupCollected', {
        pickupId: this.id,
        kind: 'core',
        amount: 0,
        position: pulse.place.clone(),
      });
    }
    pulse.share = 0;
    pulse.read = 0;
    pulse.isRunning = false;
  }

  /** `pace` is 1 while the light runs along the vein. */
  private placePulse(pace: number): void {
    const { pulse } = this;
    const angle = (VEINS[pulse.vein] ?? 0) + 0.22 * Math.sin(pulse.share * 5);
    const s = this.scale;
    const z = s * (VEIN_FROM + (VEIN_TO - VEIN_FROM) * clamp(pulse.share, 0, 1));
    offset.set(Math.cos(angle), Math.sin(angle), 0);
    rotateToRef(offset, this.rotation, ahead);
    rotateToRef(offset.set(0, 0, z), this.rotation, pulse.spot).addInPlace(this.position);
    pulse.place
      .copyFrom(ahead)
      .scaleInPlace(BODY_RADIUS * s + RIDE_HEIGHT)
      .addInPlace(pulse.spot);
    pulse.spot.addInPlace(ahead.scaleInPlace(BODY_RADIUS * s));
    forwardToRef(this.rotation, pulse.velocity).scaleInPlace(
      this.speed + (pace * s * (VEIN_TO - VEIN_FROM)) / this.run,
    );
  }

  /** Mines in its way go off on its skin. */
  private meetMines(world: World): void {
    forwardToRef(this.rotation, ahead);
    for (const mine of [...world.entities]) {
      if (mine.kind !== 'alien_mine' || !mine.isAlive) continue;
      mine.position.subtractToRef(this.position, offset);
      const along = Vector3.Dot(offset, ahead);
      if (along < -150 * this.scale || along > 160 * this.scale) continue;
      offset.subtractInPlace(ahead.scaleToRef(along, side));
      if (offset.length() > BODY_RADIUS * this.scale + 14) continue;
      world.destroy(mine);
      const normal = offset.normalize().clone();
      const into = normal.negate();
      const at = mine.position.clone();
      world.events.emit('blast', { position: at, radius: 40, damage: 'corrosive' });
      world.damageEntity(this, 'hull', MINE_DAMAGE, 'corrosive', at, normal, into, mine.id);
    }
  }

  private turnTo(): void {
    // Long, slow waves: it swims rather than flies.
    const pitch = 0.1 * Math.sin(this.yaw * 4);
    ahead.set(
      Math.sin(this.yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(this.yaw) * Math.cos(pitch),
    );
    lookRotationToRef(ahead, Vector3.UpReadOnly, attitude);
    this.rotation.copyFrom(attitude);
  }
}

const offset = new Vector3();
const ahead = new Vector3();
const side = new Vector3();
const attitude = new Quaternion();
