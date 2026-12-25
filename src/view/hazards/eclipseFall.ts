import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Eclipse } from '@/gameplay/enemies/Eclipse';
import { EclipseHulk } from '@/gameplay/enemies/EclipseHulk';
import { rotateToRef, smoothstep } from '@/gameplay/mathUtils';
import { decayOf, HULK_TIMES } from '@/view/rigs/crown';
import { DebrisKind } from '@/vfx/Debris';
import { emitExplosion } from '@/vfx/explosions';
import { FlipbookLayer } from '@/vfx/flipbooks';
import { GlowKind } from '@/vfx/Glows';
import { chunks, flash, setScaled, sparkFan } from '@/vfx/recipes';
import { RingKind } from '@/vfx/Rings';

import type { Corona } from './Corona';
import { Emission, placeOf, turnOf } from './HazardContext';
import type { HazardContext } from './HazardContext';

const HEART = new Vector3(0, 0, -58);
/** The wave that leaves her at the end: seconds, and how far it gets. */
const WAVE = { life: 2.8, to: 1900 } as const;
/** Moment of the last burst, a breath after all light has gone out. */
const BURST_AT = HULK_TIMES.dark + 0.16;
/** Particles of a wreck whose time stands still would stay for hours: longest life, seconds. */
const LONGEST = 70;

/** Places on the wreck that burn, and how large the fire is. */
const FIRES: readonly (readonly [place: Vector3, size: number])[] = [
  [new Vector3(0, 0, -40), 30],
  [new Vector3(60, 84, 30), 17],
  [new Vector3(-96, 28, 34), 15],
  [new Vector3(30, -112, 32), 18],
  [new Vector3(-52, -58, -196), 20],
  [new Vector3(66, 40, -214), 15],
  [new Vector3(6, 20, -318), 19],
  [new Vector3(-24, 0, -396), 13],
];
/** Where light pours out of the disc as it cracks: direction, and place on the face. */
const CRACKS: readonly (readonly [place: Vector3, way: Vector3])[] = [
  [new Vector3(20, 60, 60), new Vector3(0.2, 0.55, 1)],
  [new Vector3(70, -10, 60), new Vector3(0.75, -0.1, 0.8)],
  [new Vector3(-55, 25, 60), new Vector3(-0.6, 0.3, 0.9)],
  [new Vector3(-20, -70, 60), new Vector3(-0.2, -0.8, 0.8)],
  [new Vector3(10, 0, -60), new Vector3(0.9, 0.5, -0.25)],
  [new Vector3(-10, 0, -60), new Vector3(-0.85, -0.45, -0.3)],
  [new Vector3(-70, -50, 60), new Vector3(-0.8, -0.65, 0.7)],
  [new Vector3(50, -90, 60), new Vector3(0.35, -0.9, 0.55)],
];

/** From here on dust and light fall behind her as she falls. */
interface End {
  readonly position: Vector3;
  readonly rotation: Quaternion;
  readonly velocity: Vector3;
  readonly birth: number;
  readonly litAt: number;
  hasBurst: boolean;
}

/**
 * The end of Eclipse. Her corona flares up once more, the disc cracks and light bursts through it;
 * then all of it falls back into her heart, and for a moment there is nothing. The wreck that is
 * thrown out of that moment falls towards the hole. Its fires burn ever slower, because time does.
 */
export class EclipseFall {
  private end: End | null = null;
  private readonly hulks: readonly EclipseHulk[];
  private readonly fire = new Emission();
  private readonly grit = new Emission();

  constructor(
    private readonly context: HazardContext,
    private readonly corona: Corona | null,
  ) {
    this.hulks = context.roster.of(EclipseHulk);
  }

