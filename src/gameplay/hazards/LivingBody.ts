import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import {
  generateLivingTunnel,
  LivingTunnelHazard,
  RING_STEP,
  valveOpenness,
} from '@/world/gen/places/livingTunnel';
import type { LivingTunnel, TunnelValve } from '@/world/gen/places/livingTunnel';
import { addPlaceObstacles, toWorld } from '@/world/gen/places/place';
import type { Placement } from '@/world/gen/places/place';

import type { Entity } from '../Entity';
import { damp } from '../mathUtils';
import { createPassagePlace, isInside, Passage } from '../Passage';
import type { NarrowPlace, PassageGate, PassagePlace } from '../Passage';
import type { World } from '../World';

/** A valve that shuts on a ship crushes what is in its middle. */
const CRUSH = { damage: 40, radius: 30 } as const;
/** Valves further away than this shut without a warning on the screen. */
const WARN_RANGE = 340;
/** Openness from which on a ship gets through. */
const PASSABLE = 0.62;
/** Seconds in which the air in the body comes to speed. */
const WIND_RESPONSE = 0.7;

export interface Breathing {
  /** Seconds for one breath in and out. */
  period: number;
  /** Metres per second at the strongest moment. */
  strength: number;
}

/**
 * The inside of a giant, the second rule of chapter 4: valves that shut in a rhythm, and breath
 * that carries ships along. The mission decides which valves are cramped and how it breathes.
 */
export class LivingBody implements NarrowPlace {
  readonly kind = 'livingBody';
  isActive = true;
  readonly passage: Passage;
  readonly gates: readonly PassageGate[];
  /** Metres per second along the passage, negative towards the entrance. */
  wind = 0;
  breathing: Breathing | null = null;
  /** The player was caught by a valve. */
  crushes = 0;
  /** Where the player is. Refreshed on every step. */
  readonly player: PassagePlace = createPassagePlace();

  private readonly muscles: LivingTunnelHazard;
  /** Moment of the closing that was announced last, for each valve. */
  private readonly announced: number[] = [];
  private cough: { left: number; speed: number } | null = null;

  constructor(
    world: World,
    readonly tunnel: LivingTunnel,
    readonly placement: Readonly<Placement>,
  ) {
    addPlaceObstacles(world, placement, tunnel.obstacles);
    this.muscles = new LivingTunnelHazard(tunnel);
    this.passage = new Passage(
      tunnel.rings.map(({ center }) => toWorld(placement, center)),
      tunnel.rings.map(({ radius }) => radius),
    );
    this.gates = tunnel.valves.map((valve) => ({
      along: valve.ring * RING_STEP,
      isOpenAt: (time) => valveOpenness(valve, time) > PASSABLE,
    }));
  }

  static grow(world: World, seed: string, placement: Readonly<Placement>): LivingBody {
    const body = new LivingBody(world, generateLivingTunnel(seed), placement);
    world.hazards.push(body);
    return body;
  }

  /** The body of this mission. */
  static of(world: World): LivingBody {
    const body = world.hazards.find((hazard) => hazard instanceof LivingBody);
    if (!body) throw new Error('This mission has no living body');
    return body;
  }

  get isPlayerInside(): boolean {
    return isInside(this.player, this.passage);
  }

  /** A cramp: the valve stays shut until it is released. */
  cramp(index: number, time: number): void {
    const valve = this.valve(index);
    valve.period = 1e7;
    valve.shut = 1e6;
    valve.offset = time - valve.closing - 1;
  }

  /** The valve closes now, with its warning, and stays shut. */
  clench(index: number, time: number): void {
    const valve = this.valve(index);
    valve.period = 1e7;
    valve.shut = 1e6;
    valve.offset = time;
    this.announced[index] = -1;
  }

  /** Lets a cramped valve open now, and beat in a new rhythm from then on. */
  release(index: number, time: number, rhythm: Partial<TunnelValve> = {}): void {
    const valve = this.valve(index);
    Object.assign(valve, { period: 9.5, closing: 1.8, shut: 1.5, opening: 1.6 }, rhythm);
    valve.offset = time - valve.closing - valve.shut;
  }

