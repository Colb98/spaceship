import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import { PartState } from '@/contracts/parts';
import { BATTERY_IDS, Cruiser, CRUISER_ENGINES, PROJECTOR_IDS } from '@/gameplay/enemies/Cruiser';
import { clamp, damp, rotateToRef, unrotateToRef } from '@/gameplay/mathUtils';
import { DOME_HITS } from '@/vfx/EnergyDomes';
import type { DomeLook } from '@/vfx/EnergyDomes';
import { ShaftKind } from '@/vfx/LightShafts';
import { FACTION_COLORS } from '@/vfx/palette';
import { flash, setScaled, sparkFan } from '@/vfx/recipes';
import { RingKind } from '@/vfx/Rings';

import { burstShell, DOME_COLOR } from './Domes';
import { placeOf, turnOf } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';

/** The shell lies close around the hull: the projectors stand outside of it and can be hit. */
const SHELL_CENTER = new Vector3(0, 5, -6);
const SHELL = new Vector3(47, 43, 150);
const CELL = 9;
const FALL_SECONDS = 1.1;
const CORE = new Vector3(0, 27, -14);
/** Lamps that lead a ship into the dock. */
const DOCK_RINGS = 5;
const DOCK_SPACING = 170;
const DOCK_RADIUS = 175;

interface State {
  readonly look: DomeLook;
  readonly places: Map<string, Vector3>;
  readonly alive: Map<string, number>;
  core: number;
  dock: number;
  nextHit: number;
  /** Shivers after a projector was lost. */
  shock: number;
}

/**
 * The warship of chapter 9: a skin of cells over the hull that four projectors hold, muzzles
 * that glow before a broadside, the core once it lies bare, and the lights of its dock.
 */
export class CruiserViews implements HazardView {
  private readonly cruisers: readonly Cruiser[];
  private readonly states = new Map<Cruiser, State>();
  private readonly unsubscribe: () => void;

  constructor(private readonly context: HazardContext) {
    this.cruisers = context.roster.of(Cruiser);
    this.unsubscribe = context.world.events.on('partChanged', ({ entityId, part, state }) => {
      if (state !== PartState.Broken || !PROJECTOR_IDS.includes(part)) return;
      for (const [cruiser, known] of this.states) if (cruiser.id === entityId) known.shock = 1;
    });
  }

  update(now: number, dt: number, blend: number): void {
    for (const cruiser of this.states.keys()) {
      if (!cruiser.isAlive) this.states.delete(cruiser);
    }
    for (const cruiser of this.cruisers) {
      if (!cruiser.isAlive) continue;
      let state = this.states.get(cruiser);
      if (!state) {
        state = this.create(cruiser);
        this.states.set(cruiser, state);
      }
      placeOf(cruiser, blend, place);
      turnOf(cruiser, blend, turn);
      this.showShield(cruiser, state, now, dt);
      this.showGuns(cruiser, now);
      this.showCore(cruiser, state, now, dt);
      this.showDock(cruiser, state, now, dt);
    }
  }

  /** A shot at a part that the shield covers dies on the shield, not on the hull. */
  shows(event: GameEvents['hit']): boolean {
    if (!event.isDeflected) return false;
    for (const [cruiser, state] of this.states) {
      if (cruiser.id !== event.targetId || !cruiser.isShieldUp) continue;
      const { look } = state;
      event.position.subtractToRef(cruiser.position, local);
      unrotateToRef(local, cruiser.rotation, local);
      local.subtractInPlace(SHELL_CENTER).divideInPlace(SHELL).normalize();
      const { kit, vfx } = this.context;
      look.hits[state.nextHit % DOME_HITS]?.set(local.x, local.y, local.z, vfx.birth);
      state.nextHit++;
      local.multiplyInPlace(SHELL).addInPlace(SHELL_CENTER);
      rotateToRef(local, cruiser.rotation, at).addInPlace(cruiser.position);
      flash(kit, vfx.birth, at, cruiser.velocity, 7, DOME_COLOR, 5, 0.09);
      event.direction.scaleToRef(-1, way);
      sparkFan(kit, vfx.birth, at, cruiser.velocity, {
        count: 12,
        direction: way,
        spread: 1.1,
        slowest: 10,
        fastest: 90,
        shortest: 0.12,
        longest: 0.4,
        width: 0.08,
        drag: 3,
        tint: DOME_COLOR,
        tintShare: 1,
      });
      return true;
    }
    return false;
  }

