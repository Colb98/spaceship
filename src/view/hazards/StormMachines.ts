import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { LightningRod } from '@/gameplay/enemies/LightningRod';
import { StormRider } from '@/gameplay/enemies/StormRider';
import { TempestTwin } from '@/gameplay/enemies/TempestTwins';
import { damp, rotateToRef } from '@/gameplay/mathUtils';
import { StormGate } from '@/gameplay/StormGate';
import { ALIEN_ELECTRIC, ELECTRIC } from '@/vfx/electric';
import { flash, setScaled, sparkFan } from '@/vfx/recipes';
import { RingKind } from '@/vfx/Rings';

import { Emission, placeOf, turnOf } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';

const COLLAR = new Vector3(0, 22, 0);
const TIP = new Vector3(0, 96, 0);
const COLLAR_RADIUS = 24;
const HORN = new Vector3(0, 5, 82);
const COIL = new Vector3(0, 25, -12);
/** Seconds before a swap at which both horns begin to glow, as in the simulation. */
const SWAP_NOTICE = 1.8;
const GATE_RADIUS = 60;
/** Gates further away than this are only a thin ring. */
const GATE_SIGHT = 1700;

interface Rod {
  charge: number;
}
interface Gate {
  passed: number;
}
interface Twin {
  shield: number;
}

/** What people and aliens have built into the storm: gates, lightning rods, and the twins. */
export class StormMachines implements HazardView {
  private readonly rods: readonly LightningRod[];
  private readonly gates: readonly StormGate[];
  private readonly twins: readonly TempestTwin[];
  private readonly riders: readonly StormRider[];
  private readonly rodStates = new WeakMap<LightningRod, Rod>();
  private readonly gateStates = new WeakMap<StormGate, Gate>();
  private readonly twinStates = new WeakMap<TempestTwin, Twin>();
  private readonly link = new Emission();
  private readonly mend = new Emission();

  constructor(private readonly context: HazardContext) {
    const { roster } = context;
    this.rods = roster.of(LightningRod);
    this.gates = roster.of(StormGate);
    this.twins = roster.of(TempestTwin);
    this.riders = roster.of(StormRider);
  }

  update(now: number, dt: number, blend: number): void {
    for (const rod of this.rods) this.showRod(rod, now, dt, blend);
    for (const gate of this.gates) this.showGate(gate, now, dt, blend);
    this.showTwins(now, dt, blend);
    this.showFeeding(now, dt);
  }

  // ------------------------------------------------------------------- rods

  private showRod(rod: LightningRod, now: number, dt: number, blend: number): void {
    const { volumes, kit } = this.context;
    const { rings } = volumes;
    const { rng } = kit;
    let state = this.rodStates.get(rod);
    if (!state) {
      state = { charge: 0 };
      this.rodStates.set(rod, state);
    }
    state.charge = damp(state.charge, rod.isCharged && !rod.isOpen ? 1 : 0, 0.4, dt);
    placeOf(rod, blend, place);
    turnOf(rod, blend, turn);
    rotateToRef(TIP, turn, tip).addInPlace(place);
    rotateToRef(COLLAR, turn, collar).addInPlace(place);
    const { charge } = state;
    const open = rod.openness;
    // The charge sits in the spike and runs down the mast in rings.
    rings.flare(tip, 24 + 26 * charge, ELECTRIC, 0.5 + 2 * charge);
    if (charge > 0.05) {
      for (let i = 0; i < 3; i++) {
        const x = (now * 1.1 + i / 3) % 1;
        Vector3.LerpToRef(tip, collar, x, at);
        rings.add(RingKind.Line, at, UP, 9 + 17 * x, ELECTRIC, charge * (1 - x) * 1.6, 0.06);
      }
      if (rng.next() < dt * 26 * charge) {
        kit.anyDirectionToRef(way).scaleInPlace(rng.range(26, 60));
        way.y = Math.abs(way.y) * 0.4;
        this.spark(tip, way.addInPlace(tip), 0.2, 8, now, ELECTRIC, 9);
      }
      kit.lights.flash(now, tip, rod.velocity, ELECTRIC, 16_000 * charge, 0.07, 0.4);
    }
    if (open < 0.03) return;
    // Open: the bare coil blazes in the gap, and a clock of light runs down with the time left.
    const beat = 0.85 + 0.15 * Math.sin(now * 23);
    rings.flare(collar, COLLAR_RADIUS * (1.4 + 1.1 * open), HOT_COIL, 2.1 * open * beat);
    kit.frame.eye.subtractToRef(collar, way).normalize();
    rings.add(
      RingKind.Iris,
      collar,
      way,
      COLLAR_RADIUS * 1.75,
      HOT_COIL,
      0.75 * open,
      0.022,
      Math.min(1, rod.openLeft / 5.5),
      now * 0.2,
    );
    kit.lights.flash(now, collar, rod.velocity, HOT_COIL, 30_000 * open * beat, 0.07, 0.3);
    if (rng.next() > dt * 34 * open) return;
    kit.anyDirectionToRef(way);
    way.scaleToRef(COLLAR_RADIUS * 0.4, at).addInPlace(collar);
    way.scaleInPlace(COLLAR_RADIUS * rng.range(1, 1.7)).addInPlace(collar);
    this.spark(at, way, 0.18, 5, now, HOT_COIL, 8);
  }

