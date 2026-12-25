import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { RiftRunner } from '@/gameplay/enemies/RiftRunner';
import { damp } from '@/gameplay/mathUtils';
import { DAMAGE_COLORS } from '@/vfx/palette';

import { placeOf } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';
import { PORTAL_COLORS } from './portals/Portals';

/** Metres of silk that a thread carrier drags along. */
const TOW = 95;
/** The streak it becomes when it bolts for a portal, metres. */
const STREAK = 260;

interface Flight {
  /** Lags behind the course, so the silk swings out in the turns. */
  readonly tail: Vector3;
  bolt: number;
}

/** Carriers of silk: a bundle of threads in tow, and a streak of light when they bolt. */
export class RiftRunners implements HazardView {
  private readonly runners: readonly RiftRunner[];
  private readonly flights = new WeakMap<RiftRunner, Flight>();

  constructor(private readonly context: HazardContext) {
    this.runners = context.roster.of(RiftRunner);
  }

  update(now: number, dt: number, blend: number): void {
    const { volumes, kit } = this.context;
    for (const runner of this.runners) {
      if (!runner.isAlive) continue;
      placeOf(runner, blend, place);
      runner.velocity.normalizeToRef(way);
      let flight = this.flights.get(runner);
      if (!flight) {
        flight = { tail: way.clone(), bolt: 0 };
        this.flights.set(runner, flight);
      }
      const { tail } = flight;
      // Out of a portal the course is a new one: nothing swings over from the old one.
      const isTurned = Vector3.Dot(tail, way) < 0.2;
      Vector3.LerpToRef(tail, way, isTurned ? 1 : 1 - Math.exp(-dt / 0.35), tail);
      flight.bolt = damp(flight.bolt, runner.isUntouchable ? 1 : 0, 0.1, dt);
      const { bolt } = flight;
      for (let i = 0; i < 3; i++) {
        tail.scaleToRef(-(TOW + i * 12) * (1 + bolt), end).addInPlace(place);
        volumes.threads
          .style(0.16, 2.4 + i, (i - 1) * 0.05, 2.2, 18)
          .add(place, end, SILK, 0.9 - i * 0.2, (runner.id * 0.31 + i * 0.3) % 1);
      }
      if (bolt < 0.02) continue;
      way.scaleToRef(-STREAK * bolt, end).addInPlace(place);
      volumes.threads.style(1.5, 0, 0, 0, 900).add(place, end, RIFT, 5 * bolt);
      volumes.rings.flare(place, 40 + 8 * Math.sin(now * 40), RIFT, 3.4 * bolt);
      kit.lights.flash(now, place, runner.velocity, RIFT, 16_000 * bolt, 0.06);
    }
  }
}

const SILK = PORTAL_COLORS.thread;
const RIFT = DAMAGE_COLORS.rift;
const place = new Vector3();
const way = new Vector3();
const end = new Vector3();