  /** The last projector is gone: the skin bursts where it was, close around the hull. */
  owns({ entityId }: GameEvents['shieldChanged']): boolean {
    const { world, kit, vfx } = this.context;
    const cruiser = world.entity(entityId);
    if (!(cruiser instanceof Cruiser)) return false;
    const look = this.states.get(cruiser)?.look;
    if (look) {
      burstShell(this.context, look, FALL_SECONDS, cruiser.velocity);
      kit.lights.flash(vfx.birth, look.center, cruiser.velocity, DOME_COLOR, 160_000, 0.8, 0.4);
    }
    vfx.jolt({ aberration: 0.4, exposure: 0.06 });
    return true;
  }

  dispose(): void {
    this.unsubscribe();
    this.states.clear();
  }

  private create(cruiser: Cruiser): State {
    const places = new Map<string, Vector3>();
    for (const shape of cruiser.shapes) {
      if (shape.kind === 'sphere') places.set(shape.part, shape.center);
    }
    return {
      look: {
        center: new Vector3(),
        rotation: new Quaternion(),
        extents: SHELL,
        color: DOME_COLOR,
        power: 1,
        cell: CELL,
        presence: cruiser.isShieldUp ? 1 : 0,
        isRising: false,
        seed: 0.3,
        hits: Array.from({ length: DOME_HITS }, () => new Vector4()),
      },
      places,
      alive: new Map(PROJECTOR_IDS.map((id) => [id, 1])),
      core: 0,
      dock: 0,
      nextHit: 0,
      shock: 0,
    };
  }

  private showShield(cruiser: Cruiser, state: State, now: number, dt: number): void {
    const { volumes, kit } = this.context;
    const { look, places, alive } = state;
    state.shock = damp(state.shock, 0, 0.5, dt);
    if (!cruiser.isShieldUp) look.presence = Math.max(0, look.presence - dt / FALL_SECONDS);
    if (look.presence <= 0) return;
    rotateToRef(SHELL_CENTER, turn, look.center).addInPlace(place);
    look.rotation.copyFrom(turn);
    const left = PROJECTOR_IDS.filter((id) => cruiser.parts.stateOf(id) !== PartState.Broken);
    // Each loss dims it, and for a moment the whole skin flickers.
    const flicker = 1 + state.shock * 1.4 * Math.sin(now * 53) * Math.sin(now * 31);
    look.power = (0.42 + 0.16 * left.length) * Math.max(0.15, flicker);
    volumes.domes.add(look);
    for (const id of PROJECTOR_IDS) {
      const home = places.get(id);
      const works = left.includes(id);
      const power = damp(alive.get(id) ?? 0, works ? 1 : 0, 0.15, dt);
      alive.set(id, power);
      if (!home || power < 0.02) continue;
      rotateToRef(home, turn, at).addInPlace(place);
      const beat = 1 + 0.15 * Math.sin(now * 5 + home.z);
      volumes.rings.flare(at, 26 * beat, DOME_COLOR, 1.5 * power);
      kit.lights.flash(now, at, cruiser.velocity, DOME_COLOR, 3000 * power * beat, 0.07);
      // Threads from the projector to the skin that it holds up: shoot here, not there.
      for (let k = -1; k <= 1; k++) {
        local.set(Math.sign(home.x) * 0.72, 0.42, home.z / SHELL.z + k * 0.17).normalize();
        local.multiplyInPlace(SHELL).addInPlace(SHELL_CENTER);
        rotateToRef(local, turn, end).addInPlace(place);
        volumes.threads
          .style(0.34, 0.9, k * 0.05, 5, 14)
          .add(at, end, DOME_COLOR, 1.5 * power * beat, (home.z * 0.01 + k * 0.3 + 3) % 1);
      }
    }
  }

  /** The batteries that are about to fire gather their light: that tells which flank is hot. */
  private showGuns(cruiser: Cruiser, now: number): void {
    const { world, volumes, kit } = this.context;
    for (const { shape, ownerId, startsAt, landsAt } of world.telegraphs.active) {
      if (ownerId !== cruiser.id || shape.kind !== 'beam') continue;
      const x = clamp((now - startsAt) / Math.max(landsAt - startsAt, 0.1), 0, 1);
      const beat = x > 0.75 ? 0.7 + 0.3 * Math.sin(now * 55) : 1;
      volumes.rings.flare(shape.origin, 10 + 26 * x * x, GUN, (0.4 + 2.6 * x * x) * beat);
      kit.lights.flash(now, shape.origin, cruiser.velocity, GUN, 9000 * x * x * beat, 0.06);
    }
    // Batteries that are gone keep burning in their casemates.
    const { places } = this.states.get(cruiser) ?? {};
    if (!places) return;
    for (const id of [...BATTERY_IDS, ...CRUISER_ENGINES]) {
      const home = places.get(id);
      if (!home || cruiser.parts.stateOf(id) !== PartState.Broken) continue;
      rotateToRef(home, turn, at).addInPlace(place);
      const flicker = 0.6 + 0.4 * Math.sin(now * 11 + home.z) * Math.sin(now * 17);
      volumes.rings.flare(at, 15, FIRE, 0.55 * flicker);
    }
  }