  // ------------------------------------------------------------------ gates

  private showGate(gate: StormGate, now: number, dt: number, blend: number): void {
    const { volumes, kit, vfx } = this.context;
    const { rings } = volumes;
    let state = this.gateStates.get(gate);
    if (!state) {
      state = { passed: gate.isPassed ? 1 : 0 };
      this.gateStates.set(gate, state);
    }
    placeOf(gate, blend, place);
    if (gate.isPassed && state.passed === 0) {
      // Through: the ring lets go in the direction of flight.
      flash(kit, vfx.birth, place, gate.velocity, 46, PASSED, 4, 0.18);
      sparkFan(kit, vfx.birth, place, gate.velocity, {
        count: 130,
        direction: gate.axis,
        spread: 1.4,
        slowest: 20,
        fastest: 170,
        shortest: 0.3,
        longest: 0.9,
        width: 0.1,
        tint: PASSED,
        tintShare: 1,
        scatter: GATE_RADIUS,
      });
      kit.distortion?.shock(vfx.birth, place, gate.velocity, 30, 150, 0.5, 0.5);
    }
    if (gate.isPassed) state.passed = Math.max(0.001, damp(state.passed, 1, 0.35, dt));
    const { passed } = state;
    const far = Vector3.Distance(place, kit.frame.eye);
    const near = Math.min(1, Math.max(0.35, 1.25 - far / GATE_SIGHT));
    Color3.LerpToRef(AHEAD, PASSED, passed, color);
    const power = near * (1.9 - 1.55 * passed);
    const kind = passed > 0.5 ? RingKind.Line : RingKind.Gate;
    rings.add(kind, place, gate.axis, GATE_RADIUS, color, power, 0.022);
    if (passed > 0.01 && passed < 0.97) {
      rings.add(
        RingKind.Line,
        place,
        gate.axis,
        GATE_RADIUS * (1 + passed),
        PASSED,
        2.4 * (1 - passed),
        0.02,
      );
    }
    if (passed > 0.5) return;
    // Lamps on the frame that wander, for the eye to judge how far and how tilted it is.
    for (let i = 0; i < 4; i++) {
      const angle = i * 1.5708 + now * 0.35;
      Vector3.CrossToRef(gate.axis, UP, way);
      way.normalize();
      Vector3.CrossToRef(way, gate.axis, at);
      way.scaleInPlace(Math.cos(angle) * GATE_RADIUS);
      way.addInPlace(at.scaleInPlace(Math.sin(angle) * GATE_RADIUS)).addInPlace(place);
      rings.flare(way, 9 + far * 0.008, color, 1.3 * near);
    }
  }

  // ------------------------------------------------------------------ twins

  private showTwins(now: number, dt: number, blend: number): void {
    const { vfx, volumes, kit, world } = this.context;
    const { rings } = volumes;
    const { rng } = kit;
    const [first] = this.twins;
    if (!first) return;
    const { pair } = first;
    const swap = pair.isSwapping ? 1 - Math.max(0, pair.swapIn) / SWAP_NOTICE : 0;
    for (const twin of this.twins) {
      let state = this.twinStates.get(twin);
      if (!state) {
        state = { shield: 0 };
        this.twinStates.set(twin, state);
      }
      const isHolder = pair.holder === twin;
      state.shield = damp(state.shield, isHolder ? 1 : 0, isHolder ? 0.35 : 0.08, dt);
      // Before it changes sides the shield flickers like a lamp with a loose contact.
      const loose =
        swap > 0 ? 0.55 + 0.45 * Math.sin(now * (18 + 40 * swap)) * Math.sin(now * 31) : 1;
      if (twin.isAlive) vfx.shields.hold(twin, SHIELD, state.shield * loose * 1.15);
      placeOf(twin, blend, place);
      turnOf(twin, blend, turn);
      rotateToRef(HORN, turn, horn).addInPlace(place);
      rotateToRef(COIL, turn, collar).addInPlace(place);
      const works = twin.works('horn');
      if (works) rings.flare(horn, 30 + 60 * swap, ELECTRIC, 0.8 + 3.2 * swap);
      if (twin.works('coil'))
        rings.flare(collar, 24, ALIEN_ELECTRIC, 0.7 + 0.3 * Math.sin(now * 6));
      if (twin.isDown) {
        this.showFallen(twin, now, dt);
        continue;
      }
      const isBare = pair.isExposed && !pair.fallen;
      if (isBare && rng.next() < dt * 28) {
        // Nobody has the shield: sparks run over a hull that lies open.
        kit.anyDirectionToRef(way).scaleInPlace(46);
        at.copyFrom(way).scaleInPlace(0.5).addInPlace(place);
        this.spark(at, way.addInPlace(place), 0.3, 11, now, ELECTRIC, 9);
      }
      if (twin.dash && rng.next() < dt * 60) {
        twin.velocity.scaleToRef(-0.05, way).addInPlace(place);
        kit.anyDirectionToRef(at).scaleInPlace(38);
        way.addInPlace(at);
        this.spark(at.addInPlace(place), way, 0.35, 10, now, ELECTRIC, 9);
      }
    }
    const other = pair.other(first);
    if (swap <= 0 || !world.player) return;
    // The shield crosses over: threads of light from horn to horn, thicker towards the swap.
    const from = pair.holder ?? first;
    const to = from === first ? other : first;
    placeOf(from, blend, place);
    turnOf(from, blend, turn);
    rotateToRef(HORN, turn, horn).addInPlace(place);
    placeOf(to, blend, place);
    turnOf(to, blend, turn);
    rotateToRef(HORN, turn, collar).addInPlace(place);
    for (let i = this.link.due(4 + 7 * swap, dt); i > 0; i--) {
      this.spark(horn, collar, 0.14 + 0.2 * swap, 14, now, SHIELD, 3 + 3 * swap, 0.16);
    }
  }