  begin(lady: Eclipse, litAt: number): void {
    const { vfx, kit } = this.context;
    const { birth } = vfx;
    this.end = {
      position: lady.position.clone(),
      rotation: lady.rotation.clone(),
      velocity: lady.velocity.clone(),
      birth,
      litAt,
      hasBurst: false,
    };
    place.copyFrom(lady.position);
    turn.copyFrom(lady.rotation);
    const heart = toWorld(HEART, new Vector3());
    flash(kit, birth, heart, lady.velocity, 420, PEARL, 7, 0.7);
    glow(this.context, birth, heart, GlowKind.Soft, 1.4, 500, 900, 1.3, 0.8);
    kit.lights.flash(birth, heart, lady.velocity, PEARL, 900_000, 1.6);
    kit.distortion?.shock(birth, heart, lady.velocity, 40, 700, 1.1, 1.2, 0.06);
    vfx.jolt({ shake: 0.8, aberration: 1, exposure: 0.22 });
    // The flash covers the change from the ship to the wreck. A little too late rather than too
    // early: for a moment there may be both, but never neither.
    vfx.later(HULK_TIMES.shows + 0.04, () => {
      vfx.burstHull(lady.id);
      flash(kit, vfx.birth, heart, lady.velocity, 360, PEARL, 7, 0.4);
    });
    const { rng } = kit;
    for (let i = 0; i < 9; i++) {
      const spot = new Vector3(rng.range(-120, 120), rng.range(-120, 120), rng.range(-380, 50));
      vfx.later(0.12 + i * 0.12, () => {
        emitExplosion(kit, {
          birth: vfx.birth,
          position: toWorld(spot, new Vector3()),
          velocity: lady.velocity,
          size: rng.range(14, 26),
          surface: 'metal',
          richness: 0.5,
        });
      });
    }
  }

  /** Returns false once there is nothing left of her. */
  update(now: number, dt: number, blend: number): boolean {
    const [hulk] = this.hulks;
    if (hulk) {
      placeOf(hulk, blend, place);
      turnOf(hulk, blend, turn);
    } else if (this.end) {
      place.copyFrom(this.end.position);
      turn.copyFrom(this.end.rotation);
    } else return false;
    if (this.end) this.showEnd(this.end, now);
    if (hulk) this.burnOn(hulk, now, dt);
    return this.end !== null || hulk !== undefined;
  }

  // ---------------------------------------------------------------------------- the end

  private showEnd(end: End, now: number): void {
    const { volumes, kit } = this.context;
    const age = now - end.birth;
    const blaze =
      smoothstep(0.1, HULK_TIMES.blaze, age) *
      (1 - smoothstep(HULK_TIMES.blaze, HULK_TIMES.dark, age));
    const swallowed = smoothstep(HULK_TIMES.blaze - 0.12, HULK_TIMES.dark, age);
    rotateToRef(Vector3.LeftHandedForwardReadOnly, turn, front);
    toWorld(HEART, at);
    if (this.corona) {
      const { state } = this.corona;
      state.center.copyFrom(place);
      state.turn.copyFrom(turn);
      state.litAt = end.litAt;
      state.lit = 1;
      state.inflow = 0;
      state.thrust = 0;
      state.burn = 1 - swallowed;
      state.drink = swallowed;
      state.flare = 1.9 * (1 - Math.exp(-age / 0.12)) * (1 - swallowed);
      state.clock += 0.05 - 0.2 * swallowed;
      state.heart = (1.4 + 2.2 * blaze) * (1 - swallowed);
      state.clearRays();
      for (const [i, [spot, way]] of CRACKS.entries()) {
        const late = smoothstep(i * 0.1, i * 0.1 + 0.3, blaze);
        // Blades of light, as many widths as there are cracks: no two of them alike.
        const wide = 26 + 46 * ((i * 0.618) % 1);
        state.addRay(spot, ray.copyFrom(way).normalize(), 1300, wide, 4.2 * late);
      }
      this.corona.update();
    }
    if (blaze > 0.02) {
      volumes.rings.flare(at, 420 * blaze + 80, PEARL, 2.4 * blaze);
      kit.lights.flash(now, at, end.velocity, PEARL, 260_000 * blaze, 0.07, 0.3);
    }
    // Everything that shone runs back into the heart.
    const pull = smoothstep(HULK_TIMES.blaze - 0.1, HULK_TIMES.dark - 0.05, age);
    if (pull > 0.01 && pull < 1) {
      kit.frame.eye.subtractToRef(at, ray).normalize();
      volumes.rings.add(RingKind.Line, at, ray, 620 * (1 - pull) ** 1.6 + 8, PEARL, 1.3, 0.05);
    }
    if (age >= BURST_AT && !end.hasBurst) {
      end.hasBurst = true;
      this.burst(end);
    }
    const x = (age - BURST_AT) / WAVE.life;
    if (x > 0 && x < 1) {
      // A ring in the plane of the disc, like the one a star leaves when it goes out.
      const reach = 60 + WAVE.to * (1 - (1 - x) ** 2.4);
      const power = (1 - x) ** 1.7;
      volumes.rings.add(RingKind.Line, at, front, reach, PEARL, 3.4 * power, 0.012 + 0.02 * x);
      volumes.rings.add(RingKind.Line, at, front, reach * 0.88, GOLD, 1.5 * power, 0.03);
      volumes.rings.flare(at, 700 * (1 - x) + 60, GOLD, 1.8 * (1 - x) ** 3);
    }
    if (x >= 1) {
      this.end = null;
      this.corona?.hide();
    }
  }

