import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import { PartState } from '@/contracts/parts';
import type { Telegraph } from '@/contracts/telegraph';
import { BurningTank } from '@/gameplay/AdriftShip';
import { CLAMP_IDS, CrownAnchor } from '@/gameplay/enemies/CrownAnchor';
import { Eclipse } from '@/gameplay/enemies/Eclipse';
import { rotateToRef } from '@/gameplay/mathUtils';
import { gripOf, heatOf } from '@/view/rigs/crown';
import { DebrisKind } from '@/vfx/Debris';
import { emitExplosion } from '@/vfx/explosions';
import { FlipbookLayer } from '@/vfx/flipbooks';
import { GlowKind } from '@/vfx/Glows';
import { chunks, flash, setScaled, sparkFan } from '@/vfx/recipes';
import { RingKind } from '@/vfx/Rings';
import { ShellKind } from '@/vfx/Shells';

import { Emission, placeOf, turnOf } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';
import type { Pulses } from './Pulses';

const RING_RADIUS = 125;
/** The glowing palms reach in from the ring by this much. */
const PALM_RADIUS = 114.8;
/** Border of the well that the hands hold. */
const WELL_RADIUS = 44;
/** Radius of a well of Eclipse as it falls in on itself, as in the simulation. */
const SEED_BURST_RADIUS = 235;
/** Torn seams of the tank: place and way out, see art/scripts/burning_tank.py. */
const SEAMS: readonly Vector3[] = [
  new Vector3(6.6, 9.7, 4.8),
  new Vector3(7.7, 6.7, 7.4),
  new Vector3(-5.4, 9.7, -6),
  new Vector3(-8.4, 6.3, -7),
];

interface TankFire {
  readonly flames: Emission;
  readonly sparks: Emission;
  clock: number;
}

/**
 * Machines of the Null Crown besides Eclipse: the anchors, whose hands glow and strain at the well
 * they hold, the waves that run out of a well that is let go, and the tank that burns towards its end.
 */
export class CrownMachines implements HazardView {
  private readonly anchors: readonly CrownAnchor[];
  private readonly tanks: readonly BurningTank[];
  private readonly fires = new WeakMap<BurningTank, TankFire>();
  private readonly unsubscribe: () => void;

  constructor(
    private readonly context: HazardContext,
    private readonly pulses: Pulses,
  ) {
    const { roster, world } = context;
    this.anchors = roster.of(CrownAnchor);
    this.tanks = roster.of(BurningTank);
    this.unsubscribe = world.events.on('partChanged', ({ entityId, part, state }) => {
      const index = CLAMP_IDS.findIndex((id) => id === part);
      if (index < 0 || state !== PartState.Broken) return;
      const anchor = this.anchors.find(({ id }) => id === entityId);
      if (anchor) this.tearHand(anchor, index);
    });
  }

  update(now: number, dt: number, blend: number): void {
    for (const anchor of this.anchors) if (anchor.isAlive) this.showAnchor(anchor, now, dt, blend);
    for (const tank of this.tanks) if (tank.isAlive) this.burnTank(tank, now, dt, blend);
  }

  dispose(): void {
    this.unsubscribe();
  }

  /** Knots of gravity burn nothing: what runs out of them is a wave in space itself. */
  claims({ shape, ownerId }: Telegraph): boolean {
    if (shape.kind !== 'sphere') return false;
    const owner = this.context.world.entity(ownerId);
    const isWell = owner instanceof Eclipse && shape.radius === SEED_BURST_RADIUS;
    if (!isWell && !(owner instanceof CrownAnchor)) return false;
    const isEnd = owner instanceof CrownAnchor && owner.isCollapsing;
    this.ripple(shape.center, shape.radius, isEnd ? 1 : 0.6);
    return true;
  }

  /** A tank under pressure does not burn from place to place first. It is there, and then it is not. */
  shatters({ entityId, position, velocity }: GameEvents['explosion']): boolean {
    const { world, vfx, kit } = this.context;
    if (!(world.entity(entityId) instanceof BurningTank)) return false;
    const { birth } = vfx;
    vfx.burstHull(entityId);
    flash(kit, birth, position, velocity, 85, PEARL, 8, 0.22);
    kit.lights.flash(birth, position, velocity, FIRE, 60_000, 0.9);
    emitExplosion(kit, { birth, position, velocity, size: 17, surface: 'metal' });
    chunks(kit, birth, position, velocity, {
      kind: DebrisKind.Metal,
      count: 16,
      direction: UP,
      spread: 40,
      speed: 85,
      size: 3.4,
      life: 5,
      tint: SIGNAL_YELLOW,
      heat: 1,
      scatter: 6,
      trails: 6,
      trailFrom: 8,
    });
    vfx.feelBlast(position, 32, 1);
    return true;
  }

