import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { RadarDish } from '@/gameplay/enemies/RadarDish';
import { GAZE_ANGLE, GAZE_RANGE, isInGaze, SearchNet } from '@/gameplay/hazards/SearchNet';
import { clamp, damp } from '@/gameplay/mathUtils';
import { ShaftKind } from '@/vfx/LightShafts';
import { RingKind } from '@/vfx/Rings';

import { placeOf } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';

/** Radius of the dish, where its light starts, metres. */
const DISH = 9;
/** Levels of the alarm at which the garrison acts, as in the mission. */
const STEPS = [0.34, 0.67, 1] as const;

interface Gaze {
  readonly direction: Vector3;
  power: number;
  /** 0 to 1: this dish has the ship in its light. */
  catches: number;
}

/**
 * Cones of light in which the radar dishes search. Pale gold at rest; the higher the alarm, the
 * brighter and more restless they get. Whoever is caught sees it at the ship at once.
 */
export class RadarGazes implements HazardView {
  /** Some cone is lit: rocks have to cut it off. */
  isActive = false;
  private readonly dishes: readonly RadarDish[];
  private readonly gazes = new WeakMap<RadarDish, Gaze>();
  private alarm = 0;
  private level = 0;
  /** Flares up at every step of the alarm and sinks again. */
  private outcry = 0;
  private seen = 0;

  constructor(private readonly context: HazardContext) {
    this.dishes = context.roster.of(RadarDish);
  }

  update(now: number, dt: number, blend: number): void {
    this.isActive = false;
    if (this.dishes.length === 0) return;
    const { world } = this.context;
    let net: SearchNet | null = null;
    for (const hazard of world.hazards) if (hazard instanceof SearchNet) net = hazard;
    const alarm = net?.alarm ?? 0;
    this.alarm = damp(this.alarm, alarm, 0.25, dt);
    const level = STEPS.filter((step) => alarm >= step).length;
    if (level > this.level) this.cryOut(level);
    this.level = level;
    this.outcry = damp(this.outcry, 0, 0.9, dt);
    const { player } = world;
    if (player) placeOf(player, blend, ship);
    const isSeen = net?.isSeen === true;
    this.seen = damp(this.seen, isSeen ? 1 : 0, isSeen ? 0.08 : 0.35, dt);
    Color3.LerpToRef(PALE, AMBER, clamp(this.alarm * 0.9, 0, 1), color);
    for (const dish of this.dishes) this.show(dish, isSeen, now, dt);
    if (player?.isAlive && this.seen > 0.02) this.showCaught(now);
  }

  private show(dish: RadarDish, isSeen: boolean, now: number, dt: number): void {
    const { volumes, kit } = this.context;
    let gaze = this.gazes.get(dish);
    if (!gaze) {
      gaze = { direction: dish.gaze.clone(), power: 0, catches: 0 };
      this.gazes.set(dish, gaze);
    }
    const isBlind = !dish.isAlive || dish.stunned > 0;
    gaze.power = damp(gaze.power, isBlind ? 0 : 1, isBlind ? 0.08 : 0.5, dt);
    if (gaze.power < 0.01) return;
    this.isActive = true;
    // Between two steps of the simulation the cone would stutter across the sky.
    Vector3.LerpToRef(gaze.direction, dish.gaze, 1 - Math.exp(-dt / 0.045), gaze.direction);
    gaze.direction.normalize();
    const catches = isSeen && isInGaze(dish, ship);
    gaze.catches = damp(gaze.catches, catches ? 1 : 0, catches ? 0.07 : 0.3, dt);
    const { alarm, outcry } = this;
    // Each step has a beat of its own, so the ear is not needed to tell them apart.
    const beat = 1 + 0.13 * this.level * Math.sin(now * (4 + 5 * this.level));
    const power = gaze.power * beat * (0.8 + 0.45 * alarm + 0.9 * outcry + 0.55 * gaze.catches);
    gaze.direction.scaleToRef(3, origin).addInPlace(dish.head);
    volumes.shafts.add(
      ShaftKind.Gaze,
      origin,
      gaze.direction,
      GAZE_RANGE,
      DISH,
      Math.tan(GAZE_ANGLE) * GAZE_RANGE + 6,
      color,
      power,
      clamp(alarm + gaze.catches * 0.4, 0, 1),
      dish.id * 0.37,
    );
    kit.frame.eye.subtractToRef(origin, toEye);
    const far = Math.max(1, toEye.length());
    const into = Math.max(0, Vector3.Dot(toEye, gaze.direction) / far);
    // Looking into the dish it glares, so nobody has to guess whether it looks this way.
    const glare = into ** 60;
    volumes.rings.flare(
      origin,
      12 + far * 0.012 + far * 0.07 * glare,
      color,
      power * (0.9 + 5 * glare),
    );
    volumes.rings.add(
      RingKind.Iris,
      origin,
      gaze.direction,
      DISH * 1.25,
      color,
      0.9 * power,
      0.05,
      0.6 + 0.4 * alarm,
      now * 0.6,
    );
    kit.lights.flash(now, origin, STILL, color, 2600 * power, 0.07);
    if (gaze.catches < 0.02) return;
    // The side of the hull that faces the dish is lit as by a floodlight.
    ship.subtractToRef(origin, toEye).normalize();
    toEye.scaleToRef(-26, at).addInPlace(ship);
    kit.lights.flash(now, at, STILL, color, 4200 * gaze.catches * beat, 0.07);
  }

  /** A broken circle that closes around the ship: caught, and still being watched. */
  private showCaught(now: number): void {
    const { volumes, kit } = this.context;
    kit.frame.eye.subtractToRef(ship, toEye).normalize();
    const power = this.seen * (0.5 + 0.16 * Math.sin(now * 13));
    const radius = 11.5 + 9 * (1 - this.seen);
    volumes.rings.add(RingKind.Dashes, ship, toEye, radius, color, power, 0.013, 0, now * 0.7);
  }

  /** The alarm has climbed a step: every dish flares, and the light runs through the place. */
  private cryOut(level: number): void {
    this.outcry = 0.5 + 0.35 * level;
    const { vfx, kit } = this.context;
    vfx.jolt({ exposure: 0.04 * level, aberration: 0.15 * level });
    for (const dish of this.dishes) {
      if (!dish.isAlive) continue;
      kit.lights.flash(vfx.birth, dish.head, STILL, AMBER, 60_000, 0.7);
      kit.distortion?.shock(vfx.birth, dish.head, STILL, 10, 170, 0.8, 0.35, 0.05);
    }
  }
}

/** Never near the red of the warnings, not even at full alarm. */
const PALE = new Color3(1, 0.8, 0.42);
const AMBER = new Color3(1, 0.7, 0.24);
const STILL = new Vector3();
const color = new Color3();
const ship = new Vector3();
const origin = new Vector3();
const toEye = new Vector3();
const at = new Vector3();