  /** Dark and adrift. Life comes back into it with every spark, faster towards the end. */
  private showFallen(twin: TempestTwin, now: number, dt: number): void {
    const { kit, world, volumes } = this.context;
    const { fallen } = twin.pair;
    const left = fallen ? Math.max(0, fallen.until - world.time) : 10;
    const life = Math.max(0, 1 - left / 10);
    volumes.rings.flare(place, 56 + 44 * life, ALIEN_ELECTRIC, 0.4 + 1.5 * life * life);
    volumes.rings.add(
      RingKind.Inwards,
      place,
      UP,
      130,
      ALIEN_ELECTRIC,
      0.3 + life,
      0.014,
      (now * (0.4 + life)) % 1,
    );
    for (let i = this.mend.due(5 + 24 * life, dt); i > 0; i--) {
      kit.anyDirectionToRef(way).scaleInPlace(kit.rng.range(18, 60));
      at.copyFrom(way).scaleInPlace(-0.6).addInPlace(place);
      this.spark(at, way.addInPlace(place), 0.28, 12, now, ALIEN_ELECTRIC, 8);
    }
  }

  // ----------------------------------------------------------------- riders

  /** Stormcallers pour their current into a cloud: a thin line that says whom to stop. */
  private showFeeding(now: number, dt: number): void {
    const { kit } = this.context;
    for (const rider of this.riders) {
      const { cloud } = rider;
      if (!rider.isCharging || !cloud) continue;
      const gap = Vector3.Distance(rider.position, cloud.position);
      if (gap > cloud.radius + 160 || kit.rng.next() > dt * 11) continue;
      cloud.position.subtractToRef(rider.position, way).normalize();
      kit.anyDirectionToRef(at).scaleInPlace(cloud.radius * 0.3);
      at.addInPlace(cloud.position);
      way.scaleToRef(-cloud.radius * 0.45, way).addInPlace(at);
      this.spark(rider.position, way, 0.16, 9, now, ALIEN_ELECTRIC, 7, 0.18);
    }
  }

  /** A small arc, one of many. */
  private spark(
    from: Vector3,
    to: Vector3,
    width: number,
    wander: number,
    now: number,
    tint: Color3,
    power: number,
    life = 0.13,
  ): void {
    const { lightning, rng } = this.context.kit;
    const { spec } = lightning;
    spec.from.copyFrom(from);
    spec.to.copyFrom(to);
    spec.width = width;
    spec.wander = wander;
    spec.arms = 0.5;
    spec.life = life * rng.range(0.7, 1.5);
    setScaled(spec.tint, tint, power);
    lightning.emit(now);
  }
}

const UP = new Vector3(0, 1, 0);
const SHIELD = new Color3(0.3, 0.74, 1);
/** Bare coils and hearts that can be hurt now: gold, like the marks on the display. */
const HOT_COIL = new Color3(1, 0.74, 0.3);
const AHEAD = new Color3(1, 0.7, 0.26);
const PASSED = new Color3(0.3, 1, 0.72);
const color = new Color3();
const place = new Vector3();
const collar = new Vector3();
const tip = new Vector3();
const horn = new Vector3();
const at = new Vector3();
const way = new Vector3();
const turn = new Quaternion();
