import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import { damp, forwardToRef, rotateToRef, unrotateToRef } from '@/gameplay/mathUtils';
import { mouthAt } from '@/gameplay/PortalSystem';
import type { Portal, PortalKind, PortalMouth } from '@/gameplay/PortalSystem';
import { GlowKind } from '@/vfx/Glows';
import { burstingSparks, chunks, flash, setScaled, sparkFan } from '@/vfx/recipes';
import { DebrisKind } from '@/vfx/Debris';
import { SURFACE_COLORS } from '@/vfx/palette';

import { Emission } from '../HazardContext';
import type { HazardContext, HazardView } from '../HazardContext';
import { PortalRings } from './PortalRings';
import type { PortalRing } from './PortalRings';
import { MouthLook, PortalSurfaces } from './PortalSurfaces';

/** Seconds in which an opening tears open, falls shut, or is locked. */
const OPEN_SECONDS = 0.75;
const CLOSE_SECONDS = 0.42;
const SHUT_SECONDS = 0.6;
/** Share of the opening that shows before anything can pass. */
const AJAR = 0.34;
/** Seconds before the end of a portal at which it begins to fail. */
const FAILING_SECONDS = 1.6;
/** Dust spirals into the rings only where one can see it, metres. */
const DUST_SIGHT = 950;
/** A mouth further from the weak spot than this is a way in, the other one opens beside it. */
const WAY_IN = 400;
/** Beyond this distance shots leave no mark on a surface. */
const RIPPLE_SIGHT = 1500;

/** Light of the three kinds: lamps of a machine, a crack in space, silk. Never red. */
export const PORTAL_COLORS: Readonly<Record<PortalKind, Color3>> = {
  gate: new Color3(1, 0.62, 0.24),
  rift: new Color3(0.36, 0.55, 1),
  thread: new Color3(0.84, 0.5, 1),
};
/** The weak spot at the end of a way through: gold, like everything that can be hurt now. */
const WEAK_SPOT = new Color3(1, 0.76, 0.34);

interface Side {
  readonly look: MouthLook;
  ring: PortalRing | null;
  readonly dust: Emission;
  /** Time of birth and place of the last shots that went through. */
  readonly hits: readonly [Vector4, Vector4];
  nextHit: number;
}

interface Shown {
  readonly portal: Portal;
  readonly sides: readonly [Side, Side];
  open: number;
  shut: number;
  surge: number;
  /** Time at which the simulation closed it, or -1. */
  closedAt: number;
}

interface Ranked {
  side: Side;
  mouth: PortalMouth;
  size: number;
  distance: number;
}

/**
 * The portals: rings, cracks and woven holes through which one sees the other side. The nearest
 * mouths show it as it is, the rest only its sky. All of them open, close, sleep and ripple.
 */
export class Portals implements HazardView {
  private readonly shown = new Map<number, Shown>();
  private readonly surfaces: PortalSurfaces | null;
  private readonly rings: PortalRings;
  private readonly ranking: Ranked[] = [];
  /** The mouth out of which the player has just come, and until when that matters. */
  private exit: PortalMouth | null = null;
  private exitUntil = 0;
  private readonly unsubscribe: (() => void)[];

  constructor(private readonly context: HazardContext) {
    const { world, vfx, volumes, window, camera, quality, isSolid, createModel } = context;
    this.surfaces =
      window && camera
        ? new PortalSurfaces(world, vfx, volumes, window, camera, quality, isSolid)
        : null;
    this.rings = new PortalRings(vfx.frame.scene, PORTAL_COLORS.gate, createModel);
    this.unsubscribe = [
      world.events.on('portalClosed', ({ portalId }) => {
        this.collapse(portalId);
      }),
      world.events.on('portalPassed', (event) => {
        this.onPassage(event);
      }),
      world.events.on('shotWarped', (event) => {
        this.onShot(event);
      }),
    ];
  }

