import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import { PartState } from '@/contracts/parts';
import type { Telegraph } from '@/contracts/telegraph';
import { Riftweaver } from '@/gameplay/enemies/Riftweaver';
import { clamp, damp, rotateToRef } from '@/gameplay/mathUtils';
import { emitDischarge } from '@/vfx/electric';
import { DAMAGE_COLORS } from '@/vfx/palette';
import { flash, setScaled, sparkFan } from '@/vfx/recipes';
import { RingKind } from '@/vfx/Rings';
import { ShellKind } from '@/vfx/Shells';

import { placeOf, turnOf } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';
import { PORTAL_COLORS } from './portals/Portals';

/** Knees and tips of the six legs in her frame, clockwise from the one at 30 degrees. */
const LEGS = [30, 90, 150, 210, 270, 330].map((degrees, index) => {
  const angle = (degrees * Math.PI) / 180;
  const [x, y] = [Math.sin(angle), Math.cos(angle)];
  return {
    id: `leg_${String(index + 1)}`,
    knee: new Vector3(x * 60, y * 60, 22),
    tip: new Vector3(x * 100, y * 100, -12),
    /** Point of the web half way between body and knee. */
    inner: new Vector3(x * 34, y * 34, 10),
  };
});
/** How far a thread runs on behind her portals, as in the simulation. */
const NET_LENGTH = 230 + 1500;

/**
 * The Riftweaver: silk between her legs, the loom at her back, and the threads that run through
 * her portals. A thread that has burnt stays as a glimmer: it shows the way back to the loom.
 */
export class WeaverViews implements HazardView {
  private readonly weavers: readonly Riftweaver[];
  private bare = 0;
  private strain = 0;
  private readonly unsubscribe: () => void;

  constructor(private readonly context: HazardContext) {
    this.weavers = context.roster.of(Riftweaver);
    this.unsubscribe = context.world.events.on('abilityUsed', ({ ability, position }) => {
      if (ability === 'flinch') this.snap(position);
    });
  }

  update(now: number, dt: number, blend: number): void {
    for (const weaver of this.weavers) {
      if (!weaver.isAlive) continue;
      placeOf(weaver, blend, place);
      turnOf(weaver, blend, turn);
      this.showLoom(weaver, now, dt);
      this.showWeb(weaver, now);
      this.showThreads(weaver, now);
      this.showSwap(weaver, now);
    }
  }

  /** Heavy beams of the rift: threads of light instead of the usual laser. */
  draws(event: GameEvents['beamFired']): boolean {
    if (event.damage !== 'rift') return false;
    const { world, vfx, kit } = this.context;
    const { origin, end, radius, seconds, ownerId } = event;
    const owner = world.entity(ownerId);
    const color = owner instanceof Riftweaver ? SILK : RIFT;
    const direction = end.subtract(origin);
    const length = direction.length();
    if (length < 0.5) return true;
    direction.scaleInPlace(1 / length);
    // A core that is thinner than what it hurts, wound about with threads that whip around it.
    vfx.fireBeam(origin, direction, length, radius * 0.72, color, seconds);
    const { spec } = kit.lightning;
    const pieces = Math.min(8, Math.max(2, Math.round(length / 160)));
    for (let i = 0; i < pieces; i++) {
      Vector3.LerpToRef(origin, end, i / pieces, spec.from);
      Vector3.LerpToRef(origin, end, (i + 1) / pieces, spec.to);
      spec.width = radius * 0.05;
      spec.wander = radius * 1.7;
      spec.arms = 0.5;
      spec.life = seconds * kit.rng.range(1.2, 1.9);
      setScaled(spec.tint, color, 8);
      kit.lightning.emit(vfx.birth + i * 0.015);
    }
    flash(kit, vfx.birth, origin, STILL, radius * 3.4, color, 7, 0.2);
    kit.lights.flash(vfx.birth, origin, STILL, color, 500 * radius * radius, 0.6);
    vfx.feelBeam(origin, direction, length, radius);
    return true;
  }

  /** The ball in which she trades places, and the bomb she leaves: space tears, nothing burns. */
  claims({ shape, ownerId }: Telegraph): boolean {
    const { world, vfx, kit } = this.context;
    if (shape.kind !== 'sphere' || !(world.entity(ownerId) instanceof Riftweaver)) return false;
    const { center, radius } = shape;
    const { birth } = vfx;
    if (radius === SWAP_RADIUS) {
      // Whoever got away sees the ball fall into itself.
      kit.distortion?.shock(birth, center, STILL, radius * 1.2, 4, 0.45, 1, 0.14);
      flash(kit, birth + 0.25, center, STILL, 40, SILK, 7, 0.16);
      sparkFan(kit, birth, center, STILL, { ...SPLINTERS, count: 90, scatter: radius });
      return true;
    }
    emitDischarge(kit, birth, center, radius, STILL, SILK);
    sparkFan(kit, birth, center, STILL, { ...SPLINTERS, scatter: radius * 0.3 });
    vfx.feelBlast(center, radius * 0.4, 0.9);
    return true;
  }

