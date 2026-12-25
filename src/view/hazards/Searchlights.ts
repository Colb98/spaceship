import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Watcher } from '@/gameplay/enemies/Watcher';
import { damp } from '@/gameplay/mathUtils';
import { ShaftKind } from '@/vfx/LightShafts';

import { placeOf } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';

/** Radius of the lamp itself, metres. */
const LAMP = 2.4;

interface Lamp {
  readonly direction: Vector3;
  power: number;
  alarm: number;
}

/** Cones of light with which the watchers search the fog. White at rest, amber with suspicion. */
export class Searchlights implements HazardView {
  private readonly watchers: readonly Watcher[];
  private readonly lamps = new WeakMap<Watcher, Lamp>();

  constructor(private readonly context: HazardContext) {
    this.watchers = context.roster.of(Watcher);
  }

  update(now: number, dt: number, blend: number): void {
    const { world, volumes, kit } = this.context;
    const { player } = world;
    for (const watcher of this.watchers) {
      let lamp = this.lamps.get(watcher);
      if (!lamp) {
        lamp = { direction: watcher.beam.direction.clone(), power: 0, alarm: 0 };
        this.lamps.set(watcher, lamp);
      }
      const isBroken = watcher.parts.countBroken(['lens']) > 0 || watcher.stunned > 0;
      lamp.power = damp(lamp.power, isBroken ? 0 : 1, isBroken ? 0.07 : 0.4, dt);
      lamp.alarm = damp(lamp.alarm, watcher.suspicion, 0.1, dt);
      Vector3.LerpToRef(lamp.direction, watcher.beam.direction, 1 - Math.exp(-dt / 0.05), axis);
      lamp.direction.copyFrom(axis.normalize());
      if (lamp.power < 0.01) continue;
      placeOf(watcher, blend, place);
      axis.scaleAndAddToRef(9.5, place);
      Color3.LerpToRef(WHITE, AMBER, Math.min(1, lamp.alarm * 1.5), color);
      // Close to the alarm the lamp beats, faster and faster.
      const beat = 1 + lamp.alarm * 0.7 * Math.sin(now * (9 + 16 * lamp.alarm));
      const { length, halfAngle } = watcher.beam;
      const wide = Math.tan(halfAngle) * length;
      const power = lamp.power * beat * (1 + 0.9 * lamp.alarm);
      volumes.shafts.add(
        ShaftKind.Searchlight,
        place,
        axis,
        length,
        LAMP,
        wide,
        color,
        power * 0.8,
        0,
        watcher.id * 0.37,
      );
      // Looking into the lamp it blinds, from the side it is only a bright point.
      const { eye } = kit.frame;
      eye.subtractToRef(place, toEye);
      const far = Math.max(1, toEye.length());
      const into = Math.max(0, Vector3.Dot(toEye, axis) / far);
      const glare = into ** 24;
      volumes.rings.flare(
        place,
        6 + far * 0.02 + far * 0.09 * glare,
        color,
        power * (1.2 + 4 * glare),
      );
      if (player) this.lightUp(player.position, lamp, color, power, length, Math.cos(halfAngle));
    }
  }

  /** The ship in the cone is lit from the side of the lamp. */
  private lightUp(
    ship: Vector3,
    { direction }: Lamp,
    tint: Color3,
    power: number,
    length: number,
    border: number,
  ): void {
    const { kit } = this.context;
    ship.subtractToRef(place, toEye);
    const far = toEye.length();
    if (far > length || far < 1) return;
    const inside = Vector3.Dot(toEye, direction) / far;
    if (inside < border) return;
    toEye.scaleToRef(-34 / far, toEye).addInPlace(ship);
    kit.lights.flash(kit.frame.now, toEye, STILL, tint, 3600 * power * (1 - far / length), 0.06);
  }
}

const WHITE = new Color3(0.72, 0.9, 1);
const AMBER = new Color3(1, 0.56, 0.1);
const STILL = new Vector3();
const color = new Color3();
const place = new Vector3();
const axis = new Vector3();
const toEye = new Vector3();
