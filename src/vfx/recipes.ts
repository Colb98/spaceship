import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { SurfaceKind } from '@/contracts/surfaces';

import { DebrisKind } from './Debris';
import type { EffectKit } from './EffectKit';
import { pathToRef } from './EffectKit';
import { FlipbookLayer } from './flipbooks';
import { GlowKind } from './Glows';
import { SURFACE_COLORS } from './palette';
import { travelled } from './Sparks';

/** Pieces that several effects share. All sizes in metres, all times in simulation seconds. */

export const WARM = new Color3(1, 0.62, 0.28);
const SOOT = new Color3(0.06, 0.057, 0.057);

/** Short flash of light with rays, a halo and a real light on everything around. */
export function flash(
  kit: EffectKit,
  birth: number,
  position: Vector3,
  drift: Vector3,
  size: number,
  color: Color3,
  power: number,
  life: number,
): void {
  const { spec } = kit.glows;
  spec.position.copyFrom(position);
  spec.drift.copyFrom(drift);
  spec.kind = GlowKind.Star;
  spec.life = life;
  spec.startSize = size * 0.75;
  spec.endSize = size;
  spec.fade = 2;
  spec.heatShare = 0;
  setScaled(spec.tint, color, power);
  kit.glows.emit(birth);
  spec.kind = GlowKind.Soft;
  spec.life = life * 2.2;
  spec.startSize = size * 0.9;
  spec.endSize = size * 1.25;
  spec.fade = 2.2;
  setScaled(spec.tint, color, power * 0.22);
  kit.glows.emit(birth);
}

export interface SparkFan {
  count: number;
  /** Main direction, unit length, and how far the sparks stray from it (0 to 2). */
  direction: Vector3;
  spread: number;
  slowest: number;
  fastest: number;
  shortest: number;
  longest: number;
  width: number;
  heat: number;
  drag: number;
  curl: number;
  tint: Color3;
  tintShare: number;
  /** Radius of the ball in which the sparks start. */
  scatter: number;
}

const FAN: SparkFan = {
  count: 10,
  direction: new Vector3(0, 1, 0),
  spread: 1,
  slowest: 5,
  fastest: 50,
  shortest: 0.15,
  longest: 0.6,
  width: 0.04,
  heat: 1,
  drag: 2.5,
  curl: 0.02,
  tint: Color3.White(),
  tintShare: 0,
  scatter: 0,
};

/** Many sparks at once. Fields that are left out keep sensible defaults. */
export function sparkFan(
  kit: EffectKit,
  birth: number,
  position: Vector3,
  drift: Vector3,
  options: Partial<SparkFan>,
): void {
  const fan = { ...FAN, ...options };
  const { rng, sparks } = kit;
  const { spec } = sparks;
  const count = kit.count(fan.count);
  for (let i = 0; i < count; i++) {
    kit.aroundToRef(fan.direction, fan.spread, way);
    spec.position.copyFrom(position);
    if (fan.scatter > 0) {
      kit.anyDirectionToRef(offset).scaleInPlace(fan.scatter * rng.next());
      spec.position.addInPlace(offset);
    }
    // Few are fast and thin, most are slower: that is what makes a fan look dense and sharp.
    const dice = rng.next();
    const quick = dice * dice;
    way.scaleToRef(fan.slowest + (fan.fastest - fan.slowest) * quick, spec.velocity);
    spec.drift.copyFrom(drift);
    spec.drag = fan.drag * rng.range(0.7, 1.4);
    spec.life = fan.shortest + (fan.longest - fan.shortest) * rng.next() ** 1.6;
    spec.width = fan.width * rng.range(0.55, 1.35) * (1.25 - 0.5 * quick);
    spec.heat = fan.heat * rng.range(0.72, 1.08);
    spec.curl = fan.curl * rng.range(0.3, 1.6);
    spec.tint.copyFrom(fan.tint);
    spec.tintShare = rng.next() < fan.tintShare ? 1 : 0;
    sparks.emit(birth);
  }
}