  /** Out of the dark comes one white wave, and with it whatever held her together. */
  private burst({ velocity }: End): void {
    const { vfx, kit } = this.context;
    const { birth } = vfx;
    const { rng } = kit;
    const heart = at.clone();
    flash(kit, birth, heart, velocity, 900, PEARL, 9, 0.55);
    glow(this.context, birth, heart, GlowKind.Streak, 1.8, 1600, 3200, 1.6, 2.4);
    glow(this.context, birth, heart, GlowKind.Soft, 3.2, 700, 1500, 1.8, 0.3);
    kit.lights.flash(birth, heart, velocity, PEARL, 7_000_000, 2.2, 0.1);
    kit.distortion?.shock(birth, heart, velocity, 60, 1900, 2.2, 1.6, 0.05);
    kit.distortion?.shock(birth + 0.35, heart, velocity, 40, 900, 1.4, 1, 0.09);
    vfx.jolt({ shake: 1, aberration: 1.5, exposure: 0.42, rush: 0.8 });
    sparkFan(kit, birth, heart, velocity, {
      count: 900,
      direction: front,
      spread: 40,
      slowest: 60,
      fastest: 1300,
      shortest: 1,
      longest: 4.5,
      width: 1.1,
      heat: 1.2,
      drag: 0.8,
      scatter: 60,
    });
    for (let i = 0; i < 7; i++) {
      const angle = (i / 7) * Math.PI * 2;
      const spot = new Vector3(Math.sin(angle) * 120, Math.cos(angle) * 120, rng.range(-210, 40));
      const position = toWorld(spot, new Vector3());
      emitExplosion(kit, {
        birth: birth + rng.range(0, 0.5),
        position,
        velocity,
        size: rng.range(34, 58),
        surface: 'metal',
        richness: i % 3 === 0 ? 0.7 : 0.45,
      });
      position.subtractToRef(heart, ray).normalize();
      chunks(kit, birth + 0.05 * i, position, velocity, {
        kind: DebrisKind.Metal,
        count: 13,
        direction: ray,
        spread: 1,
        speed: 105,
        size: 14,
        life: 12,
        tint: i % 2 === 0 ? GILT : LACQUER,
        heat: 1,
        scatter: 50,
        trails: 2,
        trailFrom: 34,
      });
    }
  }

  // ---------------------------------------------------------------------------- the fall

