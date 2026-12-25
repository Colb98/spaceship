import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { clamp, damp } from '../mathUtils';
import { PartModel } from '../PartModel';
import type { World } from '../World';
import { EnemyShip } from './EnemyShip';
import { capsule } from './shapes';

/** A wide circle through the start, which the pilot begins on. */
export interface PracticeRange {
  center: Vector3;
  /** From the centre to the start, and the way one flies there. Together they span the circle. */
  out: Vector3;
  onward: Vector3;
}

export interface PracticeRun {
  /** Metres that it keeps ahead of the pilot. */
  lead: number;
  /** Metres that it swings to both sides, and seconds from one side to the other. */
  sway: number;
  seconds: number;
  height: number;
}

/** How hard it makes up for being out of place, per second. */
const GRIP = 1.7;

/**
 * Chapter 1. A target of our own firing range: it flies round ahead of the pilot, as fast as the
 * pilot, swings calmly from side to side and never shoots back. The first thing a new pilot
 * follows with the crosshair, so it must be impossible to overtake or to lose.
 */
export class PracticeDrone extends EnemyShip {
  readonly parts = new PartModel([{ id: 'hull', toughness: 40, isVital: true }]);
  readonly shapes = [capsule('hull', [0, 0, -4], [0, 0, 5], 3.4)];
  readonly boundingRadius = 8.5;
  override scrap = 1;
  protected readonly flight = { speed: 420, turnRate: 2.4, thrustResponse: 0.25 };
  private readonly radius: number;
  private readonly before = new Vector3();
  /** Radians round the circle, of the drone and of the pilot. */
  private angle: number;
  private pilotAngle = 0;
  private clock = 0;

  constructor(
    private readonly range: PracticeRange,
    private readonly run: PracticeRun,
  ) {
    super('practice_drone');
    this.radius = range.out.length();
    this.angle = run.lead / this.radius;
    this.teleport(this.goalToRef(this.before));
  }

  protected think(world: World, dt: number): void {
    const { range, run } = this;
    const { player } = world;
    this.clock += dt;
    if (player) {
      player.position.subtractToRef(range.center, offset);
      const at = Math.atan2(
        Vector3.Dot(offset, range.onward),
        Vector3.Dot(offset, range.out) / this.radius,
      );
      // The nearest way round: after a full circle the angle goes on instead of jumping back.
      const turn = 2 * Math.PI;
      this.pilotAngle += ((((at - this.pilotAngle + Math.PI) % turn) + turn) % turn) - Math.PI;
      // Never back: whoever turns round finds it where it was.
      const wanted = this.pilotAngle + run.lead / this.radius;
      this.angle = Math.max(this.angle, damp(this.angle, wanted, 0.15, dt));
    }
    this.goalToRef(goal);
    goal.subtractToRef(this.before, way).scaleInPlace(1 / dt);
    this.before.copyFrom(goal);
    way.addInPlace(goal.subtractInPlace(this.position).scaleInPlace(GRIP));
    this.fly(world, way, clamp(way.length(), 12, this.flight.speed) / world.agility, dt);
  }

  private goalToRef(result: Vector3): Vector3 {
    const { center, out, onward } = this.range;
    const { sway, seconds, height } = this.run;
    const reach = 1 + (sway / this.radius) * Math.sin((this.clock / seconds) * Math.PI);
    out.scaleToRef(Math.cos(this.angle) * reach, result);
    onward.scaleAndAddToRef(Math.sin(this.angle) * reach * this.radius, result);
    result.addInPlace(center);
    result.y += height;
    return result;
  }
}

const offset = new Vector3();
const goal = new Vector3();
const way = new Vector3();
