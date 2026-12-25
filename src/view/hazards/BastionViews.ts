import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import { PartState } from '@/contracts/parts';
import type { Telegraph } from '@/contracts/telegraph';
import {
  BAR_RADIUS,
  BAR_SPACING,
  Bastion,
  BLAST_RADIUS,
  REACTOR_HEIGHT,
  REACTORS,
  TRENCH,
} from '@/gameplay/enemies/Bastion';
import { GunTower } from '@/gameplay/enemies/GunTower';
import { clamp, damp, rotateToRef } from '@/gameplay/mathUtils';
import { emitExplosion } from '@/vfx/explosions';
import { FlipbookLayer } from '@/vfx/flipbooks';
import { ShaftKind } from '@/vfx/LightShafts';
import { FACTION_COLORS } from '@/vfx/palette';
import { flash, setScaled, sparkFan } from '@/vfx/recipes';
import { RingKind } from '@/vfx/Rings';
import { ShellKind } from '@/vfx/Shells';

import { fellFortress, HULL_SECONDS } from './fortressFall';
import { Emission } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';
import type { Pulses } from './Pulses';

const REACTOR_RADIUS = 19;
/** Radius of the ball that a venting reactor fills, as in the simulation. */
const VENT_RADIUS = 175;
/** Radius of the beam that burns one half of the trench, as in the simulation. */
const BURN_RADIUS = 28;
/** Seconds of the collapse in which the glow of the trench grows to its full strength. */
const COLLAPSE_SECONDS = 20;
/** Speed at which flying between the walls feels as fast as it is, metres per second. */
const TRENCH_RUSH = 85;

interface Reactor {
  power: number;
  readonly smoke: Emission;
}

/**
 * The fortress from the inside: caged suns that lie open one after the other, walls of laser,
 * fire that runs down the trench, and the end of it all.
 */
export class BastionViews implements HazardView {
  /** What the walls add to the feeling of speed while the ship flies in the trench. */
  rush = 0;
  private readonly forts: readonly Bastion[];
  private readonly reactors = new Map<string, Reactor>();
  private readonly motes = new Emission();
  private readonly ruin = new Emission();
  private rumble = 0;

  constructor(
    private readonly context: HazardContext,
    private readonly pulses: Pulses,
  ) {
    this.forts = context.roster.of(Bastion);
  }

  update(now: number, dt: number): void {
    const [fort] = this.forts;
    const { player } = this.context.world;
    const pilot = player?.isAlive ? player : null;
    const isInside = Boolean(fort?.isAlive && pilot && fort.isInTrench(pilot.position, 10));
    this.rush = damp(this.rush, isInside ? TRENCH_RUSH : 0, 0.5, dt);
    if (!fort?.isAlive) return;
    const doom = fort.isCollapsing ? clamp(1 - (fort.blowsAt - now) / COLLAPSE_SECONDS, 0, 1) : 0;
    this.showReactors(fort, doom, now, dt);
    this.showWalls(fort, now);
    if (isInside && pilot) this.streamMotes(fort, pilot.position, pilot.velocity, now, dt);
    if (fort.isCollapsing) this.fallApart(fort, doom, now, dt);
  }

  // --------------------------------------------------------------- landings

  /** The great blasts of the fortress are more than a ball of fire. */
  claims({ shape, ownerId }: Telegraph): boolean {
    const fort = this.context.world.entity(ownerId);
    if (!(fort instanceof Bastion) || shape.kind !== 'sphere') return false;
    if (shape.radius === BLAST_RADIUS) {
      fellFortress(this.context, this.pulses, fort);
      return true;
    }
    if (shape.radius === VENT_RADIUS) {
      this.vent(fort, shape.center);
      return true;
    }
    return false;
  }