  update(now: number, dt: number): void {
    const { surfaces, context } = this;
    const { world, kit } = context;
    for (const portal of world.portals.active) {
      if (!this.shown.has(portal.id)) this.shown.set(portal.id, this.create(portal));
    }
    if (this.shown.size === 0) {
      surfaces?.begin();
      surfaces?.end();
      return;
    }
    this.rings.update(now);
    const { ranking } = this;
    ranking.length = 0;
    for (const [id, shown] of this.shown) {
      this.advance(shown, now, dt);
      if (shown.closedAt >= 0 && shown.open <= 0) {
        for (const { ring } of shown.sides) ring?.dispose();
        this.shown.delete(id);
        continue;
      }
      this.describe(shown, now);
      for (const [i, side] of shown.sides.entries()) {
        const mouth = shown.portal.mouths[i === 0 ? 0 : 1];
        side.ring?.place(mouth, shown.portal.radius, shown.open * (1 - shown.shut * 0.9));
        const distance = Math.max(1, Vector3.Distance(mouth.position, kit.frame.eye));
        const isInSight = this.isInSight(mouth.position, shown.portal.radius);
        const size = isInSight ? shown.portal.radius / distance : 0;
        ranking.push({ side, mouth, size, distance });
        this.shine(shown, side, mouth, distance, now, dt);
      }
    }
    if (!surfaces) return;
    if (now > this.exitUntil) this.exit = null;
    ranking.sort((a, b) => b.size - a.size);
    surfaces.begin();
    let rank = 0;
    for (const { side, mouth, size } of ranking) {
      if (size <= 0) continue;
      const isInWay = this.exit === mouth && this.isLookingThrough(mouth, side.look.radius);
      surfaces.add(side.look, isInWay ? Infinity : rank, isInWay, dt);
      if (!isInWay) rank++;
    }
    surfaces.end();
  }

  warmUp(): void {
    this.surfaces?.warmUp();
  }

  dispose(): void {
    for (const stop of this.unsubscribe) stop();
    for (const { sides } of this.shown.values()) for (const { ring } of sides) ring?.dispose();
    this.shown.clear();
    this.rings.dispose();
    this.surfaces?.dispose();
  }

  private create(portal: Portal): Shown {
    const side = (index: 0 | 1): Side => {
      const look = new MouthLook();
      look.mouth = portal.mouths[index];
      look.other = portal.mouths[index === 0 ? 1 : 0];
      look.kind = portal.kind;
      look.radius = portal.radius;
      look.color = PORTAL_COLORS[portal.kind];
      look.seed = (portal.id * 0.377 + index * 0.51) % 1;
      return {
        look,
        ring: portal.kind === 'gate' ? this.rings.create() : null,
        dust: new Emission(),
        hits: [new Vector4(0, 0, -10, 0), new Vector4(0, 0, -10, 0)],
        nextHit: 0,
      };
    };
    const shown: Shown = {
      portal,
      sides: [side(0), side(1)],
      open: 0,
      // Rings that were locked before they were seen have always been asleep.
      shut: portal.isShut ? 1 : 0,
      surge: 0,
      closedAt: -1,
    };
    const [first, second] = shown.sides;
    first.look.otherRing = second.ring?.meshes ?? [];
    second.look.otherRing = first.ring?.meshes ?? [];
    if (portal.isShut) shown.open = 1;
    else for (const mouth of portal.mouths) this.tear(portal, mouth);
    return shown;
  }

  /** Moves the states on: opening, failing, locked, gone. */
  private advance(shown: Shown, now: number, dt: number): void {
    const { portal } = shown;
    if (shown.closedAt >= 0) shown.open = Math.max(0, shown.open - dt / CLOSE_SECONDS);
    else {
      // Before its time a portal is only a gap that strains to open.
      const wait = portal.opensAt - now;
      const limit = wait > 0 ? AJAR * (1 + 0.1 * Math.sin(now * 17)) : 1;
      if (shown.open < limit) shown.open = Math.min(limit, shown.open + dt / OPEN_SECONDS);
      else shown.open = damp(shown.open, limit, 0.1, dt);
    }
    const isShut = portal.isShut && shown.closedAt < 0;
    const step = dt / SHUT_SECONDS;
    shown.shut = Math.min(1, Math.max(0, shown.shut + (isShut ? step : -step)));
    shown.surge = Math.max(0, shown.surge - dt / 0.75);
  }