/** Sparks that burst again at the end of their flight, like grains of burning metal. */
export function burstingSparks(
  kit: EffectKit,
  birth: number,
  position: Vector3,
  drift: Vector3,
  direction: Vector3,
  spread: number,
  count: number,
  speed: number,
  width: number,
): void {
  const { rng, sparks } = kit;
  const { spec } = sparks;
  for (let i = 0; i < count; i++) {
    kit.aroundToRef(direction, spread, way);
    way.scaleInPlace(speed * rng.range(0.5, 1));
    const life = rng.range(0.16, 0.42);
    const drag = 1.6;
    spec.position.copyFrom(position);
    spec.velocity.copyFrom(way);
    spec.drift.copyFrom(drift);
    spec.drag = drag;
    spec.life = life;
    spec.width = width * 1.5;
    spec.heat = 1.05;
    // The place of the second burst is worked out here, so the path must not bend.
    spec.curl = 0;
    spec.tintShare = 0;
    sparks.emit(birth);
    pathToRef(position, way, drag, drift, life * 0.94, place);
    way.scaleToRef(0.22, offset);
    offset.addInPlace(drift);
    const children = rng.int(5, 9);
    for (let k = 0; k < children; k++) {
      kit.anyDirectionToRef(way).scaleInPlace(speed * rng.range(0.08, 0.34));
      spec.position.copyFrom(place);
      spec.velocity.copyFrom(way);
      spec.drift.copyFrom(offset);
      spec.drag = 3;
      spec.life = rng.range(0.12, 0.34);
      spec.width = width * 0.75;
      spec.heat = 0.95;
      sparks.emit(birth + life * 0.94);
    }
  }
}

/** Solid pieces flying apart. `trails` of them drag smoke and fire behind them. */
export function chunks(
  kit: EffectKit,
  birth: number,
  position: Vector3,
  drift: Vector3,
  options: {
    kind: DebrisKind;
    count: number;
    direction: Vector3;
    spread: number;
    speed: number;
    size: number;
    life: number;
    tint: Color3;
    heat: number;
    scatter?: number;
    trails?: number;
    isTrailBurning?: boolean;
    /** Metres from the start at which the smoke begins: inside of a fireball it would hide the fire. */
    trailFrom?: number;
  },
): void {
  const { rng } = kit;
  const debris = kit.debris[options.kind];
  const { spec } = debris;
  const count = kit.count(options.count);
  const trails = options.trails ? kit.count(options.trails) : 0;
  for (let i = 0; i < count; i++) {
    kit.aroundToRef(options.direction, options.spread, way);
    const hasTrail = i < trails;
    const share = rng.next();
    // Small pieces fly far, big ones tumble slowly. Those with trails are fairly big and fast.
    const size = options.size * (hasTrail ? rng.range(0.6, 0.95) : 0.18 + 0.82 * share ** 2.2);
    const speed = options.speed * (hasTrail ? rng.range(0.75, 1.15) : rng.range(0.25, 1.1));
    const drag = hasTrail ? 0.7 : 0.35;
    const life = options.life * rng.range(0.6, 1.1);
    spec.position.copyFrom(position);
    if (options.scatter) {
      way.scaleToRef(options.scatter * rng.next(), offset);
      spec.position.addInPlace(offset);
    }
    way.scaleToRef(speed, spec.velocity);
    spec.drift.copyFrom(drift);
    spec.drag = drag;
    spec.life = life;
    if (options.kind === DebrisKind.Metal) {
      // Plates, beams and lumps from one shape.
      const form = rng.next();
      if (form < 0.5) spec.size.set(1, rng.range(0.1, 0.2), rng.range(0.55, 1.1));
      else if (form < 0.78) spec.size.set(0.22, 0.2, rng.range(1.1, 1.7));
      else spec.size.set(0.55, 0.5, 0.75);
    } else {
      spec.size.set(rng.range(0.6, 1), rng.range(0.6, 1.1), rng.range(0.6, 1));
    }
    spec.size.scaleInPlace(size);
    kit.anyDirectionToRef(spec.spinAxis);
    spec.spinRate = rng.range(2, 9) / (1 + size * 0.6);
    const shade = rng.range(0.7, 1.25);
    spec.tint.set(options.tint.r * shade, options.tint.g * shade, options.tint.b * shade);
    spec.heat = options.heat * rng.range(0.6, 1.1);
    debris.emit(birth);
    if (hasTrail) {
      smokeTrail(
        kit,
        birth,
        spec.position,
        spec.velocity,
        drag,
        drift,
        size,
        Math.min(life, 1.5),
        options.isTrailBurning ?? true,
        options.trailFrom ?? 0,
      );
    }
  }
}

