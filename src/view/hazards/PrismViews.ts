import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Telegraph } from '@/contracts/telegraph';
import { Mirage, PrismWarden, WardenMirror } from '@/gameplay/enemies/PrismWarden';
import type { Entity } from '@/gameplay/Entity';
import { damp, forwardToRef } from '@/gameplay/mathUtils';
import { DebrisKind } from '@/vfx/Debris';
import { emitExplosion } from '@/vfx/explosions';
import { chunks, flash, setScaled, surfaceColor } from '@/vfx/recipes';
import { RingKind } from '@/vfx/Rings';

import { placeOf, turnOf } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';

/** Radius of the heart, metres. */
const HEART = 32;

interface Presence {
  dust: number;
  open: number;
}

/**
 * The Prism Warden: its heart, the mirrors that carry its beams, and the crystal dust in which
 * only the real one of its images throws a shadow.
 */
export class PrismViews implements HazardView {
  private readonly wardens: readonly PrismWarden[];
  private readonly images: readonly Mirage[];
  private readonly mirrors: readonly WardenMirror[];
  private readonly presences = new WeakMap<Entity, Presence>();
  private readonly lit = new WeakMap<WardenMirror, number>();

  constructor(private readonly context: HazardContext) {
    const { roster } = context;
    this.wardens = roster.of(PrismWarden);
    this.images = roster.of(Mirage);
    this.mirrors = roster.of(WardenMirror);
  }

  /** What it throws is crystal: splinters rain down, images burst like glass. */
  claims({ shape, ownerId }: Telegraph): boolean {
    const { world, kit, vfx } = this.context;
    if (!(world.entity(ownerId) instanceof PrismWarden)) return false;
    const { birth } = vfx;
    if (shape.kind === 'sphere') {
      const { center, radius } = shape;
      const position = center;
      const size = radius / 5.2;
      emitExplosion(kit, {
        birth,
        position,
        velocity: STILL,
        size,
        surface: 'crystal',
        isExact: true,
      });
      vfx.feelBlast(center, radius * 0.35, 0.9);
      return true;
    }
    if (shape.kind !== 'corridor') return false;
    const { origin, direction, length, radius } = shape;
    // A lane of splinters, fast enough to cross it within a blink.
    direction.scaleToRef(length * 1.7, way);
    chunks(kit, birth, origin, way, {
      kind: DebrisKind.Crystal,
      count: 16,
      direction,
      spread: 0.2,
      speed: 90,
      size: 3.4,
      life: 0.75,
      tint: surfaceColor('crystal'),
      heat: 2.4,
      scatter: radius * 0.8,
    });
    const { spec } = kit.sparks;
    for (let i = kit.count(46); i > 0; i--) {
      const { rng } = kit;
      kit.anyDirectionToRef(at).scaleInPlace(radius * rng.next());
      direction.scaleToRef(length * rng.range(0, 0.25), spec.position);
      spec.position.addInPlace(at).addInPlace(origin);
      direction.scaleToRef(length * rng.range(1.4, 2.6), spec.velocity);
      spec.drift.setAll(0);
      spec.drag = 0.4;
      spec.life = rng.range(0.3, 0.6);
      spec.width = rng.range(0.14, 0.34);
      spec.heat = 1;
      spec.curl = 0;
      setScaled(spec.tint, HEARTLIGHT, 1.2);
      spec.tintShare = 1;
      kit.sparks.emit(birth);
    }
    return true;
  }

  update(now: number, dt: number, blend: number): void {
    const { volumes } = this.context;
    for (const warden of this.wardens) {
      placeOf(warden, blend, place);
      turnOf(warden, blend, turn);
      const presence = this.presenceOf(warden);
      presence.open = warden.openness;
      presence.dust = damp(presence.dust, warden.isSplit && warden.isOpen ? 1 : 0, 0.7, dt);
      this.showHeart(warden, now, presence.open);
      volumes.shadowDust.add(place, -yawOf(turn), presence.dust, warden.castsShadow, 0.31);
    }
    for (const image of this.images) {
      placeOf(image, blend, place);
      turnOf(image, blend, turn);
      const presence = this.presenceOf(image);
      presence.open = damp(presence.open, 1, 0.25, dt);
      presence.dust = damp(presence.dust, 1, 0.7, dt);
      this.showHeart(image, now, presence.open);
      volumes.shadowDust.add(
        place,
        -yawOf(turn),
        presence.dust,
        image.castsShadow,
        (image.id * 0.31) % 7,
      );
      // A picture in the air: it wavers a little, as if seen over a fire.
      this.context.kit.distortion?.addHaze(place, UP, 1, image.boundingRadius * 0.8, 0.09);
    }
    for (const mirror of this.mirrors) this.showMirror(mirror, now, dt, blend);
  }