  private describe({ portal, sides, open, shut, surge }: Shown, now: number): void {
    // About to fail: the opening shivers and its light stutters.
    const failing = Math.min(1, Math.max(0, 1 - (portal.closesAt - now) / FAILING_SECONDS));
    const stutter = Math.max(0, Math.sin(now * 31) * Math.sin(now * 47 + 1));
    for (const { look, hits } of sides) {
      look.open = open * (1 - 0.16 * failing * stutter);
      look.shut = shut;
      look.surge = surge;
      look.power = 1 + failing * (0.5 - 1.1 * stutter);
      hits.forEach((hit, i) => {
        look.ripples[i]?.set(hit.x, hit.y, now - hit.z, now - hit.z < 1.2 ? hit.w : 0);
      });
      if (!portal.focus) {
        look.lamp = null;
        continue;
      }
      // Only the front mouth leads to the weak spot; seen from the back one is standing there.
      const { mouth } = look;
      const isWayIn = mouth !== null && Vector3.Distance(portal.focus, mouth.position) > WAY_IN;
      const pulse = 0.75 + 0.25 * Math.sin(now * 7);
      look.lamp ??= { position: portal.focus, radius: 15, color: WEAK_SPOT, power: 0 };
      look.lamp.power = isWayIn ? 2.2 * pulse * open : 0;
    }
  }

  private isInSight(place: Vector3, radius: number): boolean {
    const { eye, eyeForward } = this.context.kit.frame;
    place.subtractToRef(eye, offset);
    const ahead = Vector3.Dot(offset, eyeForward);
    if (ahead < -radius) return false;
    // A cone around the corners of the picture, wide enough for the widest view.
    const across = Math.sqrt(Math.max(0, offset.lengthSquared() - ahead * ahead));
    return across < Math.max(ahead, 0) * 1.45 + radius * 2.2;
  }

  /**
   * A ship that has just come out flies in front of the mouth, and the camera still behind it.
   * The camera looks through the opening then, so there is nothing to draw in it.
   */
  private isLookingThrough(mouth: PortalMouth, radius: number): boolean {
    const { eye } = this.context.kit.frame;
    eye.subtractToRef(mouth.position, offset);
    unrotateToRef(offset, mouth.rotation, offset);
    // The ship moves away from the mouth, on whichever side that is.
    unrotateToRef(this.context.world.player?.velocity ?? STILL, mouth.rotation, way);
    const side = way.z < 0 ? -1 : 1;
    return offset.z * side < 2 && Math.hypot(offset.x, offset.y) < radius * 1.3;
  }

  /** Light on everything around, and dust that is drawn in. */
  private shine(
    { portal, open, shut }: Shown,
    { dust }: Side,
    { position, rotation }: PortalMouth,
    distance: number,
    now: number,
    dt: number,
  ): void {
    const { kit } = this.context;
    const awake = open * (1 - shut);
    if (awake < 0.05 || distance > DUST_SIGHT) return;
    const { radius, kind } = portal;
    const color = PORTAL_COLORS[kind];
    const near = 1 - distance / DUST_SIGHT;
    kit.lights.flash(now, position, STILL, color, 5200 * awake * near, 0.07, 0.15);
    const { rng, sparks } = kit;
    const { spec } = sparks;
    for (let i = dust.due((kind === 'gate' ? 110 : 60) * awake * kit.density, dt); i > 0; i--) {
      const angle = rng.range(0, Math.PI * 2);
      const from = radius * rng.range(1.25, 1.9);
      const side = rng.next() < 0.5 ? -1 : 1;
      spec.life = rng.range(0.7, 1.3);
      // Along the ring and inwards, so that it arrives at the rim at the end of its life.
      local.set(Math.cos(angle) * from, Math.sin(angle) * from, side * radius * rng.range(0, 0.7));
      const swirl = 1.1 / spec.life;
      offset.set(
        (-local.x * 0.42) / spec.life - local.y * swirl * 0.6,
        (-local.y * 0.42) / spec.life + local.x * swirl * 0.6,
        -local.z / spec.life,
      );
      rotateToRef(local, rotation, spec.position).addInPlace(position);
      rotateToRef(offset, rotation, spec.velocity);
      spec.drift.setAll(0);
      spec.drag = 0.2;
      spec.width = rng.range(0.1, 0.22);
      spec.heat = 1;
      spec.curl = 0.01;
      setScaled(spec.tint, color, 0.55);
      spec.tintShare = 1;
      sparks.emit(now);
    }
  }