  /**
   * `fellFortress` has already begun: the hull goes when its fire is thick enough to hide it, and
   * the towers go with it. Twelve more explosions would only push that fire out of the buffers.
   */
  shatters({ entityId }: GameEvents['explosion']): boolean {
    const { world, vfx } = this.context;
    const entity = world.entity(entityId);
    if (entity instanceof Bastion) return true;
    if (!(entity instanceof GunTower)) return false;
    // The simulation takes the towers away before it reports the end of the fortress itself.
    const isLost = this.forts.some(({ towers, blowsAt, isCollapsing }) => {
      return isCollapsing && world.time >= blowsAt - 0.1 && towers.includes(entity);
    });
    if (!isLost) return false;
    vfx.later(HULL_SECONDS, () => {
      vfx.burstHull(entityId);
    });
    return true;
  }

  draws({ ownerId, origin, end, radius, seconds, damage }: GameEvents['beamFired']): boolean {
    const { world, vfx, kit } = this.context;
    const fort = world.entity(ownerId);
    if (!(fort instanceof Bastion)) return false;
    end.subtractToRef(origin, way);
    const length = way.length();
    way.scaleInPlace(1 / Math.max(length, 1));
    const { birth } = vfx;
    if (damage === 'laser' && radius === BAR_RADIUS) {
      // Thinner than usual, or the glow of its neighbours would fill the gap in the wall.
      vfx.fireBeam(origin, way.clone(), length, radius * 0.55, LASER, seconds);
      for (const [place, sign] of [
        [origin, 1],
        [end, -1],
      ] as const) {
        flash(kit, birth, place, STILL, 26, LASER, 6, 0.18);
        way.scaleToRef(sign, offset);
        sparkFan(kit, birth, place, STILL, {
          count: 34,
          direction: offset,
          spread: 1.2,
          slowest: 15,
          fastest: 110,
          shortest: 0.2,
          longest: 0.8,
          width: 0.1,
          tint: LASER,
          tintShare: 0.7,
        });
      }
      Vector3.LerpToRef(origin, end, 0.5, at);
      kit.lights.flash(birth, at, STILL, LASER, 26_000, seconds);
      vfx.feelBeam(origin, way, length, radius);
      return true;
    }
    if (radius === BURN_RADIUS) {
      this.burn(origin, end, seconds);
      return true;
    }
    return false;
  }

  /** Fire that rolls down one half of the trench and leaves the other one free. */
  private burn(origin: Vector3, end: Vector3, seconds: number): void {
    const { vfx, kit } = this.context;
    const { birth } = vfx;
    const { rng, puffs } = kit;
    const direction = end.subtract(origin);
    const length = direction.length();
    direction.scaleInPlace(1 / length);
    vfx.fireBeam(origin, direction, length, BURN_RADIUS * 0.3, FIRE, seconds * 0.6);
    const { spec } = puffs;
    const pieces = Math.round(78 * Math.max(kit.density, 0.6));
    for (let i = 0; i < pieces; i++) {
      const x = (i + rng.next()) / pieces;
      direction.scaleToRef(length * x, spec.position).addInPlace(origin);
      kit.anyDirectionToRef(offset).scaleInPlace(rng.range(0, 14));
      spec.position.addInPlace(offset);
      direction.scaleToRef(rng.range(60, 150), spec.velocity);
      spec.velocity.addInPlace(offset);
      spec.drift.setAll(0);
      spec.layer = rng.next() < 0.6 ? FlipbookLayer.FireballA : FlipbookLayer.FireballB;
      spec.from = 0;
      spec.to = 0.95;
      spec.drag = 1.8;
      spec.life = rng.range(0.7, 1.25);
      spec.startSize = rng.range(18, 26);
      spec.endSize = rng.range(32, 46);
      spec.angle = rng.range(0, Math.PI * 2);
      spec.spin = rng.range(-0.6, 0.6);
      spec.isMirrored = rng.next() < 0.5;
      spec.tint.set(0.05, 0.046, 0.045);
      spec.opacity = 0.9;
      spec.heat = 1.25;
      spec.cooling = 0.14;
      spec.power = 14;
      spec.erosion = 0.95;
      // The front of the fire takes a moment from one end to the other.
      puffs.emit(birth + x * 0.42);
    }
    for (let i = 0; i < 6; i++) {
      direction.scaleToRef(length * ((i + 0.5) / 6), at).addInPlace(origin);
      kit.lights.flash(birth + (i / 6) * 0.42, at, STILL, FIRE, 90_000, 0.9, 0.4);
    }
    vfx.feelBeam(origin, direction, length, BURN_RADIUS);
  }