  private ripple(center: Vector3, radius: number, force: number): void {
    const { vfx, kit } = this.context;
    const { birth } = vfx;
    flash(kit, birth, center, STILL, radius * 0.55, PEARL, 5 + 3 * force, 0.3);
    kit.lights.flash(birth, center, STILL, GOLD, 5 * radius * radius, 1);
    // Three waves, one after the other, and none of them further than was announced.
    for (let i = 0; i < 3; i++) {
      const late = birth + i * 0.13;
      kit.distortion?.shock(late, center, STILL, radius * 0.1, radius * 1.04, 0.75, 1.5 - i * 0.35);
      const { spec } = kit.glows;
      spec.kind = GlowKind.Shell;
      spec.position.copyFrom(center);
      spec.drift.setAll(0);
      spec.life = 0.62;
      spec.startSize = radius * 0.12;
      spec.endSize = radius;
      spec.fade = 1.3;
      spec.heatShare = 0;
      setScaled(spec.tint, i === 0 ? PEARL : GOLD, (2.8 - i * 0.7) * force);
      kit.glows.emit(late);
    }
    // Lightning on the skin of it, faint: the bubble itself is not what one should see.
    this.pulses.add(
      ShellKind.Discharge,
      center,
      null,
      GOLD,
      0.7,
      radius * 0.15,
      radius,
      0.42 * force,
    );
    sparkFan(kit, birth, center, STILL, {
      count: Math.round(420 * force),
      direction: UP,
      spread: 40,
      slowest: radius * 0.5,
      fastest: radius * 3,
      shortest: 0.3,
      longest: 1.1,
      width: 0.24,
      heat: 1.1,
      drag: 2.4,
      scatter: radius * 0.15,
    });
    vfx.feelBlast(center, radius * 0.45, 0.9);
  }

  // ----------------------------------------------------------------------------- anchors

  private showAnchor(anchor: CrownAnchor, now: number, dt: number, blend: number): void {
    if (anchor.isAsleep) return;
    const { volumes, kit } = this.context;
    const { rings, threads } = volumes;
    placeOf(anchor, blend, place);
    turnOf(anchor, blend, turn);
    const { open } = gripOf(anchor);
    const { isCollapsing } = anchor;
    for (const [i, id] of CLAMP_IDS.entries()) {
      if (anchor.parts.stateOf(id) === PartState.Broken) continue;
      const angle = (i * 2 * Math.PI) / 3;
      onRing(angle, PALM_RADIUS, at);
      const condition = anchor.parts.conditionOf(id);
      const beat = 1 + (0.08 + 0.3 * (1 - condition)) * Math.sin(now * (7 + 20 * open) + i * 2);
      // Shut they are dark. Open, a light that one sees from the other side of the arena.
      if (open > 0.03) {
        rings.flare(at, (30 + 62 * open) * beat, WEAK_SPOT, 1.9 * open);
        kit.lights.flash(now, at, anchor.velocity, WEAK_SPOT, 5200 * open * beat, 0.07);
        if (open > 0.35 && Vector3.Distance(at, kit.frame.eye) < 1200) {
          kit.frame.eye.subtractToRef(at, way).normalize();
          rings.add(RingKind.Iris, at, way, 27, WEAK_SPOT, open, 0.026, condition, now * 0.3);
        }
      }
      // The hands pull at the well, and it pulls at them.
      for (let j = -1; j <= 1; j++) {
        onRing(angle + j * 0.16, WELL_RADIUS, goal);
        threads
          .style(0.3 + 0.28 * open, 0.8 + 3.6 * open, j * 0.05, -1 - 2.6 * open, 21)
          .add(
            at,
            goal,
            GOLD,
            (0.26 + 1.25 * open) * (1 - 0.3 * Math.abs(j)),
            (i * 0.31 + j * 0.2 + 1) % 1,
          );
      }
      if (kit.rng.next() < dt * 11 * open) this.arc(angle, now);
    }
    if (!isCollapsing) return;
    // Nothing holds it any more: the ring is drawn in, wave upon wave.
    rotateToRef(FORWARD, turn, front);
    const tear = 0.8 + 0.2 * Math.sin(now * 31);
    rings.add(
      RingKind.Inwards,
      place,
      front,
      RING_RADIUS * 1.05,
      GOLD,
      0.7 * tear,
      0.02,
      (now * 1.7) % 1,
    );
    rings.flare(place, 260 * tear, GOLD, 0.9);
    kit.lights.flash(now, place, anchor.velocity, GOLD, 50_000 * tear, 0.07, 0.4);
    if (kit.rng.next() < dt * 26) this.arc(kit.rng.range(0, Math.PI * 2), now);
  }