  /** The core on its back: a golden column of light that can be seen from everywhere. */
  private showCore(cruiser: Cruiser, state: State, now: number, dt: number): void {
    const { volumes, kit } = this.context;
    state.core = damp(state.core, cruiser.isCoreOpen ? 1 : 0, 0.5, dt);
    const { core } = state;
    if (core < 0.02) return;
    rotateToRef(CORE, turn, at).addInPlace(place);
    const hurt = 1 - cruiser.parts.conditionOf('core');
    const beat = 1 + 0.12 * Math.sin(now * 4) + 0.35 * hurt * Math.sin(now * 39);
    volumes.rings.flare(at, 42 * beat, WEAK_SPOT, 1.7 * core);
    kit.frame.eye.subtractToRef(at, way).normalize();
    volumes.rings.add(
      RingKind.Iris,
      at,
      way,
      21,
      WEAK_SPOT,
      1.1 * core,
      0.026,
      1 - 0.7 * hurt,
      now * 0.25,
    );
    kit.lights.flash(now, at, cruiser.velocity, WEAK_SPOT, 16_000 * core * beat, 0.07, 0.2);
    rotateToRef(UP, turn, way);
    volumes.shafts.add(
      ShaftKind.Ray,
      at,
      way,
      330,
      7,
      1.5,
      WEAK_SPOT,
      0.42 * core * beat,
      hurt,
      0.2,
    );
    if (kit.rng.next() > dt * (8 + 30 * hurt)) return;
    const { spec } = kit.lightning;
    kit.anyDirectionToRef(way);
    way.scaleToRef(10, spec.from).addInPlace(at);
    way.scaleToRef(kit.rng.range(17, 27), spec.to).addInPlace(at);
    spec.width = 0.18;
    spec.wander = 4;
    spec.arms = 0.5;
    spec.life = 0.14;
    setScaled(spec.tint, WEAK_SPOT, 7);
    kit.lightning.emit(now);
  }

  /** It runs for its dock: rings of lamps light up one after the other and lead it home. */
  private showDock(cruiser: Cruiser, state: State, now: number, dt: number): void {
    const { destination } = cruiser;
    state.dock = damp(state.dock, destination ? 1 : 0, 0.8, dt);
    if (!destination || state.dock < 0.02) return;
    const { volumes } = this.context;
    cruiser.position.subtractToRef(destination, way);
    const gap = way.length();
    way.scaleInPlace(1 / Math.max(gap, 1));
    way.scaleToRef(-1, course);
    volumes.rings.flare(destination, 150, DOCK, 0.9 * state.dock);
    for (let i = 0; i < DOCK_RINGS; i++) {
      way.scaleToRef(i * DOCK_SPACING, at).addInPlace(destination);
      // The light runs towards the dock.
      const run = Math.max(0, Math.cos(((now * 0.55 + i / DOCK_RINGS) % 1) * Math.PI * 2)) ** 3;
      const power = state.dock * (0.35 + 1.2 * run);
      volumes.rings.add(
        RingKind.Gate,
        at,
        course,
        DOCK_RADIUS * (0.75 + 0.1 * i),
        DOCK,
        power,
        0.012,
      );
    }
    // How urgent it is shows in the engines: they burn as long as they can.
    for (const id of CRUISER_ENGINES) {
      const home = state.places.get(id);
      if (!home || cruiser.parts.stateOf(id) === PartState.Broken) continue;
      at.copyFrom(home);
      at.z -= 16;
      rotateToRef(at, turn, end).addInPlace(place);
      volumes.rings.flare(end, 46 + 5 * Math.sin(now * 19 + home.x), ENGINE, 1.7 * state.dock);
    }
  }
}

const UP = new Vector3(0, 1, 0);
const WEAK_SPOT = new Color3(1, 0.7, 0.26);
const GUN = FACTION_COLORS.alien;
const ENGINE = new Color3(0.72, 0.4, 1);
const DOCK = new Color3(0.62, 0.55, 1);
const FIRE = new Color3(1, 0.5, 0.14);
const place = new Vector3();
const turn = new Quaternion();
const local = new Vector3();
const at = new Vector3();
const end = new Vector3();
const way = new Vector3();
const course = new Vector3();
