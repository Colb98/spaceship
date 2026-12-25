import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { ColliderShape } from '../collision';
import type { Entity } from '../Entity';
import { clamp, rotateToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { EnemyShip } from './EnemyShip';

const SHAPES: readonly ColliderShape[] = [
  { kind: 'sphere', part: 'hull', center: Vector3.Zero(), radius: 5 },
];

type SwarmPhase = 'gather' | 'dive' | 'pass';

/**
 * A flock that moves as one: it gathers at the side of its prey, dives through it while
 * firing, and swings out for the next pass. The members only keep their place in the shape.
 */
export class DroneSwarm {
  readonly members: Drone[] = [];
  readonly center = new Vector3();
  readonly course = new Vector3(0, 0, 1);
  /** Members still flying. */
  size = 0;
  phase: SwarmPhase = 'gather';
  private phaseTime = 0;
  private lastStep = -1;
  private readonly side = new Vector3(1, 0, 0);

  /** Runs once per simulation step, whichever member asks first. */
  update(world: World, prey: Entity | null): void {
    if (this.lastStep === world.time) return;
    const dt = this.lastStep < 0 ? 0 : world.time - this.lastStep;
    this.lastStep = world.time;
    this.phaseTime += dt;
    let alive = 0;
    this.center.setAll(0);
    for (const drone of this.members) {
      if (!drone.isAlive) continue;
      this.center.addInPlace(drone.position);
      alive++;
    }
    this.size = alive;
    if (alive === 0 || !prey) return;
    this.center.scaleInPlace(1 / alive);

    prey.position.subtractToRef(this.center, toPrey);
    const distance = toPrey.length();
    if (this.phase === 'gather') {
      // Slide round to the flank, ahead of the prey rather than behind it.
      goal.copyFrom(this.side).scaleInPlace(420).addInPlace(prey.position);
      goal.addInPlaceFromFloats(prey.velocity.x, prey.velocity.y, prey.velocity.z);
      goal.subtractToRef(this.center, this.course);
      const isPlaced = this.course.length() < 160 || this.phaseTime > 6;
      if (isPlaced && this.phaseTime > 1.4 && distance < 900) {
        const leader = this.members.find((drone) => drone.isAlive);
        if (leader && world.director.requestAttack(leader.id, world.time, world.time + 5)) {
          this.enter('dive');
        }
      }
    } else if (this.phase === 'dive') {
      const eta = clamp(distance / 260, 0, 2);
      this.course.copyFrom(toPrey);
      this.course.addInPlaceFromFloats(
        prey.velocity.x * eta,
        prey.velocity.y * eta,
        prey.velocity.z * eta,
      );
      if (distance < 95 || this.phaseTime > 6) this.enter('pass');
    } else if (this.phaseTime > 1.5) {
      this.side.set(world.rng.gaussian(), world.rng.gaussian() * 0.5, world.rng.gaussian());
      if (this.side.lengthSquared() < 0.01) this.side.set(1, 0, 0);
      this.side.normalize();
      this.enter('gather');
    }
    this.course.normalize();
  }

  private enter(phase: SwarmPhase): void {
    this.phase = phase;
    this.phaseTime = 0;
  }
}

/** Small, fragile, never alone. */
export class Drone extends EnemyShip {
  readonly parts = new PartModel([{ id: 'hull', toughness: 22, isVital: true }]);
  readonly shapes = SHAPES;
  readonly boundingRadius = 5.4;
  override scrap = 2;
  protected readonly flight = { speed: 250, turnRate: 2.7, thrustResponse: 0.4 };

  private readonly slot = new Vector3();
  private wobble = 0;
  private cooldown = 0;

  constructor(private readonly swarm: DroneSwarm) {
    super('alien_drone');
    swarm.members.push(this);
  }

  protected think(world: World, dt: number): void {
    const { swarm } = this;
    if (this.wobble === 0) {
      // First step: take a place in the flock.
      this.wobble = world.rng.range(1, 100);
      this.slot.set(
        world.rng.gaussian() * 26,
        world.rng.gaussian() * 14,
        world.rng.gaussian() * 26,
      );
    }
    const prey = this.findPrey(world);
    swarm.update(world, prey);

    this.wobble += dt;
    place.set(
      this.slot.x + Math.sin(this.wobble * 1.7) * 9,
      this.slot.y + Math.sin(this.wobble * 2.3 + 1) * 7,
      this.slot.z + Math.cos(this.wobble * 1.9) * 9,
    );
    // The places close up as the flock shrinks. A last drone chasing its own place next to
    // itself would fly away for good.
    place.scaleInPlace(Math.min(1, (swarm.size - 1) / 4));
    place.addInPlace(swarm.center).subtractInPlace(this.position);
    // Far from the flock the way back counts more than the common course.
    const pull = clamp(place.length() / 90, 0, 2.2);
    if (place.lengthSquared() > 1) place.normalize();
    direction.copyFrom(swarm.course).addInPlace(place.scaleInPlace(pull));
    const speed = this.flight.speed * (swarm.phase === 'gather' ? 0.92 + pull * 0.12 : 1.05);
    this.fly(world, direction, speed, dt);

    this.cooldown -= dt;
    if (
      prey &&
      swarm.phase === 'dive' &&
      this.cooldown <= 0 &&
      this.facing(prey.position) > 0.95 &&
      Vector3.DistanceSquared(this.position, prey.position) < 620 * 620
    ) {
      this.cooldown = world.rng.range(0.45, 0.9);
      this.fireAt(world, ALIEN_WEAPONS.alienBolt, MUZZLE, prey, 0.03);
    }
  }
}

const MUZZLE = new Vector3(0, 0, 3);
const toPrey = new Vector3();
const goal = new Vector3();
const place = new Vector3();
const direction = new Vector3();

/** Spawns a flock around a point. */
export function spawnDrones(world: World, count: number, center: Vector3): Drone[] {
  const swarm = new DroneSwarm();
  swarm.center.copyFrom(center);
  return Array.from({ length: count }, () => {
    const drone = new Drone(swarm);
    offset.set(world.rng.gaussian() * 30, world.rng.gaussian() * 20, world.rng.gaussian() * 30);
    drone.position.copyFrom(center).addInPlace(offset);
    rotateToRef(FORWARD, drone.rotation, drone.velocity).scaleInPlace(100);
    return world.spawn(drone);
  });
}

const FORWARD = new Vector3(0, 0, 1);
const offset = new Vector3();