  /** From a hand into the ring beside it. */
  private arc(angle: number, now: number): void {
    const { kit } = this.context;
    const { rng, lightning } = kit;
    const { spec } = lightning;
    onRing(angle + rng.range(-0.05, 0.05), PALM_RADIUS, spec.from);
    onRing(angle + rng.range(0.22, 0.5) * (rng.next() < 0.5 ? -1 : 1), RING_RADIUS, spec.to);
    spec.width = 0.24;
    spec.wander = 6;
    spec.arms = 0.7;
    spec.life = rng.range(0.1, 0.22);
    setScaled(spec.tint, GOLD, 8);
    lightning.emit(now);
  }

  /** A hand is torn off: its grip on the well snaps back through the ring. */
  private tearHand(anchor: CrownAnchor, index: number): void {
    const { vfx, kit } = this.context;
    const { birth } = vfx;
    place.copyFrom(anchor.position);
    turn.copyFrom(anchor.rotation);
    const angle = (index * 2 * Math.PI) / 3;
    onRing(angle, PALM_RADIUS, at);
    way.copyFrom(at).subtractInPlace(place).normalize();
    flash(kit, birth, at, anchor.velocity, 120, PEARL, 8, 0.28);
    kit.lights.flash(birth, at, anchor.velocity, GOLD, 120_000, 1.2);
    kit.distortion?.shock(birth, at, anchor.velocity, 8, 170, 0.7, 1);
    emitExplosion(kit, {
      birth,
      position: at,
      velocity: anchor.velocity,
      size: 17,
      surface: 'metal',
    });
    chunks(kit, birth, at, anchor.velocity, {
      kind: DebrisKind.Metal,
      count: 14,
      direction: way,
      spread: 1.6,
      speed: 70,
      size: 4.2,
      life: 6,
      tint: GILT,
      heat: 1,
      scatter: 8,
      trails: 4,
      trailFrom: 9,
    });
    sparkFan(kit, birth, at, anchor.velocity, {
      count: 220,
      direction: way,
      spread: 1.7,
      slowest: 30,
      fastest: 300,
      shortest: 0.4,
      longest: 1.9,
      width: 0.3,
      heat: 1.15,
      drag: 1.4,
      scatter: 9,
    });
    // It runs both ways around the ring until the two ends meet.
    const drift = anchor.velocity.clone();
    for (let i = 1; i <= 7; i++) {
      for (const side of [1, -1]) {
        const spot = onRing(angle + side * i * 0.21, RING_RADIUS, new Vector3());
        vfx.later(i * 0.055, () => {
          flash(kit, vfx.birth, spot, drift, 30 - i * 2.4, GOLD, 6, 0.16);
          sparkFan(kit, vfx.birth, spot, drift, {
            count: 16,
            direction: UP,
            spread: 40,
            slowest: 10,
            fastest: 90,
            shortest: 0.2,
            longest: 0.8,
            width: 0.16,
          });
        });
      }
    }
    vfx.feelBlast(at, 34, 0.9);
  }

  // -------------------------------------------------------------------------------- tank