  /** The battered reactor lets go: white-hot gas that fills the trench around it. */
  private vent(fort: Bastion, center: Vector3): void {
    const { vfx, kit } = this.context;
    const { birth } = vfx;
    const { rng, puffs } = kit;
    flash(kit, birth, center, STILL, 120, REACTOR, 8, 0.25);
    kit.lights.flash(birth, center, STILL, REACTOR, 200_000, 0.9, 0.3);
    kit.distortion?.shock(birth, center, STILL, 20, VENT_RADIUS * 1.05, 0.55, 1, 0.09);
    this.pulses.add(ShellKind.Skin, center, null, REACTOR, 0.6, REACTOR_RADIUS, VENT_RADIUS, 2.2);
    const { spec } = puffs;
    for (let i = kit.count(44); i > 0; i--) {
      kit.anyDirectionToRef(offset);
      // The walls leave it two ways out: along the trench, and up.
      rotateToRef(ALONG, fort.rotation, way);
      way.scaleInPlace(Math.sign(Vector3.Dot(way, offset)) * rng.range(0.4, 1.1));
      offset.addInPlace(way).normalize();
      offset.scaleToRef(REACTOR_RADIUS * 0.7, spec.position).addInPlace(center);
      offset.scaleToRef(rng.range(120, 330), spec.velocity);
      spec.drift.setAll(0);
      spec.layer = rng.next() < 0.5 ? FlipbookLayer.SmokeA : FlipbookLayer.FireballB;
      spec.from = rng.range(0, 0.15);
      spec.to = 0.95;
      spec.drag = 2.4;
      spec.life = rng.range(0.7, 1.5);
      spec.startSize = rng.range(14, 24);
      spec.endSize = rng.range(44, 76);
      spec.angle = rng.range(0, Math.PI * 2);
      spec.spin = rng.range(-0.5, 0.5);
      spec.isMirrored = rng.next() < 0.5;
      spec.tint.set(0.62, 0.52, 0.42);
      spec.opacity = 0.42;
      spec.heat = 0.9;
      spec.cooling = 0.5;
      spec.power = 7;
      spec.erosion = 1;
      puffs.emit(birth + rng.next() * 0.22);
    }
    sparkFan(kit, birth, center, STILL, {
      count: 260,
      direction: UP,
      spread: 40,
      slowest: 60,
      fastest: 420,
      shortest: 0.3,
      longest: 1.1,
      width: 0.3,
      heat: 1.15,
      drag: 2,
      scatter: REACTOR_RADIUS,
    });
    vfx.feelBlast(center, 70, 0.9);
  }

  // --------------------------------------------------------------- standing

  private showReactors(fort: Bastion, doom: number, now: number, dt: number): void {
    const { volumes, kit } = this.context;
    const { rings, shells } = volumes;
    const open = fort.openReactor;
    for (const [index, { id, z }] of REACTORS.entries()) {
      let reactor = this.reactors.get(id);
      if (!reactor) {
        reactor = { power: index === 0 ? 1 : 0.15, smoke: new Emission() };
        this.reactors.set(id, reactor);
      }
      core.set(0, REACTOR_HEIGHT, z);
      rotateToRef(core, fort.rotation, core).addInPlace(fort.position);
      const far = Vector3.Distance(core, kit.frame.eye);
      if (fort.parts.stateOf(id) === PartState.Broken) {
        this.smoulder(reactor, far, doom, now, dt);
        continue;
      }
      const isOpen = open?.id === id;
      reactor.power = damp(reactor.power, isOpen ? 1 : 0.15, 0.7, dt);
      const strain = isOpen ? fort.pressure : 0;
      const condition = fort.parts.conditionOf(id);
      // A caged sun: calm while it is shut, and more and more unsteady the more it is hurt.
      const shiver = (0.06 + 0.2 * strain + 0.16 * (1 - condition)) * Math.sin(now * 41 + index);
      const power = reactor.power * (1 + 0.1 * Math.sin(now * 2.7 + index * 2) + shiver);
      Color3.LerpToRef(REACTOR, WHITE_HOT, strain * 0.7, color);
      rings.flare(
        core,
        (30 + 26 * reactor.power + 24 * strain) * (1 + shiver),
        color,
        1.15 * power,
      );
      shells.add(ShellKind.Skin, core, REACTOR_RADIUS * (0.97 + 0.04 * power), color, 1.7 * power);
      kit.lights.flash(now, core, STILL, color, 24_000 * power * (1 + strain), 0.07, 0.15);
      if (!isOpen || far > 1500) continue;
      kit.frame.eye.subtractToRef(core, way).normalize();
      rings.add(RingKind.Iris, core, way, 29, WEAK_SPOT, 0.75, 0.022, condition, now * 0.22);
      if (kit.rng.next() < dt * (9 + 40 * strain)) this.flareOut(core, strain, now);
      if (strain > 0.25) this.leak(core, strain, now, dt);
    }
  }

