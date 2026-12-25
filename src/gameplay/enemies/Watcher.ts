import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { clamp, forwardToRef, rightToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import type { World } from '../World';
import { EnemyShip } from './EnemyShip';
import { capsule, sphere } from './shapes';

const BEAM_LENGTH = 1000;
const BEAM_HALF_ANGLE = 0.2;
/** Seconds in the light until the watcher is sure. */
const ALARM_SECONDS = 1.8;
const ALARM_PAUSE = 30;

/**
 * Chapter 2. Unarmed scout with a searchlight that follows its round through the fog. Seen for
 * too long, or shot at without dying at once, it calls the hunters.
 */
export class Watcher extends EnemyShip {
  readonly parts = new PartModel([
    { id: 'hull', toughness: 150, isVital: true },
    { id: 'lens', toughness: 45, overflow: 1 },
  ]);
  readonly shapes = [capsule('hull', [0, 0, -7], [0, 0, 5], 3.4), sphere('lens', [0, -1, 9], 3)];
  readonly boundingRadius = 12;
  override scrap = 10;
  /** The searchlight, for the view: from the ship along `direction`. */
  readonly beam = {
    direction: new Vector3(0, 0, 1),
    length: BEAM_LENGTH,
    halfAngle: BEAM_HALF_ANGLE,
  };
  /** 0 = unaware, 1 = raises the alarm. The light turns from white to amber. */
  suspicion = 0;
  /** Called with the place where the player was seen. */
  onAlarm: ((seenAt: Vector3) => void) | null = null;
  protected readonly flight = { speed: 75, turnRate: 0.5, thrustResponse: 1.6 };
  private leg = 0;
  private sweep = 0;
  private pause = 0;

  constructor(private readonly round: readonly Vector3[]) {
    super('alien_watcher');
  }

  override onDamaged(): void {
    if (this.pause <= 0) this.suspicion = Math.min(1, this.suspicion + 0.06);
  }

  protected think(world: World, dt: number): void {
    const goal = this.round[this.leg % Math.max(1, this.round.length)];
    if (goal) {
      goal.subtractToRef(this.position, course);
      if (course.length() < 120) this.leg++;
    } else {
      forwardToRef(this.rotation, course);
    }
    this.fly(world, course, this.flight.speed, dt);

    this.sweep += dt;
    this.pause = Math.max(0, this.pause - dt);
    const { player } = world;
    const isInLight = player?.isAlive === true && this.pause <= 0 && this.sees(world);
    if (isInLight && this.parts.countBroken(['lens']) === 0) {
      // The light sticks to what it has found.
      player.position.subtractToRef(this.position, course).normalize();
      Vector3.LerpToRef(this.beam.direction, course, clamp(3 * dt, 0, 1), this.beam.direction);
      this.suspicion += dt / ALARM_SECONDS;
    } else {
      forwardToRef(this.rotation, this.beam.direction);
      rightToRef(this.rotation, course).scaleInPlace(Math.sin(this.sweep * 0.8) * 0.75);
      this.beam.direction.addInPlace(course);
      this.suspicion = Math.max(0, this.suspicion - dt * 0.3);
    }
    this.beam.direction.normalize();
    if (this.suspicion < 1 || !player) return;
    this.suspicion = 0;
    this.pause = ALARM_PAUSE;
    this.onAlarm?.(player.position.clone());
  }

  private sees(world: World): boolean {
    const { player, visibility } = world;
    if (!player || visibility?.isConcealed) return false;
    player.position.subtractToRef(this.position, course);
    const distance = Math.max(1, course.length());
    if (distance > BEAM_LENGTH) return false;
    return Vector3.Dot(course, this.beam.direction) / distance > Math.cos(BEAM_HALF_ANGLE);
  }
}

const course = new Vector3();