  dispose(): void {
    this.unsubscribe();
  }

  private showLoom(weaver: Riftweaver, now: number, dt: number): void {
    const { volumes, kit, world } = this.context;
    const isBare = weaver.parts.armourOf('loom') < 0.1;
    this.bare = damp(this.bare, isBare ? 1 : 0, 0.25, dt);
    // She spins: the gland swells before a thread leaves it.
    const isSpinning = weaver.threads.some(({ burntOutAt }) => world.time < burntOutAt);
    this.strain = damp(this.strain, isSpinning ? 1 : 0, isSpinning ? 0.7 : 0.2, dt);
    const { bare, strain } = this;
    rotateToRef(LOOM, turn, loom).addInPlace(place);
    const beat = 1 + 0.12 * Math.sin(now * 3.1) + 0.14 * strain * Math.sin(now * 31);
    volumes.shells.add(ShellKind.Skin, loom, 15.5 * beat, SILK, 0.8 + 0.7 * strain);
    volumes.rings.flare(loom, (34 + 26 * strain) * beat, SILK, 0.7 + 1.1 * strain);
    kit.lights.flash(now, loom, weaver.velocity, SILK, (7000 + 16_000 * strain) * beat, 0.07, 0.2);
    // Her own body stands between the loom and whoever faces her; from behind a ring marks it.
    if (bare > 0.03) {
      kit.frame.eye.subtractToRef(loom, way).normalize();
      volumes.rings.add(RingKind.Iris, loom, way, 27, WEAK_SPOT, 1.3 * bare, 0.03, 0.9, now * 0.3);
    }
    if (weaver.dazed > 0 && kit.rng.next() < dt * 26) this.stray(weaver, now);
  }

  /** Dazed after a swap: sparks stray over a body that has lost its bearings. */
  private stray({ velocity }: Riftweaver, now: number): void {
    const { kit } = this.context;
    const { spec } = kit.lightning;
    kit.anyDirectionToRef(way);
    way.scaleToRef(26, spec.from).addInPlace(place);
    kit.aroundToRef(way, 0.8, end);
    end.scaleToRef(62, spec.to).addInPlace(place);
    velocity.scaleAndAddToRef(0.1, spec.to);
    spec.width = 0.22;
    spec.wander = 9;
    spec.arms = 0.5;
    spec.life = 0.2;
    setScaled(spec.tint, SILK, 8);
    kit.lightning.emit(now);
  }

  /** Strands from leg to leg. A broken leg leaves a gap in the web. */
  private showWeb(weaver: Riftweaver, now: number): void {
    const { threads, rings } = this.context.volumes;
    const far = Vector3.Distance(place, this.context.kit.frame.eye);
    const share = clamp((2600 - far) / 1200, 0.15, 1);
    for (const [i, leg] of LEGS.entries()) {
      if (weaver.parts.stateOf(leg.id) === PartState.Broken) continue;
      const next = LEGS[(i + 1) % LEGS.length];
      rotateToRef(leg.knee, turn, knee).addInPlace(place);
      rotateToRef(leg.tip, turn, tip).addInPlace(place);
      rings.flare(knee, 15, SILK, 0.5 + 0.25 * Math.sin(now * 2.2 + i * 1.9));
      const seed = i / 6;
      threads.style(0.26, 1.6, 0.015, 1.2, 60).add(loom, knee, SILK, 0.5 * share, seed);
      if (!next || weaver.parts.stateOf(next.id) === PartState.Broken) continue;
      const beat = 0.6 + 0.4 * Math.sin(now * 1.7 + i * 2.3);
      rotateToRef(next.knee, turn, end).addInPlace(place);
      threads.style(0.2, 1.6, -0.06, 1.2, 34).add(knee, end, SILK, 0.75 * beat * share, seed + 0.1);
      rotateToRef(next.tip, turn, end).addInPlace(place);
      threads.style(0.2, 1.6, -0.1, 1.2, 34).add(tip, end, SILK, 0.42 * beat * share, seed + 0.2);
      rotateToRef(leg.inner, turn, knee).addInPlace(place);
      rotateToRef(next.inner, turn, end).addInPlace(place);
      threads.style(0.2, 1.6, -0.03, 1.2, 34).add(knee, end, SILK, 0.55 * beat * share, seed + 0.3);
    }
  }