  /** It coughs: everything inside is carried to the far end. */
  startCough(seconds: number, speed: number): void {
    this.cough = { left: seconds, speed };
  }

  /** World position on the wall: `along` metres in, `angle` around, `lift` metres off the wall. */
  onWall(along: number, angle: number, lift: number): { position: Vector3; normal: Vector3 } {
    const ring = this.tunnel.rings[Math.round(along / RING_STEP)];
    if (!ring) throw new Error('No wall there');
    const out = ring.side.scale(Math.cos(angle)).addInPlace(ring.up.scale(Math.sin(angle)));
    const local = ring.center.add(out.scale(ring.radius - lift));
    const position = toWorld(this.placement, local);
    const normal = out.negate().applyRotationQuaternionInPlace(this.placement.rotation);
    return { position, normal };
  }

  step(world: World, dt: number): void {
    this.muscles.step(world);
    const { player } = world;
    if (player) this.passage.locate(player.position, this.player);
    this.breathe(world, dt);
    if (this.isPlayerInside) this.warnOfValves(world);
  }

  private valve(index: number): TunnelValve {
    const valve = this.tunnel.valves[index];
    if (!valve) throw new Error(`No valve ${String(index)}`);
    return valve;
  }

  private breathe(world: World, dt: number): void {
    const { breathing, cough } = this;
    let wanted = 0;
    if (cough) {
      cough.left -= dt;
      wanted = cough.speed;
      if (cough.left <= 0) this.cough = null;
    } else if (breathing) {
      wanted = breathing.strength * Math.sin((world.time * 2 * Math.PI) / breathing.period);
    }
    this.wind = damp(this.wind, wanted, WIND_RESPONSE, dt);
    if (Math.abs(this.wind) < 1) return;
    for (const entity of world.entities) {
      if (!entity.isAlive || entity.boundingRadius > 20 || entity.isUntouchable) continue;
      if (entity === world.player) this.carry(entity, this.player, dt, 1);
      else {
        this.passage.locate(entity.position, other);
        this.carry(entity, other, dt, 0.5);
      }
    }
  }

  private carry(entity: Entity, place: PassagePlace, dt: number, share: number): void {
    if (!isInside(place, this.passage)) return;
    const { position } = entity;
    position.addInPlace(place.direction.scaleToRef(this.wind * share * dt, offset));
    if (!this.cough) return;
    // The stream is fastest in the middle and takes the ship there.
    place.middle.subtractToRef(position, offset).scaleInPlace(Math.min(1, 1.6 * dt));
    position.addInPlace(offset);
  }

  private warnOfValves(world: World): void {
    const { valves, rings } = this.tunnel;
    for (let i = 0; i < valves.length; i++) {
      const valve = valves[i];
      const ring = valve && rings[valve.ring];
      const gate = this.gates[i];
      if (!valve || !ring || !gate) continue;
      if (Math.abs(gate.along - this.player.along) > WARN_RANGE) continue;
      const beat = Math.floor((world.time - valve.offset) / valve.period);
      const into = world.time - valve.offset - beat * valve.period;
      const left = valve.closing - into;
      if (beat < 0 || left < 0.82 || this.announced[i] === beat) continue;
      this.announced[i] = beat;
      const center = toWorld(this.placement, ring.center);
      world.telegraphs.warn(world, {
        ownerId: 0,
        shape: { kind: 'sphere', center, radius: CRUSH.radius },
        delay: left,
        onLand: (shape) => {
          if (world.strike(shape, CRUSH.damage, 'kinetic', 'alien', 0) > 0) {
            this.spitOut(world, gate.along);
          }
        },
      });
    }
  }

  /** Whoever was caught is squeezed out on the nearer side. */
  private spitOut(world: World, along: number): void {
    const { player } = world;
    if (!player?.isAlive || Math.abs(this.player.along - along) > CRUSH.radius + 8) return;
    this.crushes++;
    const side = this.player.along < along ? -1 : 1;
    this.passage.pointToRef(along + side * 30, player.position);
    player.velocity.addInPlace(this.player.direction.scale(side * 60));
  }
}

const offset = new Vector3();
const other = createPassagePlace();
