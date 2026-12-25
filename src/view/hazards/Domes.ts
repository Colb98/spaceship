import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import { ShieldProjector } from '@/gameplay/enemies/ShieldProjector';
import { rotateToRef, unrotateToRef } from '@/gameplay/mathUtils';
import type { ShieldDome } from '@/gameplay/ShieldDome';
import { DOME_HITS } from '@/vfx/EnergyDomes';
import type { DomeLook } from '@/vfx/EnergyDomes';
import { emitShieldImpact } from '@/vfx/impacts';
import type { Impact } from '@/vfx/impacts';
import { flash, setScaled } from '@/vfx/recipes';

import { Emission, placeOf } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';

const RISE_SECONDS = 1.3;
const FALL_SECONDS = 0.95;
/** Width of a cell as a share of the radius, and in metres at least. */
const CELL_SHARE = 0.075;
const SMALLEST_CELL = 9;
/** Radius of the hole that opens around the ship of the player, metres. */
const DOOR = 17;
/** Light of alien shields, a little colder than their guns. */
export const DOME_COLOR = new Color3(0.58, 0.36, 1);

interface Shown {
  readonly dome: ShieldDome;
  readonly look: DomeLook;
  nextHit: number;
  wasUp: boolean;
  /** The machine is gone for good. */
  isLost: boolean;
  readonly arcs: Emission;
}

/** Balls of energy over the machines of the fortress. They stop shots and let ships pass. */
export class Domes implements HazardView {
  private readonly shown = new Map<ShieldDome, Shown>();
  private wasInside = false;

  constructor(private readonly context: HazardContext) {}

  update(now: number, dt: number, blend: number): void {
    const { world, volumes, kit } = this.context;
    for (const dome of world.domes) {
      if (!this.shown.has(dome)) this.shown.set(dome, this.create(dome, now));
    }
    if (this.shown.size === 0) return;
    const { player } = world;
    if (player) placeOf(player, blend, ship);
    volumes.domes.setVisitor(player?.isAlive ? ship : null, DOOR);
    let isInside = false;
    for (const [dome, shown] of this.shown) {
      const { look } = shown;
      shown.isLost ||= !world.domes.includes(dome);
      const isUp = dome.isUp && !shown.isLost;
      if (isUp !== shown.wasUp) this.turn(shown, isUp);
      look.isRising = isUp;
      const step = isUp ? dt / RISE_SECONDS : -dt / FALL_SECONDS;
      look.presence = Math.min(1, Math.max(0, look.presence + step));
      if (shown.isLost && look.presence <= 0) {
        this.shown.delete(dome);
        continue;
      }
      look.center.copyFrom(dome.center);
      volumes.domes.add(look);
      this.feed(shown, now, dt);
      if (player && dome.contains(ship)) isInside = true;
    }
    if (isInside !== this.wasInside && player) {
      // Through the wall: it brushes over the hull, and that is all.
      this.wasInside = isInside;
      kit.lights.flash(now, ship, player.velocity, DOME_COLOR, 1600, 0.3, 0.4);
      kit.distortion?.shock(now, ship, player.velocity, 3, 26, 0.35, 0.4, 0.12);
      this.context.vfx.jolt({ aberration: 0.35, shake: 0.08 });
    }
  }

  /** Draws the hit on a dome where it was. True when it was one. */
  shows(event: GameEvents['hit']): boolean {
    if (event.surface !== 'shield') return false;
    const shown = this.findAt(event);
    if (!shown) return false;
    const { kit, vfx } = this.context;
    const { look, dome } = shown;
    event.position.subtractToRef(dome.center, local).normalize();
    unrotateToRef(local, look.rotation, local);
    look.hits[shown.nextHit % DOME_HITS]?.set(local.x, local.y, local.z, Math.max(vfx.birth, 1e-3));
    shown.nextHit++;
    impact.birth = vfx.birth;
    impact.position = event.position;
    impact.normal = event.normal;
    impact.direction = event.direction;
    impact.damage = event.damage;
    impact.severity = event.severity;
    emitShieldImpact(kit, impact, DOME_COLOR);
    return true;
  }

  /** The shield of a projector is its dome, not a bubble around the mast. */
  owns({ entityId }: GameEvents['shieldChanged']): boolean {
    return this.context.world.entity(entityId) instanceof ShieldProjector;
  }