  // ---------------------------------------------------------------- moments

  /** Space gives way: a flash, and a shock in the plane of the opening. */
  private tear({ kind, radius }: Portal, { position }: PortalMouth): void {
    const { kit, vfx } = this.context;
    const { birth } = vfx;
    const color = PORTAL_COLORS[kind];
    flash(kit, birth, position, STILL, radius * 1.5, color, 5, 0.2);
    kit.lights.flash(birth, position, STILL, color, 60_000, 0.6);
    kit.distortion?.shock(birth, position, STILL, radius * 0.4, radius * 3.4, 0.6, 0.7, 0.1);
    sparkFan(kit, birth, position, STILL, {
      count: 70,
      direction: UP,
      spread: 40,
      slowest: 20,
      fastest: 190,
      shortest: 0.25,
      longest: 0.8,
      width: 0.14,
      tint: color,
      tintShare: 1,
      scatter: radius * 0.8,
    });
  }

  /** The opening falls shut. A built ring cannot take that: it breaks apart. */
  private collapse(portalId: number): void {
    const shown = this.shown.get(portalId);
    if (!shown || shown.closedAt >= 0) return;
    const { kit, vfx } = this.context;
    const { birth } = vfx;
    shown.closedAt = birth;
    const { portal, sides } = shown;
    const { radius, kind } = portal;
    const color = PORTAL_COLORS[kind];
    for (const [index, mouth] of portal.mouths.entries()) {
      const { position, rotation } = mouth;
      if (Vector3.Distance(position, kit.frame.eye) > 4000) continue;
      // Everything runs inwards and meets in the middle.
      kit.distortion?.shock(birth, position, STILL, radius * 2.4, 2, CLOSE_SECONDS, 0.9, 0.14);
      const end = birth + CLOSE_SECONDS * 0.8;
      flash(kit, end, position, STILL, radius * 1.1, color, 8, 0.18);
      kit.lights.flash(end, position, STILL, color, 90_000, 0.5);
      const { spec } = kit.glows;
      spec.kind = GlowKind.Shell;
      spec.position.copyFrom(position);
      spec.drift.setAll(0);
      spec.life = 0.55;
      spec.startSize = radius * 0.2;
      spec.endSize = radius * 2.6;
      spec.fade = 1.6;
      setScaled(spec.tint, color, 2.4);
      kit.glows.emit(end);
      const side = sides[index];
      if (!side?.ring) continue;
      side.ring.dispose();
      side.ring = null;
      for (let i = 0; i < 9; i++) {
        const angle = ((i + kit.rng.next() * 0.6) / 9) * Math.PI * 2;
        local.set(Math.cos(angle) * radius * 1.1, Math.sin(angle) * radius * 1.1, 0);
        rotateToRef(local, rotation, offset);
        offset.normalizeToRef(way);
        offset.addInPlace(position);
        chunks(kit, birth, offset, STILL, {
          kind: DebrisKind.Metal,
          count: 9,
          direction: way,
          spread: 1.1,
          speed: 34,
          size: 3.4,
          life: 4.5,
          tint: SURFACE_COLORS.metal,
          heat: 0.7,
          scatter: 6,
          trails: 1,
        });
        burstingSparks(kit, birth, offset, STILL, way, 1.4, kit.count(5), 90, 0.12);
        flash(kit, birth + i * 0.03, offset, STILL, 16, color, 5, 0.14);
      }
    }
  }

