import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import type { PortalKind } from '@/gameplay/PortalSystem';
import { emitDischarge } from '@/vfx/electric';
import { GlowKind } from '@/vfx/Glows';
import { flash, setScaled, sparkFan } from '@/vfx/recipes';
import { RingKind } from '@/vfx/Rings';

import type { HazardContext, HazardView } from './HazardContext';
import { PORTAL_COLORS } from './portals/Portals';

/** Seconds in which the light of a passage falls behind the ship. */
const TUNNEL_SECONDS = 0.6;
/** Places of the rings of light behind an exit, metres. */
const TUNNEL_RINGS = [55, 125, 210, 310] as const;
const MOTES = 80;

interface Tunnel {
  readonly from: Vector3;
  readonly course: Vector3;
  radius: number;
  birth: number;
  kind: PortalKind;
}

/**
 * The moment in which the player flies through a portal, or changes places with the Riftweaver.
 * It is short, and its light runs along the new course: the eye finds its way at once.
 */
export class Passages implements HazardView {
  private readonly tunnel: Tunnel = {
    from: new Vector3(),
    course: new Vector3(0, 0, 1),
    radius: 0,
    birth: -10,
    kind: 'gate',
  };
  private readonly unsubscribe: () => void;

  constructor(private readonly context: HazardContext) {
    this.unsubscribe = context.world.events.on('portalPassed', (event) => {
      if (event.portalId === 0) this.swap(event);
      else if (event.entityId === context.world.player?.id) this.pass(event);
    });
  }

  update(now: number): void {
    const { tunnel, context } = this;
    const x = (now - tunnel.birth) / TUNNEL_SECONDS;
    if (x < 0 || x >= 1) return;
    const { rings } = context.volumes;
    const color = PORTAL_COLORS[tunnel.kind];
    for (const [i, distance] of TUNNEL_RINGS.entries()) {
      // One after the other they flare up ahead of the ship and widen as it nears.
      const y = x * 1.5 - i * 0.12;
      if (y <= 0 || y >= 1) continue;
      tunnel.course.scaleToRef(distance, at).addInPlace(tunnel.from);
      const power = Math.sin(y * Math.PI) * (0.55 - i * 0.09);
      rings.add(
        RingKind.Line,
        at,
        tunnel.course,
        tunnel.radius * (0.62 + 0.3 * y),
        color,
        power,
        0.012,
      );
    }
  }

  dispose(): void {
    this.unsubscribe();
  }

  private pass({ portalId, to, from }: GameEvents['portalPassed']): void {
    const { world, vfx, kit } = this.context;
    const portal = world.portals.find(portalId);
    const { player } = world;
    if (!portal || !player) return;
    const { tunnel } = this;
    const { birth } = vfx;
    const color = PORTAL_COLORS[portal.kind];
    const speed = Math.max(player.velocity.length(), 1);
    tunnel.from.copyFrom(to);
    player.velocity.scaleToRef(1 / speed, tunnel.course);
    tunnel.radius = portal.radius;
    tunnel.birth = birth;
    tunnel.kind = portal.kind;
    tunnel.course.scaleToRef(-1, back);
    vfx.jolt({ shake: 0.32, aberration: 0.75, exposure: 0.1, rush: 0.8, direction: back });
    kit.distortion?.shock(birth, to, player.velocity, 3, 34, 0.35, 0.55, 0.12);

    // A skin of light that the hull has torn off the surface.
    const { spec } = kit.glows;
    spec.kind = GlowKind.Shell;
    spec.position.copyFrom(to);
    spec.drift.copyFrom(player.velocity);
    spec.life = 0.32;
    spec.startSize = 7;
    spec.endSize = 25;
    spec.fade = 1.6;
    spec.heatShare = 0;
    setScaled(spec.tint, color, 2.6);
    kit.glows.emit(birth);
    // Motes of light that hang along the course. Flying past them shows how fast the ship is.
    const { sparks, rng } = kit;
    const { spec: mote } = sparks;
    for (let i = kit.count(MOTES); i > 0; i--) {
      tunnel.course.scaleToRef(rng.range(10, 60 + speed * 1.1), mote.position).addInPlace(to);
      kit.anyDirectionToRef(at);
      Vector3.CrossToRef(at, tunnel.course, mote.velocity);
      mote.velocity.normalize().scaleToRef(rng.range(9, 34), at);
      mote.position.addInPlace(at);
      mote.velocity.scaleInPlace(rng.range(1, 7));
      mote.drift.setAll(0);
      mote.drag = 1;
      mote.life = rng.range(0.35, 1);
      mote.width = rng.range(0.04, 0.1);
      mote.heat = 1;
      mote.curl = 0;
      setScaled(mote.tint, color, 0.8);
      mote.tintShare = 1;
      sparks.emit(birth);
    }
    // Whoever watches from the other side sees a splash where the ship went in.
    flash(kit, birth, from, STILL, 14, color, 4, 0.12);
  }

  /** Two bodies trade places: space snaps shut at one end and bursts open at the other. */
  private swap({ entityId, from, to }: GameEvents['portalPassed']): void {
    const { world, vfx, kit } = this.context;
    const { birth } = vfx;
    const entity = world.entity(entityId);
    const size = Math.min(70, Math.max(18, (entity?.boundingRadius ?? 10) * 0.8));
    const color = PORTAL_COLORS.thread;
    if (entity !== world.player) {
      flash(kit, birth, to, STILL, size * 2.2, color, 8, 0.2);
      emitDischarge(kit, birth, to, size * 2, STILL, color);
      return;
    }
    vfx.jolt({ shake: 0.75, aberration: 1.3, exposure: 0.3, rush: 1 });
    kit.distortion?.shock(birth, to, STILL, 90, 3, 0.4, 1, 0.14);
    kit.lights.flash(birth, to, STILL, color, 5000, 0.6);
    sparkFan(kit, birth, to, entity.velocity, {
      count: 130,
      direction: UP,
      spread: 40,
      slowest: 15,
      fastest: 150,
      shortest: 0.25,
      longest: 0.9,
      width: 0.09,
      tint: color,
      tintShare: 1,
      scatter: 16,
    });
    // Threads hang between the two places for a moment.
    const { spec } = kit.lightning;
    for (let i = 0; i < 5; i++) {
      kit.anyDirectionToRef(at).scaleInPlace(30);
      from.addToRef(at, spec.from);
      to.subtractToRef(at, spec.to);
      spec.width = 0.35;
      spec.wander = 14;
      spec.arms = 0.2;
      spec.life = kit.rng.range(0.25, 0.55);
      setScaled(spec.tint, color, 7);
      kit.lightning.emit(birth + i * 0.03);
    }
  }
}

const UP = new Vector3(0, 1, 0);
const STILL = new Vector3();
const at = new Vector3();
const back = new Vector3();