  /** A prominence: an arc of plasma that leaves the reactor and falls back into it. */
  private flareOut(center: Vector3, strain: number, now: number): void {
    const { kit } = this.context;
    const { rng, lightning } = kit;
    const { spec } = lightning;
    kit.anyDirectionToRef(way);
    way.scaleToRef(REACTOR_RADIUS * 0.95, spec.from).addInPlace(center);
    kit.aroundToRef(way, 0.7, offset);
    offset.scaleToRef(REACTOR_RADIUS * rng.range(1.3, 1.7 + strain), spec.to).addInPlace(center);
    spec.width = 0.35;
    spec.wander = 6;
    spec.arms = 0.5;
    spec.life = rng.range(0.12, 0.3);
    setScaled(spec.tint, REACTOR, 7);
    lightning.emit(now);
  }

  /** Steam hisses out of the seams before it vents: the sign to keep away. */
  private leak(center: Vector3, strain: number, now: number, dt: number): void {
    const { kit } = this.context;
    const { rng, puffs } = kit;
    if (rng.next() > dt * 34 * strain) return;
    const { spec } = puffs;
    kit.anyDirectionToRef(way);
    way.scaleToRef(REACTOR_RADIUS, spec.position).addInPlace(center);
    way.scaleToRef(rng.range(40, 90), spec.velocity);
    spec.drift.setAll(0);
    spec.layer = FlipbookLayer.SmokeA;
    spec.from = rng.range(0, 0.2);
    spec.to = 0.95;
    spec.drag = 2.4;
    spec.life = rng.range(0.5, 1);
    spec.startSize = 4;
    spec.endSize = rng.range(14, 24);
    spec.angle = rng.range(0, Math.PI * 2);
    spec.spin = rng.range(-1, 1);
    spec.isMirrored = rng.next() < 0.5;
    spec.tint.set(0.8, 0.72, 0.62);
    spec.opacity = 0.34;
    spec.heat = 0;
    spec.power = 0;
    spec.erosion = 1;
    puffs.emit(now);
  }

  /** A broken reactor burns out: fire in the cage, and smoke that rises out of the trench. */
  private smoulder({ smoke }: Reactor, far: number, doom: number, now: number, dt: number): void {
    const { kit, volumes } = this.context;
    const flicker = 0.6 + 0.4 * Math.sin(now * 13) * Math.sin(now * 7.3);
    volumes.rings.flare(core, 34 + 40 * doom, FIRE, (0.35 + 1.3 * doom) * flicker);
    kit.lights.flash(now, core, STILL, FIRE, (9000 + 60_000 * doom) * flicker, 0.07, 0.3);
    if (far > 1700) return;
    const { rng, puffs } = kit;
    const { spec } = puffs;
    for (let i = smoke.due(9 + 10 * doom, dt); i > 0; i--) {
      const isFire = rng.next() < 0.45;
      kit.anyDirectionToRef(offset).scaleInPlace(rng.range(2, 12));
      spec.position.copyFrom(core).addInPlace(offset);
      spec.velocity.set(rng.range(-6, 6), rng.range(22, 48), rng.range(-6, 6));
      spec.drift.setAll(0);
      spec.layer = isFire ? FlipbookLayer.FireballA : FlipbookLayer.SmokeA;
      spec.from = isFire ? 0 : rng.range(0.1, 0.3);
      spec.to = 0.95;
      spec.drag = 0.6;
      spec.life = isFire ? rng.range(0.5, 1) : rng.range(1.6, 3);
      spec.startSize = rng.range(8, 13);
      spec.endSize = rng.range(20, 40);
      spec.angle = rng.range(0, Math.PI * 2);
      spec.spin = rng.range(-0.5, 0.5);
      spec.isMirrored = rng.next() < 0.5;
      spec.tint.set(0.05, 0.047, 0.045);
      spec.opacity = isFire ? 0.85 : 0.42;
      spec.heat = isFire ? 1 : 0.25;
      spec.cooling = 0.6;
      spec.power = 8;
      spec.erosion = 0.95;
      puffs.emit(now);
    }
  }

