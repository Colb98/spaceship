import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { BLAST_RADIUS, REACTORS, TRENCH } from '@/gameplay/enemies/Bastion';
import type { Bastion } from '@/gameplay/enemies/Bastion';
import { rotateToRef } from '@/gameplay/mathUtils';
import { DebrisKind } from '@/vfx/Debris';
import { emitExplosion } from '@/vfx/explosions';
import { FlipbookLayer } from '@/vfx/flipbooks';
import { GlowKind } from '@/vfx/Glows';
import { SURFACE_COLORS } from '@/vfx/palette';
import { chunks, flash, setScaled, sparkFan } from '@/vfx/recipes';
import { ShellKind } from '@/vfx/Shells';

import type { HazardContext } from './HazardContext';
import type { Pulses } from './Pulses';

/** Seconds after which the fire hides the hull, so that it may go. */
export const HULL_SECONDS = 0.34;
/** Seconds in which the explosions run from the middle to both ends of the fortress. */
const RUN_SECONDS = 1.15;
const BLASTS = 15;

/**
 * The end of a fortress of nine hundred metres. One ball of fire of that size would be a flat
 * picture on a card, so it is told in steps: the reactors break through, explosions run to both
 * ends, the hull is gone, a wall of light fills the ball that was announced, and what is left
 * burns for a long time.
 */
export function fellFortress(context: HazardContext, pulses: Pulses, fort: Bastion): void {
  const { kit, vfx } = context;
  const { birth } = vfx;
  const { rng } = kit;
  const middle = fort.toWorld(new Vector3(0, TRENCH.height / 2, 0));
  const up = rotateToRef(UP, fort.rotation, new Vector3());

  vfx.jolt({ shake: 1, aberration: 1.6, exposure: 0.5, rush: 0.7 });
  // The reactors first: three flashes that cut the hull into pieces.
  for (const { z } of REACTORS) {
    const place = fort.toWorld(new Vector3(0, 40, z));
    flash(kit, birth, place, STILL, 300, CORE, 8, 0.24);
    kit.lights.flash(birth, place, STILL, CORE, 9_000_000, 2.4, 0.2);
    sparkFan(kit, birth, place, STILL, {
      count: 220,
      direction: up,
      spread: 0.55,
      slowest: 160,
      fastest: 1100,
      shortest: 0.8,
      longest: 2.6,
      width: 1.3,
      heat: 1.2,
      drag: 0.9,
      scatter: 30,
    });
  }
  glow(context, birth, middle, GlowKind.Soft, 2.6, 900, 1500, 1.7, 0.45);
  glow(context, birth + 0.6, middle, GlowKind.Soft, 8, 700, 1500, 1.3, 0.22);
  glow(context, birth, middle, GlowKind.Streak, 1.4, 1400, 2600, 1.6, 2);
  // The hull, from the middle to the ends. Each blast is a full explosion of its own.
  for (let i = 0; i < BLASTS; i++) {
    const x = i / (BLASTS - 1);
    const side = i % 2 === 0 ? 1 : -1;
    const z = side * x * TRENCH.halfLength * 0.98;
    const place = fort.toWorld(
      new Vector3(rng.range(-120, 120), rng.range(-40, 100), z + rng.range(-30, 30)),
    );
    const size = rng.range(52, 78) * (1.25 - 0.45 * x);
    emitExplosion(kit, {
      birth: birth + x ** 0.8 * RUN_SECONDS + rng.next() * 0.08,
      position: place,
      velocity: STILL,
      size,
      surface: 'metal',
      // Only every third one throws wreckage: there is only so much room for debris.
      richness: i % 3 === 0 ? 0.75 : 0.5,
    });
  }
  // The wall of light that was announced: it fills the red ball to its border and no further.
  pulses.add(ShellKind.Skin, middle, null, CORE, 1.7, 120, BLAST_RADIUS, 2.4);
  pulses.add(ShellKind.Discharge, middle, null, FIRE, 1.1, 60, BLAST_RADIUS * 0.72, 1.1);
  kit.distortion?.shock(birth, middle, STILL, 90, BLAST_RADIUS * 1.02, 1.5, 1.5, 0.05);
  kit.distortion?.shock(birth + 0.5, middle, STILL, 60, BLAST_RADIUS * 0.8, 1.6, 1, 0.08);

  throwHull(context, fort, middle, birth + HULL_SECONDS * 0.7);
  leaveEmbers(context, fort, birth);
  vfx.later(HULL_SECONDS, () => {
    vfx.burstHull(fort.id);
    vfx.jolt({ shake: 0.8, aberration: 0.9, exposure: 0.3 });
  });
  vfx.later(RUN_SECONDS + 0.35, () => {
    // Something deep inside goes last.
    flash(kit, vfx.birth, middle, STILL, 700, CORE, 8, 0.4);
    kit.lights.flash(vfx.birth, middle, STILL, CORE, 6_000_000, 2, 0.2);
    emitExplosion(kit, {
      birth: vfx.birth,
      position: middle,
      velocity: STILL,
      size: 120,
      surface: 'metal',
      richness: 0.8,
    });
    vfx.jolt({ shake: 0.6, exposure: 0.2 });
  });
  // What is left keeps bursting for a while, deeper and deeper in the smoke.
  for (let i = 0; i < 9; i++) {
    const local = new Vector3(
      rng.range(-170, 170),
      rng.range(-60, 120),
      rng.range(-1, 1) * TRENCH.halfLength,
    );
    vfx.later(2.1 + i * 0.42 + rng.range(0, 0.25), () => {
      emitExplosion(kit, {
        birth: vfx.birth,
        position: fort.toWorld(local),
        velocity: STILL,
        size: rng.range(20, 42) * (1 - i * 0.05),
        surface: 'metal',
        richness: 0.5,
      });
    });
  }
}