  /** The way of every thread, from the loom through all the portals that it meets. */
  private showThreads(weaver: Riftweaver, now: number): void {
    const { world, volumes } = this.context;
    const { threads } = volumes;
    for (const [index, { portal, burntOutAt }] of weaver.threads.entries()) {
      const [back] = portal.mouths;
      back.position.subtractToRef(loom, way);
      if (way.lengthSquared() < 1) continue;
      const isNet = world.portals.active.some(
        ({ kind, ownerId, closesAt }) =>
          kind === 'rift' && ownerId === weaver.id && Math.abs(closesAt - portal.closesAt) < 0.1,
      );
      const legs = world.portals.fold(world, {
        kind: 'beam',
        origin: loom,
        direction: way,
        length: isNet ? NET_LENGTH + 600 : NET_LENGTH,
        radius: 1,
      });
      // Taut and bright while it is spun, a glimmer that fades once it has burnt.
      const left = clamp((portal.closesAt - now) / 7, 0, 1);
      const isSpun = now < burntOutAt;
      const power = isSpun ? 0.7 + 0.5 * Math.sin(now * 19) ** 2 : 0.25 + 0.75 * left;
      for (const [i, leg] of legs.entries()) {
        // In the open the last piece frays and ends: nothing is there to hold it.
        const isLast = i === legs.length - 1;
        const reach = isLast ? Math.min(leg.length, isSpun ? 420 : 150) : leg.length;
        leg.direction.scaleToRef(reach, end).addInPlace(leg.origin);
        // Beads run home to the loom once it has burnt: that is where a shot has to go.
        for (let k = 0; k < 3; k++) {
          threads
            .style(
              k === 0 ? 0.42 : 0.2,
              isSpun ? 0.8 : 2.2 + k * 1.4,
              (k - 1) * 0.012,
              isSpun ? 7 : -2.4,
              75,
            )
            .add(
              leg.origin,
              end,
              SILK,
              power * (k === 0 ? 1.3 : 0.55),
              (index * 0.37 + i * 0.21 + k * 0.29) % 1,
            );
        }
      }
    }
  }

  /** About to trade places: a cord between the two, and the same shiver of space around her. */
  private showSwap(weaver: Riftweaver, now: number): void {
    const { world, volumes, kit } = this.context;
    for (const { shape, ownerId, startsAt, landsAt } of world.telegraphs.active) {
      if (ownerId !== weaver.id || shape.kind !== 'sphere' || shape.radius !== SWAP_RADIUS)
        continue;
      const x = clamp((now - startsAt) / Math.max(landsAt - startsAt, 0.1), 0, 1);
      volumes.shells.add(ShellKind.Skin, place, 118 - 14 * x, SILK, 0.3 + 0.75 * x, x);
      for (let k = 0; k < 4; k++) {
        volumes.threads
          .style(
            0.3 + 0.35 * x,
            20 - 15 * x,
            (k - 1.5) * 0.05 * (1 - x),
            (k % 2 === 0 ? 1 : -1) * (3 + 7 * x),
            90,
          )
          .add(place, shape.center, SILK, 0.35 + 1.5 * x * x, k * 0.23);
      }
      kit.distortion?.addHaze(place, UP, 1, 120, 0.12 * x);
    }
  }

  /** Too much pain at once: every thread tears, and the ends whip back into her. */
  private snap(position: Vector3): void {
    const { kit, vfx } = this.context;
    const { birth } = vfx;
    flash(kit, birth, position, STILL, 70, SILK, 9, 0.2);
    kit.lights.flash(birth, position, STILL, SILK, 160_000, 0.6);
    kit.distortion?.shock(birth, position, STILL, 14, 230, 0.7, 0.9, 0.08);
    sparkFan(kit, birth, position, STILL, {
      count: 260,
      direction: UP,
      spread: 40,
      slowest: 20,
      fastest: 260,
      shortest: 0.4,
      longest: 1.6,
      width: 0.3,
      drag: 1.8,
      curl: 0.12,
      tint: SILK,
      tintShare: 1,
      scatter: 14,
    });
    const { spec } = kit.lightning;
    for (let i = 0; i < 14; i++) {
      kit.anyDirectionToRef(way);
      spec.from.copyFrom(position);
      way.scaleToRef(kit.rng.range(60, 190), spec.to).addInPlace(position);
      spec.width = 0.3;
      spec.wander = 20;
      spec.arms = 0.7;
      spec.life = kit.rng.range(0.2, 0.55);
      setScaled(spec.tint, SILK, 8);
      kit.lightning.emit(birth + kit.rng.next() * 0.12);
    }
    vfx.feelBlast(position, 40, 0.5);
  }
}

/** Radius of the ball in which she takes hold of her prey, as in the simulation. */
const SWAP_RADIUS = 90;
const LOOM = new Vector3(0, 0, -52);
const SILK = PORTAL_COLORS.thread;
const RIFT = DAMAGE_COLORS.rift;
const WEAK_SPOT = new Color3(1, 0.74, 0.3);
const UP = new Vector3(0, 1, 0);
const STILL = new Vector3();
const SPLINTERS = {
  count: 220,
  direction: UP,
  spread: 40,
  slowest: 30,
  fastest: 260,
  shortest: 0.3,
  longest: 1.1,
  width: 0.24,
  drag: 2,
  tint: SILK,
  tintShare: 1,
};
const place = new Vector3();
const loom = new Vector3();
const knee = new Vector3();
const tip = new Vector3();
const end = new Vector3();
const way = new Vector3();
const turn = new Quaternion();