  /**
   * The emitters of a laser wall heat up behind the red bars, and two cool lines frame the gap:
   * that is where the way goes through.
   */
  private showWalls(fort: Bastion, now: number): void {
    const { world, volumes } = this.context;
    walls.clear();
    for (const { shape, ownerId, landsAt, startsAt } of world.telegraphs.active) {
      if (ownerId !== fort.id || shape.kind !== 'beam' || shape.radius !== BAR_RADIUS) continue;
      const x = clamp((now - startsAt) / Math.max(landsAt - startsAt, 0.1), 0, 1);
      shape.direction.scaleToRef(shape.length, end).addInPlace(shape.origin);
      for (const place of [shape.origin, end]) {
        volumes.rings.flare(place, 9 + 15 * x * x, LASER, 0.5 + 2.2 * x * x);
      }
      local.copyFrom(fort.toLocal(shape.origin));
      const isUpright = shape.length < TRENCH.halfWidth * 2 - 1;
      const key = Math.round(local.z);
      let wall = walls.get(key);
      if (!wall) {
        wall = { z: local.z, isUpright, taken: 0, x };
        walls.set(key, wall);
      }
      const shift = isUpright ? local.x : (local.y - TRENCH.height / 2) / 0.75;
      wall.taken |= 1 << (Math.round(shift / BAR_SPACING) + 2);
    }
    for (const wall of walls.values()) this.frameGap(fort, wall, now);
  }

  private frameGap(fort: Bastion, { z, isUpright, taken, x }: Wall, now: number): void {
    const free = [0, 1, 2, 3, 4].filter((bar) => (taken & (1 << bar)) === 0);
    const first = free[0];
    const last = free.at(-1);
    if (first === undefined || last === undefined) return;
    const { threads } = this.context.volumes;
    const edges = [(first - 2.5) * BAR_SPACING + 6, (last - 1.5) * BAR_SPACING - 6];
    const pulse = 0.7 + 0.3 * Math.sin(now * 9);
    for (const [i, edge] of edges.entries()) {
      if (isUpright) {
        from.set(edge, 4, z);
        end.set(edge, TRENCH.height - 4, z);
      } else {
        const y = TRENCH.height / 2 + edge * 0.75;
        from.set(-TRENCH.halfWidth + 4, y, z);
        end.set(TRENCH.halfWidth - 4, y, z);
      }
      from.copyFrom(fort.toWorld(from));
      end.copyFrom(fort.toWorld(end));
      threads
        .style(0.32, 0, 0, i === 0 ? 2.5 : -2.5, 17)
        .add(from, end, SAFE, (0.5 + 1.1 * x) * pulse, i * 0.5);
    }
  }