  private onPassage({ portalId, entityId, from, to, turn }: GameEvents['portalPassed']): void {
    const shown = this.shown.get(portalId);
    if (!shown) return;
    const { world, kit, vfx } = this.context;
    const entity = world.entity(entityId);
    shown.surge = 1;
    if (entity === world.player) {
      this.exit = mouthAt(world, to, shown.portal.radius * 1.5)?.mouth ?? null;
      this.exitUntil = vfx.birth + 2;
    }
    const { radius, kind } = shown.portal;
    const { birth } = vfx;
    const color = PORTAL_COLORS[kind];
    const velocity = entity?.velocity ?? STILL;
    const speed = Math.max(velocity.length(), 1);
    velocity.scaleToRef(1 / speed, way);
    // Going in it leaves a splash that runs back, coming out it drags light along with it.
    const inverse = turn.conjugate();
    way.rotateByQuaternionToRef(inverse, offset);
    offset.scaleInPlace(-1);
    for (const [place, direction, drift] of [
      [from, offset, STILL],
      [to, way, velocity.scale(0.75)],
    ] as const) {
      if (Vector3.Distance(place, kit.frame.eye) > 3500) continue;
      kit.lights.flash(birth, place, STILL, color, entity === world.player ? 1400 : 16_000, 0.45);
      sparkFan(kit, birth, place, drift, {
        count: 90,
        direction,
        spread: 0.8,
        slowest: 12,
        fastest: 130,
        shortest: 0.2,
        longest: 0.75,
        width: 0.09,
        tint: color,
        tintShare: 1,
        scatter: 7,
      });
      kit.distortion?.shock(birth, place, drift, 4, radius * 1.9, 0.45, 0.6, 0.1);
      // The player looks right into it: no flash there, see `Passages`.
      if (entity !== world.player) flash(kit, birth, place, drift, 24, color, 6, 0.14);
    }
  }

  /** A ring on the surface where the shot went in, and a spark where it comes out. */
  private onShot({ portalId, from, to, direction }: GameEvents['shotWarped']): void {
    const shown = this.shown.get(portalId);
    if (!shown) return;
    const { kit, vfx, world } = this.context;
    const { birth } = vfx;
    const { radius, kind } = shown.portal;
    const color = PORTAL_COLORS[kind];
    for (const place of [from, to]) {
      if (Vector3.Distance(place, kit.frame.eye) > RIPPLE_SIGHT) continue;
      const near = mouthAt(world, place, radius * 1.2);
      const side = shown.sides.find(({ look }) => look.mouth === near?.mouth);
      const mouth = side?.look.mouth;
      if (!side || !mouth) continue;
      place.subtractToRef(mouth.position, local);
      unrotateToRef(local, mouth.rotation, local);
      side.hits[side.nextHit % 2]?.set(local.x / radius, local.y / radius, birth, 1);
      side.nextHit++;
      flash(kit, birth, place, STILL, 5.5, color, 5, 0.09);
      forwardToRef(mouth.rotation, offset);
      sparkFan(kit, birth, place, STILL, {
        count: 7,
        direction: place === to ? direction : offset.scaleInPlace(-1),
        spread: 0.9,
        slowest: 10,
        fastest: 70,
        shortest: 0.12,
        longest: 0.35,
        width: 0.06,
        tint: color,
        tintShare: 1,
      });
    }
  }
}

const UP = new Vector3(0, 1, 0);
const STILL = new Vector3();
const offset = new Vector3();
const local = new Vector3();
const way = new Vector3();