  /** Fires of a ship whose time runs down: the same flames, only slower and slower. */
  private burnOn(hulk: EclipseHulk, now: number, dt: number): void {
    const { pace, velocity } = hulk;
    const { age } = decayOf(hulk);
    if (age < BURST_AT) return;
    const { volumes, kit } = this.context;
    const { rng, puffs, sparks } = kit;
    // The dying light of a heart that has collapsed: a dull ember, redshifted to amber.
    toWorld(HEART, at);
    const breath = 0.75 + 0.25 * Math.sin(age * 1.9);
    Color3.LerpToRef(EMBER, GOLD, pace, color);
    volumes.rings.flare(at, 120, color, 0.55 * breath);
    kit.lights.flash(now, at, velocity, color, 13_000 * breath, 0.07);
    for (const [i, [spot, size]] of FIRES.entries()) {
      toWorld(spot, at);
      const lick = 0.6 + 0.4 * Math.sin(age * (7 + i) + i * 2.1) * Math.sin(age * 4.3 + i);
      volumes.rings.flare(at, size * 3, color, 0.75 * lick);
    }
    const life = (seconds: number): number => Math.min(LONGEST, seconds / pace);
    for (let k = this.fire.due(84 * pace, dt); k > 0; k--) {
      const fire = FIRES[rng.int(0, FIRES.length - 1)];
      if (!fire) continue;
      const [spot, size] = fire;
      const isFlame = rng.next() < 0.66;
      const { spec } = puffs;
      kit.anyDirectionToRef(goal).scaleInPlace(size * 0.5);
      toWorld(spot, spec.position).addInPlace(goal);
      // Smoke stays behind: up and away from the hole.
      spot.scaleToRef(1 / Math.max(spot.length(), 1), ray);
      rotateToRef(ray, turn, spec.velocity).scaleInPlace(rng.range(8, 26) * pace);
      spec.drift.copyFrom(velocity).scaleInPlace(isFlame ? 1 : 0.55);
      spec.layer = isFlame
        ? rng.next() < 0.5
          ? FlipbookLayer.FireballA
          : FlipbookLayer.FireballB
        : FlipbookLayer.SmokeA;
      spec.from = isFlame ? 0.02 : 0.15;
      spec.to = 0.95;
      spec.drag = 0.7 * pace;
      spec.life = life(isFlame ? rng.range(0.9, 1.9) : rng.range(3, 5.5));
      spec.startSize = size * rng.range(0.6, 0.95);
      spec.endSize = size * (isFlame ? rng.range(1.6, 2.6) : rng.range(2.4, 4));
      spec.angle = rng.range(0, Math.PI * 2);
      spec.spin = rng.range(-0.4, 0.4) * pace;
      spec.isMirrored = rng.next() < 0.5;
      spec.tint.set(0.055, 0.05, 0.048);
      spec.opacity = isFlame ? 0.85 : 0.42;
      spec.heat = isFlame ? 1.15 : 0.2;
      spec.cooling = 0.3;
      spec.power = 11;
      spec.erosion = 0.95;
      puffs.emit(now);
    }
    for (let k = this.grit.due(90 * pace, dt); k > 0; k--) {
      const fire = FIRES[rng.int(0, FIRES.length - 1)];
      if (!fire) continue;
      const { spec } = sparks;
      toWorld(fire[0], spec.position);
      kit.anyDirectionToRef(goal).scaleInPlace(fire[1] * 0.6);
      spec.position.addInPlace(goal);
      kit.anyDirectionToRef(spec.velocity).scaleInPlace(rng.range(6, 60) * pace);
      spec.drift.copyFrom(velocity);
      spec.drag = 0.5 * pace;
      spec.life = life(rng.range(0.8, 3.2));
      spec.width = 0.4;
      spec.heat = 0.95;
      spec.curl = 0.05;
      spec.tintShare = 0;
      sparks.emit(now);
    }
  }
}

function toWorld(local: Vector3, out: Vector3): Vector3 {
  return rotateToRef(local, turn, out).addInPlace(place);
}

function glow(
  { kit }: HazardContext,
  birth: number,
  position: Vector3,
  kind: GlowKind,
  life: number,
  from: number,
  to: number,
  fade: number,
  power: number,
): void {
  const { spec } = kit.glows;
  spec.kind = kind;
  spec.position.copyFrom(position);
  spec.drift.setAll(0);
  spec.life = life;
  spec.startSize = from;
  spec.endSize = to;
  spec.fade = fade;
  spec.heatShare = 0;
  setScaled(spec.tint, PEARL, power);
  kit.glows.emit(birth);
}

const PEARL = new Color3(1, 0.9, 0.74);
const GOLD = new Color3(1, 0.74, 0.4);
/** Light that has lost its strength on the way up. Amber: red is kept for warnings. */
const EMBER = new Color3(1, 0.5, 0.14);
const GILT = new Color3(0.62, 0.4, 0.15);
const LACQUER = new Color3(0.05, 0.048, 0.052);
const color = new Color3();
const place = new Vector3();
const turn = new Quaternion();
const front = new Vector3();
const at = new Vector3();
const goal = new Vector3();
const ray = new Vector3();