  /** Grit and sparks that hang between the walls: without them nobody sees how fast it goes. */
  private streamMotes(
    fort: Bastion,
    ship: Vector3,
    velocity: Vector3,
    now: number,
    dt: number,
  ): void {
    const { kit } = this.context;
    const { rng, sparks } = kit;
    const speed = velocity.length();
    if (speed < 12) return;
    velocity.scaleToRef(1 / speed, way);
    const { spec } = sparks;
    for (let i = this.motes.due(Math.min(150, speed * 1.3) * kit.density, dt); i > 0; i--) {
      way.scaleToRef(rng.range(50, 90 + speed * 1.2), at).addInPlace(ship);
      local.copyFrom(fort.toLocal(at));
      local.x = rng.range(-TRENCH.halfWidth + 3, TRENCH.halfWidth - 3);
      local.y = rng.range(3, TRENCH.height + 6);
      if (Math.abs(local.z) > TRENCH.halfLength) continue;
      spec.position.copyFrom(fort.toWorld(local));
      spec.velocity.set(rng.range(-3, 3), rng.range(1, 9), rng.range(-3, 3));
      spec.drift.setAll(0);
      spec.drag = 0.2;
      spec.life = rng.range(1, 2.2);
      spec.width = rng.range(0.03, 0.085);
      const isEmber = rng.next() < 0.4;
      spec.heat = isEmber ? 0.85 : 1;
      spec.curl = 0.05;
      spec.tint.copyFrom(GRIT);
      spec.tintShare = isEmber ? 0 : 1;
      sparks.emit(now);
    }
  }

  /** After the last reactor: light breaks out of the trench, and the hull bursts from place to place. */
  private fallApart(fort: Bastion, doom: number, now: number, dt: number): void {
    const { volumes, kit, vfx, world } = this.context;
    const { rng } = kit;
    // Pillars of light stand over the dead reactors and grow until the end.
    rotateToRef(UP, fort.rotation, way);
    for (const [index, { z }] of REACTORS.entries()) {
      const late = clamp(doom * 1.35 - index * 0.12, 0, 1);
      if (late <= 0.02) continue;
      local.set(0, 6, z);
      const flicker = 1 + 0.16 * Math.sin(now * (17 + index * 5)) * Math.sin(now * 29);
      volumes.shafts.add(
        ShaftKind.Ray,
        fort.toWorld(local),
        way,
        // Long enough to fade out on its own instead of ending in a line.
        6500,
        6 + 15 * late,
        60 + 120 * late,
        REACTOR,
        (0.18 + 0.75 * late) * flicker,
        late,
        index * 0.9,
      );
    }
    this.rumble += dt;
    if (this.rumble > 0.12) {
      this.rumble = 0;
      const { player } = world;
      if (player && Vector3.Distance(player.position, fort.position) < 1100) {
        vfx.jolt({ shake: 0.05 + 0.12 * doom });
      }
    }
    for (let i = this.ruin.due(1.6 + 6 * doom, dt); i > 0; i--) {
      // On the outer hull and along the edges, where the simulation does not strike.
      const side = rng.next() < 0.5 ? -1 : 1;
      const isEdge = rng.next() < 0.5;
      local.set(
        side * (isEdge ? rng.range(66, 120) : 184),
        isEdge ? 101 : rng.range(-50, 90),
        rng.range(-440, 440),
      );
      const size = rng.range(7, 13 + 16 * doom);
      const place = fort.toWorld(local);
      emitExplosion(kit, {
        birth: vfx.birth,
        position: place,
        velocity: STILL,
        size,
        surface: 'metal',
        richness: size > 18 ? 0.7 : 0.4,
      });
      vfx.feelBlast(place, size * 1.4, 0.4);
    }
  }
}

interface Wall {
  z: number;
  isUpright: boolean;
  /** One bit for each bar that will burn. */
  taken: number;
  x: number;
}

const walls = new Map<number, Wall>();
const UP = new Vector3(0, 1, 0);
const ALONG = new Vector3(0, 0, 1);
const STILL = new Vector3();
const REACTOR = new Color3(1, 0.66, 0.26);
const WHITE_HOT = new Color3(1, 0.92, 0.78);
const FIRE = new Color3(1, 0.5, 0.14);
const WEAK_SPOT = new Color3(1, 0.7, 0.26);
const LASER = FACTION_COLORS.alien;
/** The colour of gates that stand open, everywhere in the game. */
const SAFE = new Color3(0.3, 1, 0.76);
const GRIT = new Color3(0.5, 0.42, 0.32);
const color = new Color3();
const core = new Vector3();
const way = new Vector3();
const offset = new Vector3();
const at = new Vector3();
const from = new Vector3();
const end = new Vector3();
const local = new Vector3();
