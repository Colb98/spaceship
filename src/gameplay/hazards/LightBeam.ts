import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { announceFoldedBeam } from '../enemies/foldedBeam';
import type { Entity } from '../Entity';
import type { Hazard } from '../Hazard';
import { NOTCH_ANGLE, TurningMirror } from '../Mirror';
import { LightPath, traceLight } from '../reflection';
import type { World } from '../World';

const LENGTH = 6500;
const BOUNCES = 5;
const RADIUS = 9;
/** The light has to rest on its target for a moment before the lens opens fully. */
const CHARGE_SECONDS = 0.8;
const PULSE_WARNING = 1.8;
const PULSE_DAMAGE = 60;
/** Nobody aims the pulse: it burns whatever is in its way. */
const NOBODY = { id: 0, faction: 'neutral' } as const;

/**
 * Steady light of a lighthouse. It harms nobody and shows where the mirrors send it. When it
 * rests on its target, the lens fires at full power along the same path, behind a warning.
 */
export class LightBeam implements Hazard {
  readonly kind = 'lightBeam';
  isActive = true;
  /** Legs of the steady light, for drawing and for finding the mirror that is off. */
  readonly path = new LightPath();
  /** What the light has to reach. */
  target: Entity | null = null;
  /** A pulse arrived at the target. */
  onPulse: ((target: Entity) => void) | null = null;
  /** 0 to 1 while the lens charges, for the look of the beam. */
  charge = 0;

  private rest = 0;
  private pulse: { landsAt: number; target: Entity } | null = null;

  constructor(
    private readonly source: Entity,
    readonly origin: Vector3,
    readonly direction: Vector3,
    /** Seconds between two pulses while the light stays on its target. */
    private readonly pause = 4,
  ) {}

  step(world: World, dt: number): void {
    if (!this.source.isAlive) {
      this.isActive = false;
      return;
    }
    if (this.pulse) {
      this.charge = 1;
      if (world.time < this.pulse.landsAt) return;
      const { target } = this.pulse;
      this.pulse = null;
      this.rest = this.pause;
      if (target.isAlive) this.onPulse?.(target);
    }
    this.trace(world, this.path);
    this.rest = Math.max(0, this.rest - dt);
    const isCharging = this.path.hasArrived && this.rest <= 0;
    this.charge = isCharging ? Math.min(1, this.charge + dt / CHARGE_SECONDS) : 0;
    if (this.charge >= 1 && this.target) this.fire(world, this.target);
  }

  /** The first mirror on its way that sends it somewhere else than to its goal. */
  get astray(): TurningMirror | null {
    const { path } = this;
    for (let i = 0; i + 1 < path.count; i++) {
      const mirror = path.bouncedOff[i];
      const next = path.legs[i + 1];
      if (!(mirror instanceof TurningMirror) || !mirror.lightGoal || !next) continue;
      mirror.lightGoal.subtractToRef(mirror.position, wanted).normalize();
      if (Vector3.Dot(wanted, next.direction) < 0.9995) return mirror;
    }
    return null;
  }

  /** Notches that a mirror on the path is off; the sign says which way it has to turn. */
  notchesOff(mirror: TurningMirror): number {
    const { path } = this;
    const next = path.legs[path.bouncedOff.indexOf(mirror) + 1];
    if (!next || !mirror.lightGoal) return 0;
    mirror.lightGoal.subtractToRef(mirror.position, wanted).normalize();
    Vector3.CrossToRef(next.direction, wanted, turn);
    const angle = Math.atan2(turn.y, Vector3.Dot(next.direction, wanted));
    // The light turns twice as far as the plate.
    const notches = Math.round(angle / (2 * NOTCH_ANGLE));
    return notches === 0 ? Math.sign(angle) : notches;
  }

  private trace(world: World, path: LightPath): LightPath {
    const { target } = this;
    const query = { length: LENGTH, bounces: BOUNCES, radius: RADIUS, target };
    return traceLight(world, this.origin, this.direction, query, path);
  }

  /** The pulse keeps the path it was announced on, even when a mirror turns meanwhile. */
  private fire(world: World, target: Entity): void {
    const attack = {
      owner: NOBODY,
      damage: PULSE_DAMAGE,
      kind: 'laser',
      warning: PULSE_WARNING,
    } as const;
    announceFoldedBeam(world, attack, this.trace(world, new LightPath()), { seconds: 0.7 });
    this.pulse = { landsAt: world.time + world.director.warningTime(PULSE_WARNING), target };
  }
}

const wanted = new Vector3();
const turn = new Vector3();