  private create(dome: ShieldDome, now: number): Shown {
    const { radius } = dome;
    const up = new Vector3(0, 1, 0);
    // The frame of the shell points from the machine to its crown: that is where it opens last.
    const machine = this.context.world.entity(dome.ownerId);
    const rotation = new Quaternion();
    if (machine) {
      rotateToRef(up, machine.rotation, local);
      Quaternion.FromUnitVectorsToRef(up, local.normalize(), rotation);
    }
    return {
      dome,
      look: {
        center: dome.center.clone(),
        rotation,
        extents: new Vector3(radius, radius, radius),
        color: DOME_COLOR,
        power: 1.15,
        cell: Math.max(SMALLEST_CELL, radius * CELL_SHARE),
        // What stands when the mission begins has always been there.
        presence: dome.isUp && now < 3 ? 1 : 0,
        isRising: true,
        seed: (dome.ownerId * 0.37) % 1,
        hits: Array.from({ length: DOME_HITS }, () => new Vector4()),
      },
      nextHit: 0,
      wasUp: dome.isUp,
      isLost: false,
      arcs: new Emission(),
    };
  }

  private findAt({ position, targetId }: GameEvents['hit']): Shown | null {
    for (const shown of this.shown.values()) {
      const { center, radius, ownerId } = shown.dome;
      if (ownerId !== targetId) continue;
      if (Math.abs(Vector3.Distance(center, position) - radius) < 6) return shown;
    }
    return null;
  }

  private turn(shown: Shown, isUp: boolean): void {
    shown.wasUp = isUp;
    const { kit, vfx, world } = this.context;
    const { dome } = shown;
    const machine = world.entity(dome.ownerId);
    const { birth } = vfx;
    if (machine) flash(kit, birth, machine.position, STILL, dome.radius * 0.3, DOME_COLOR, 7, 0.25);
    kit.lights.flash(birth, dome.center, STILL, DOME_COLOR, 9 * dome.radius ** 2, 0.8, 0.5);
    if (!isUp) burstShell(this.context, shown.look, FALL_SECONDS);
  }

  /** Now and then the machine throws a new arc at the shell it holds up. */
  private feed({ dome, look, arcs }: Shown, now: number, dt: number): void {
    const { kit, world } = this.context;
    const machine = world.entity(dome.ownerId);
    if (!machine?.isAlive || look.presence < 0.5) return;
    if (Vector3.Distance(dome.center, kit.frame.eye) > 1400) return;
    const { lightning, rng } = kit;
    const { spec } = lightning;
    for (let i = arcs.due(5, dt); i > 0; i--) {
      kit.anyDirectionToRef(local);
      rotateToRef(TIP, machine.rotation, spec.from).addInPlace(machine.position);
      local.scaleToRef(dome.radius * 0.99, spec.to).addInPlace(dome.center);
      spec.width = 0.16;
      spec.wander = 12;
      spec.arms = 0.3;
      spec.life = rng.range(0.16, 0.34);
      setScaled(spec.tint, DOME_COLOR, 3.2);
      lightning.emit(now);
    }
  }
}

/**
 * A shell of energy fails: its cells break into splinters of light, from the crown down like the
 * cells themselves, and drift outwards.
 */
export function burstShell(
  { kit, vfx }: HazardContext,
  { center, rotation, extents }: Pick<DomeLook, 'center' | 'rotation' | 'extents'>,
  seconds: number,
  drift: Vector3 = STILL,
): void {
  const { birth } = vfx;
  const { rng } = kit;
  const reach = Math.max(extents.x, extents.y, extents.z);
  kit.distortion?.shock(birth, center, drift, reach, reach * 1.5, 0.7, 0.6, 0.05);
  const { spec } = kit.sparks;
  for (let i = kit.count(420); i > 0; i--) {
    kit.anyDirectionToRef(crown);
    crown.multiplyToRef(extents, local);
    rotateToRef(local, rotation, spec.position).addInPlace(center);
    rotateToRef(crown, rotation, spec.velocity).scaleInPlace(rng.range(6, 60));
    spec.drift.copyFrom(drift);
    spec.drag = 1.1;
    spec.life = rng.range(0.5, 1.5);
    spec.width = rng.range(0.2, 0.5) * Math.min(1, reach / 180);
    spec.heat = 1;
    spec.curl = 0.05;
    setScaled(spec.tint, DOME_COLOR, 0.9);
    spec.tintShare = 1;
    kit.sparks.emit(birth + (0.5 - 0.5 * crown.y) * seconds * 0.6);
  }
}

/** The crystal at the top of a shield projector. */
const TIP = new Vector3(0, 24, 0);
const STILL = new Vector3();
const ship = new Vector3();
const local = new Vector3();
const crown = new Vector3();
const impact: Impact = {
  birth: 0,
  position: STILL,
  normal: STILL,
  direction: STILL,
  drift: STILL,
  surface: 'shield',
  damage: 'kinetic',
  faction: 'alien',
  severity: 0,
};
