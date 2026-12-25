import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { rotateToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import { Emplacement } from './Emplacement';
import { capsule, sphere } from './shapes';

const HEAD = new Vector3(0, 26, 0);

/**
 * Chapter 9. Dish that sweeps a cone of light through space and does nothing else: what it sees
 * is counted by the `SearchNet`. It looks outwards only, so the ground around its foot is dark.
 */
export class RadarDish extends Emplacement {
  readonly parts: PartModel;
  readonly shapes = [capsule('hull', [0, 2, 0], [0, 18, 0], 4.5), sphere('hull', [0, 26, 0], 12)];
  readonly boundingRadius = 39;
  override scrap = 12;
  /** World space: where the cone starts and where it points. */
  readonly head = new Vector3();
  readonly gaze = new Vector3(0, 0, 1);
  /** Radians per second around its own vertical. */
  sweepRate: number;
  /** Set to make it turn after something: the place where the intruder was last seen. */
  suspicion: Vector3 | null = null;
  private angle: number;

  constructor({
    toughness = 750,
    sweepRate = 0.4,
    startAngle = 0,
    elevation = 0.12,
  }: {
    toughness?: number;
    sweepRate?: number;
    startAngle?: number;
    /** Angle of the gaze over the ground. */
    elevation?: number;
  } = {}) {
    super('alien_radar');
    this.parts = new PartModel([{ id: 'hull', toughness, isVital: true }]);
    this.sweepRate = sweepRate;
    this.angle = startAngle;
    this.elevation = elevation;
  }

  private readonly elevation: number;

  override teleport(...args: Parameters<Emplacement['teleport']>): void {
    super.teleport(...args);
    rotateToRef(HEAD, this.rotation, this.head).addInPlace(this.position);
  }

  protected think(_world: unknown, dt: number): void {
    if (this.suspicion) {
      // Swings towards the place, no faster than its motor allows.
      this.suspicion.subtractToRef(this.head, wanted).normalize();
      const share = Math.min(1, 1.6 * Math.abs(this.sweepRate) * dt);
      Vector3.LerpToRef(this.gaze, wanted, share, this.gaze);
      this.gaze.normalize();
      return;
    }
    this.angle += this.sweepRate * dt;
    Quaternion.RotationYawPitchRollToRef(this.angle, -this.elevation, 0, turn);
    rotateToRef(FORWARD, turn, wanted);
    rotateToRef(wanted, this.rotation, wanted);
    Vector3.LerpToRef(this.gaze, wanted, Math.min(1, dt * 4), this.gaze);
    this.gaze.normalize();
  }
}

const FORWARD = new Vector3(0, 0, 1);
const wanted = new Vector3();
const turn = new Quaternion();