  /** Fire out of the torn seams: a lick at first, jets when the fuse runs out. */
  private burnTank(tank: BurningTank, now: number, dt: number, blend: number): void {
    const { world, volumes, kit } = this.context;
    const { rng, puffs } = kit;
    let fire = this.fires.get(tank);
    if (!fire) {
      fire = { flames: new Emission(), sparks: new Emission(), clock: 0 };
      this.fires.set(tank, fire);
    }
    placeOf(tank, blend, place);
    turnOf(tank, blend, turn);
    const heat = heatOf(tank, world);
    // Deep in the well its fire is as slow as the ship.
    const pace = Math.max(0.12, world.slowTime?.paceOf(tank) ?? 1);
    const lived = dt * pace;
    fire.clock += lived * (4 + 13 * heat * heat);
    const beat = 0.7 + 0.3 * Math.sin(fire.clock);
    rotateToRef(TOP, turn, at).addInPlace(place);
    volumes.rings.flare(at, 34 + 46 * heat * beat, FIRE, 0.7 + 1.1 * heat * beat);
    kit.lights.flash(now, at, tank.velocity, FIRE, (1600 + 5200 * heat) * beat, 0.07, 0.25);
    const far = Vector3.Distance(place, kit.frame.eye);
    if (far > 2200) return;
    for (let i = fire.flames.due((34 + 46 * heat) * pace, dt); i > 0; i--) {
      const seam = SEAMS[rng.int(0, SEAMS.length - 1)];
      if (!seam) continue;
      const { spec } = puffs;
      rotateToRef(seam, turn, way);
      spec.position.copyFrom(place).addInPlace(way);
      way.normalize();
      kit.aroundToRef(way, 0.35, way);
      const isFlame = rng.next() < 0.72;
      way.scaleToRef(rng.range(14, 30 + 34 * heat) * pace, spec.velocity);
      spec.drift.copyFrom(tank.velocity);
      spec.layer = isFlame
        ? rng.next() < 0.5
          ? FlipbookLayer.FireballA
          : FlipbookLayer.FireballB
        : FlipbookLayer.SmokeA;
      spec.from = isFlame ? 0.02 : 0.15;
      spec.to = 0.9;
      spec.drag = 1.1 * pace;
      spec.life = (isFlame ? rng.range(0.45, 0.95) : rng.range(1.3, 2.4)) / pace;
      spec.startSize = rng.range(1.8, 3.2);
      spec.endSize = isFlame ? rng.range(6, 9 + 6 * heat) : rng.range(10, 17);
      spec.angle = rng.range(0, Math.PI * 2);
      spec.spin = rng.range(-0.8, 0.8) * pace;
      spec.isMirrored = rng.next() < 0.5;
      spec.tint.set(0.05, 0.046, 0.044);
      spec.opacity = isFlame ? 0.85 : 0.36;
      spec.heat = isFlame ? 1.2 : 0.15;
      spec.cooling = 0.4;
      spec.power = 10;
      spec.erosion = 0.95;
      puffs.emit(now);
    }
    if (fire.sparks.due((5 + 16 * heat) * pace, dt) === 0) return;
    const seam = SEAMS[rng.int(0, SEAMS.length - 1)];
    if (!seam) return;
    rotateToRef(seam, turn, way);
    at.copyFrom(place).addInPlace(way);
    sparkFan(kit, now, at, tank.velocity, {
      count: 7,
      direction: way.normalize(),
      spread: 0.6,
      slowest: 12 * pace,
      fastest: (60 + 60 * heat) * pace,
      shortest: 0.3 / pace,
      longest: 1.2 / pace,
      width: 0.1,
      drag: 1.6 * pace,
    });
  }
}

/** Point on the ring of an anchor that is being drawn, in world space. */
function onRing(angle: number, radius: number, out: Vector3): Vector3 {
  out.set(Math.sin(angle) * radius, Math.cos(angle) * radius, 0);
  return rotateToRef(out, turn, out).addInPlace(place);
}

const UP = new Vector3(0, 1, 0);
const FORWARD = new Vector3(0, 0, 1);
const STILL = new Vector3();
const TOP = new Vector3(0, 9, 0);
const PEARL = new Color3(1, 0.9, 0.74);
const GOLD = new Color3(1, 0.74, 0.4);
const WEAK_SPOT = new Color3(1, 0.63, 0.24);
const FIRE = new Color3(1, 0.52, 0.14);
const GILT = new Color3(0.62, 0.4, 0.15);
const SIGNAL_YELLOW = new Color3(0.72, 0.4, 0.02);
const place = new Vector3();
const turn = new Quaternion();
const front = new Vector3();
const at = new Vector3();
const goal = new Vector3();
const way = new Vector3();