/** Slabs of the hull as large as ships, that turn slowly and drag smoke behind them. */
function throwHull({ kit }: HazardContext, fort: Bastion, middle: Vector3, birth: number): void {
  const { rng } = kit;
  for (let i = 0; i < 9; i++) {
    const z = ((i + 0.5) / 9 - 0.5) * 2 * TRENCH.halfLength;
    const place = fort.toWorld(new Vector3(rng.range(-150, 150), rng.range(-40, 100), z));
    const away = place.subtract(middle).normalize();
    chunks(kit, birth + Math.abs(z / TRENCH.halfLength) * 0.5, place, STILL, {
      kind: DebrisKind.Metal,
      count: 13,
      direction: away,
      spread: 1.1,
      speed: 130,
      size: 30,
      life: 9,
      tint: SURFACE_COLORS.metal,
      heat: 1,
      scatter: 60,
      trails: 1,
      trailFrom: 70,
    });
  }
}

/** Smoke that glows from within, and embers that drift where the fortress was. */
function leaveEmbers({ kit }: HazardContext, fort: Bastion, birth: number): void {
  const { rng, puffs } = kit;
  const { spec } = puffs;
  const count = kit.count(58);
  for (let i = 0; i < count; i++) {
    const z = rng.range(-1, 1);
    const place = fort.toWorld(
      new Vector3(rng.range(-190, 190), rng.range(-90, 150), z * TRENCH.halfLength),
    );
    spec.position.copyFrom(place);
    kit.anyDirectionToRef(spec.velocity).scaleInPlace(rng.range(8, 42));
    spec.drift.setAll(0);
    spec.layer = i % 2 === 0 ? FlipbookLayer.FireballA : FlipbookLayer.FireballB;
    spec.from = 0.25;
    spec.to = 1;
    spec.drag = 0.5;
    spec.life = rng.range(4.5, 8.5);
    spec.startSize = rng.range(90, 130);
    spec.endSize = rng.range(170, 260);
    spec.angle = rng.range(0, Math.PI * 2);
    spec.spin = rng.range(-0.06, 0.06);
    spec.isMirrored = rng.next() < 0.5;
    spec.tint.set(0.05, 0.044, 0.044);
    spec.opacity = 0.42;
    spec.heat = 1.05;
    spec.cooling = 0.3;
    spec.power = 7;
    spec.erosion = 1;
    puffs.emit(birth + 0.8 + Math.abs(z) * 0.7 + rng.next() * 0.5);
  }
  for (let i = 0; i < 5; i++) {
    const place = fort.toWorld(new Vector3(0, 40, ((i + 0.5) / 5 - 0.5) * 840));
    sparkFan(kit, birth + 0.6 + i * 0.12, place, STILL, {
      count: 150,
      direction: UP,
      spread: 40,
      slowest: 10,
      fastest: 150,
      shortest: 3,
      longest: 8,
      width: 0.9,
      heat: 0.8,
      drag: 0.4,
      curl: 0.2,
      scatter: 170,
    });
  }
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
  setScaled(spec.tint, CORE, power);
  kit.glows.emit(birth);
}

const UP = new Vector3(0, 1, 0);
const STILL = new Vector3();
const CORE = new Color3(1, 0.78, 0.46);
const FIRE = new Color3(1, 0.56, 0.2);