/** Puffs along the whole future path of a flying piece, each born when the piece gets there. */
function smokeTrail(
  kit: EffectKit,
  birth: number,
  start: Vector3,
  velocity: Vector3,
  drag: number,
  drift: Vector3,
  size: number,
  seconds: number,
  isBurning: boolean,
  from: number,
): void {
  const { rng, puffs } = kit;
  const { spec } = puffs;
  const speed = velocity.length();
  // Never thinned out by the quality level: a trail with gaps is a row of dots.
  const count = Math.round(Math.min(30, Math.max(12, (speed * seconds) / (size * 1.5 + 0.5))));
  for (let i = 0; i < count; i++) {
    const x = (i + 0.4) / count;
    // Denser at the start, where the piece is fast.
    const age = seconds * x ** 1.35;
    if (speed * travelled(age, drag) < from) continue;
    pathToRef(start, velocity, drag, drift, age, place);
    const isFire = isBurning && x < 0.6;
    const left = 1 - 0.55 * x;
    spec.layer = rng.next() < 0.5 ? FlipbookLayer.FireballA : FlipbookLayer.FireballB;
    spec.from = isFire ? rng.range(0.08, 0.2) : 0.45;
    spec.to = isFire ? 0.75 : 0.95;
    spec.position.copyFrom(place);
    velocity.scaleToRef(0.1, spec.velocity);
    spec.drift.copyFrom(drift);
    spec.drag = 2.5;
    spec.life = rng.range(0.55, 0.95) * (0.7 + 0.25 * size);
    spec.startSize = size * 2.2 * left;
    spec.endSize = size * rng.range(4, 6) * left;
    spec.angle = rng.range(0, Math.PI * 2);
    spec.spin = rng.range(-1.2, 1.2);
    spec.isMirrored = rng.next() < 0.5;
    spec.tint.copyFrom(SOOT);
    spec.opacity = 0.62 * left;
    spec.heat = isFire ? 1.2 * (1 - x) + 0.25 : 0;
    spec.cooling = 1.1;
    spec.power = 7;
    spec.erosion = 0.9;
    puffs.emit(birth + age);
  }
}

/** Dust, mist or spores thrown up by a hit or a breaking rock. */
export function dust(
  kit: EffectKit,
  birth: number,
  position: Vector3,
  drift: Vector3,
  options: {
    count: number;
    direction: Vector3;
    spread: number;
    speed: number;
    size: number;
    life: number;
    tint: Color3;
    opacity: number;
    scatter: number;
  },
): void {
  const { rng, puffs } = kit;
  const { spec } = puffs;
  const count = kit.count(options.count);
  for (let i = 0; i < count; i++) {
    kit.aroundToRef(options.direction, options.spread, way);
    way.scaleToRef(options.scatter * rng.next(), offset);
    spec.position.copyFrom(position).addInPlace(offset);
    way.scaleToRef(options.speed * rng.range(0.4, 1), spec.velocity);
    spec.layer = FlipbookLayer.SmokeA;
    spec.from = rng.range(0.02, 0.2);
    spec.to = rng.range(0.7, 1);
    spec.drift.copyFrom(drift);
    spec.drag = 2.6;
    spec.life = options.life * rng.range(0.7, 1.25);
    spec.startSize = options.size * rng.range(0.4, 0.7);
    spec.endSize = options.size * rng.range(0.9, 1.35);
    spec.angle = rng.range(0, Math.PI * 2);
    spec.spin = rng.range(-0.5, 0.5);
    spec.isMirrored = rng.next() < 0.5;
    const shade = rng.range(0.8, 1.15);
    spec.tint.set(options.tint.r * shade, options.tint.g * shade, options.tint.b * shade);
    spec.opacity = options.opacity;
    spec.heat = 0;
    spec.power = 0;
    spec.erosion = 0.9;
    puffs.emit(birth);
  }
}

export function debrisKindOf(surface: SurfaceKind): DebrisKind {
  switch (surface) {
    case 'rock':
    case 'planet':
      return DebrisKind.Rock;
    case 'ice':
      return DebrisKind.Ice;
    case 'crystal':
      return DebrisKind.Crystal;
    case 'flesh':
      return DebrisKind.Flesh;
    default:
      return DebrisKind.Metal;
  }
}

export function surfaceColor(surface: SurfaceKind): Color3 {
  return SURFACE_COLORS[surface];
}

export function setScaled(out: Color3, color: Color3, factor: number): void {
  out.set(color.r * factor, color.g * factor, color.b * factor);
}

const way = new Vector3();
const offset = new Vector3();
const place = new Vector3();