  private presenceOf(entity: Entity): Presence {
    let presence = this.presences.get(entity);
    if (!presence) {
      presence = { dust: 0, open: 0 };
      this.presences.set(entity, presence);
    }
    return presence;
  }

  /** Light breaks out of the shell as it opens; closed, only a glimmer in the seams is left. */
  private showHeart(entity: Entity, now: number, open: number): void {
    const { volumes, kit } = this.context;
    const { rings } = volumes;
    // Two beats and a rest, like something alive.
    const phase = (now * 1.15) % 1;
    const beat =
      Math.exp(-(((phase - 0.12) * 11) ** 2)) + 0.6 * Math.exp(-(((phase - 0.34) * 11) ** 2));
    const power = 0.12 + open * (0.8 + 0.5 * beat);
    const size = HEART * (1.7 + 1.5 * open + 0.35 * beat * open);
    rings.flare(place, size, HEARTLIGHT, power * 1.5);
    if (open < 0.03) return;
    kit.lights.flash(now, place, entity.velocity, HEARTLIGHT, 46_000 * power, 0.07);
    kit.frame.eye.subtractToRef(place, way).normalize();
    // The edge of the opening in the shell, thin enough not to be taken for a mark on the display.
    rings.add(RingKind.Iris, place, way, 58, HEARTLIGHT, open * 0.3, 0.012, open, now * 0.12);
    if (kit.rng.next() > open * 0.4) return;
    const { spec } = kit.sparks;
    kit.anyDirectionToRef(spec.velocity);
    spec.velocity.scaleToRef(HEART, spec.position).addInPlace(place);
    spec.velocity.scaleInPlace(kit.rng.range(20, 70));
    spec.drift.copyFrom(entity.velocity);
    spec.drag = 1.2;
    spec.life = kit.rng.range(0.4, 1.1);
    spec.width = 0.2;
    spec.heat = 1;
    spec.curl = 0.02;
    setScaled(spec.tint, HEARTLIGHT, 1);
    spec.tintShare = 1;
    kit.sparks.emit(now);
  }

  /** While a beam bends on it a mirror strains and glares: this is the moment to break it. */
  private showMirror(mirror: WardenMirror, now: number, dt: number, blend: number): void {
    const { volumes, kit } = this.context;
    const { rings } = volumes;
    const lit = damp(
      this.lit.get(mirror) ?? 0,
      mirror.lit > 0 ? 1 : 0,
      mirror.lit > 0 ? 0.15 : 0.1,
      dt,
    );
    this.lit.set(mirror, lit);
    placeOf(mirror, blend, place);
    turnOf(mirror, blend, turn);
    forwardToRef(turn, way);
    rings.flare(place, 34, HEARTLIGHT, 0.4);
    if (lit < 0.02) return;
    // The closer the shot, the faster it shivers.
    const hurry = 10 + 34 * Math.max(0, 1 - mirror.lit / 2.1);
    const beat = 0.75 + 0.25 * Math.sin(now * hurry);
    rings.flare(place, 74, WHITE, 1.25 * lit * beat);
    rings.add(RingKind.Dashes, place, way, 44, WHITE, 1.1 * lit * beat, 0.03);
    rings.add(RingKind.Inwards, place, way, 74, HEARTLIGHT, 0.55 * lit, 0.016, (now * 1.3) % 1);
    kit.lights.flash(now, place, mirror.velocity, HEARTLIGHT, 14_000 * lit * beat, 0.06);
    if (kit.rng.next() < dt * 40 * lit) {
      flash(kit, now, place, mirror.velocity, kit.rng.range(6, 16), WHITE, 2.5, 0.06);
    }
  }
}

function yawOf(rotation: Quaternion): number {
  forwardToRef(rotation, way);
  return Math.atan2(way.x, way.z);
}

const UP = new Vector3(0, 1, 0);
const STILL = new Vector3();
const HEARTLIGHT = new Color3(0.72, 0.42, 1);
const WHITE = new Color3(0.86, 0.94, 1);
const place = new Vector3();
const way = new Vector3();
const at = new Vector3();
const turn = new Quaternion();
