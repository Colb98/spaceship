import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { throwBoulder } from '../Boulder';
import { scatter } from '../enemies/attacks';
import type { Hazard } from '../Hazard';
import type { World } from '../World';
import type { TurningGravity } from './TurningGravity';

export interface TideOptions {
  /** Seconds from one turn to the next. */
  period: number;
  /** Metres per second squared. */
  strength: number;
  /** Rocks that fall through the arena at every turn. */
  rocks: number;
}

const WARNING = 4;
const EASE = 3.5;
/** Rocks start this far above the place they fall past. */
const DROP_HEIGHT = 850;

/**
 * Turns the gravity again and again, always to a new side, and lets loose rocks fall with it:
 * one is meant for the player, the others for the space around. Runs next to the script of a
 * mission.
 */
export class TideCycle implements Hazard {
  readonly kind = 'tide';
  isActive = true;
  /** Number of turns announced so far. */
  turns = 0;
  /** Simulation time at which the latest turn begins. */
  turnsAt = -Infinity;
  private nextTurn: number;
  private rocksLeft = 0;
  private rockClock = 0;
  private readonly down = new Vector3(0, -1, 0);

  constructor(
    world: World,
    private readonly gravity: TurningGravity,
    public options: TideOptions,
  ) {
    this.nextTurn = world.time + 3;
  }

  /** Seconds since the pull began to turn, negative before. */
  sinceTurn(world: World): number {
    return world.time - this.turnsAt;
  }

  stop(): void {
    this.isActive = false;
  }

  step(world: World, dt: number): void {
    const { options, gravity, down } = this;
    if (world.time >= this.nextTurn) {
      this.nextTurn = world.time + options.period;
      // Anywhere but close to the direction it had.
      const next = scatter(world, Vector3.Zero(), 1).normalize();
      if (Vector3.Dot(next, down) > 0.1) next.scaleInPlace(-1);
      down.copyFrom(next);
      gravity.turnTo(world, down, options.strength, { warning: WARNING, seconds: EASE });
      this.turns++;
      this.turnsAt = world.time + WARNING;
      this.rocksLeft = options.rocks;
      this.rockClock = WARNING + 0.5;
    }
    this.rockClock -= dt;
    if (this.rocksLeft === 0 || this.rockClock > 0) return;
    this.rockClock = 1.25;
    this.dropRock(world, this.rocksLeft === options.rocks);
    this.rocksLeft--;
  }

  private dropRock(world: World, isAimed: boolean): void {
    const { player } = world;
    if (!player?.isAlive) return;
    const warning = world.director.warningTime(1.6);
    const speed = 420;
    const ahead = warning + DROP_HEIGHT / speed;
    const goal = player.position.add(player.velocity.scale(ahead * (isAimed ? 0.85 : 0.5)));
    if (!isAimed) goal.copyFrom(scatter(world, goal, 260));
    throwBoulder(world, {
      from: goal.subtract(this.down.scale(DROP_HEIGHT)),
      direction: this.down.clone(),
      length: DROP_HEIGHT * 2,
      radius: world.rng.range(12, 17),
      speed,
      damage: 48,
      warning,
    });
  }
}
