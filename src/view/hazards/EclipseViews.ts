import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import { PartState } from '@/contracts/parts';
import { Eclipse, GENERATOR_IDS } from '@/gameplay/enemies/Eclipse';
import { damp, rotateToRef, smoothstep } from '@/gameplay/mathUtils';
import { moodOf, onFallingShellToRef, segmentAngle } from '@/view/rigs/crown';
import type { EclipseMood } from '@/view/rigs/crown';
import { DebrisKind } from '@/vfx/Debris';
import { emitExplosion } from '@/vfx/explosions';
import { FlipbookLayer } from '@/vfx/flipbooks';
import { GlowKind } from '@/vfx/Glows';
import { chunks, flash, setScaled, sparkFan } from '@/vfx/recipes';
import { RingKind } from '@/vfx/Rings';

import { Corona } from './Corona';
import { EclipseFall } from './eclipseFall';
import { Emission, placeOf, turnOf } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';

/** Radius of the main gun in the simulation. Nothing else that she fires is as wide. */
const TOTALITY_RADIUS = 25;
const HEART = new Vector3(0, 0, -58);
const EYE = new Vector3(0, 0, 99);
const RIM_RADIUS = 158;
/** The generators, and the middle line of the shells behind them, as in the simulation. */
const ORB = { radius: 205, z: 34 } as const;
const SHELL_RADIUS = 141;
/** Nozzles, and the radius of the glow around them. The flames belong to the corona. */
const NOZZLES = [
  [new Vector3(0, 0, -452), 62],
  [new Vector3(74, 0, -416), 27],
  [new Vector3(-74, 0, -416), 27],
] as const;
/** Seconds in which the fire runs around the rim after she has drunk it. */
const RELIGHT_SECONDS = 2.1;
/** Seconds for which a shot leaves a glow where it went. */
const AFTERGLOW = 1.1;

interface Shot {
  readonly origin: Vector3;
  readonly direction: Vector3;
  readonly length: number;
  readonly birth: number;
  readonly until: number;
}
/** A segment that has just gone: fire runs along it, and the light behind it breaks out. */
interface Opening {
  readonly index: number;
  age: number;
  readonly smoke: Emission;
}

/**
 * Eclipse as a phenomenon: the corona that goes out while the main gun drinks it, the light that
 * streams over the black disc into her eye, the shot that burns through every cover, segments that
 * break off her, and the fall of what is left.
 */
export class EclipseViews implements HazardView {
  private readonly ladies: readonly Eclipse[];
  private readonly corona: Corona | null;
  private readonly fall: EclipseFall;
  private readonly shots: Shot[] = [];
  private readonly openings: Opening[] = [];
  /** Rocks that burst in this very step: the shot that did it is reported right after them. */
  private burnt: { position: Vector3; radius: number; at: number }[] = [];
  private readonly flames = new Emission();
  private wasBare = false;
  private litAt = 0;
  private readonly unsubscribe: (() => void)[];

  constructor(private readonly context: HazardContext) {
    const { world, roster, vfx, volumes, quality, createModel } = context;
    this.ladies = roster.of(Eclipse);
    // Only the mission of her own has loaded her model: nobody else has to pay for her shaders.
    const model = createModel('boss_eclipse');
    model?.dispose();
    this.corona = model ? new Corona(vfx.frame, volumes.noise, quality) : null;
    this.fall = new EclipseFall(context, this.corona);
    this.unsubscribe = [
      world.events.on('partChanged', ({ entityId, part, state }) => {
        const index = GENERATOR_IDS.indexOf(part);
        if (index < 0 || state !== PartState.Broken) return;
        const lady = this.ladies.find(({ id }) => id === entityId);
        if (lady) this.breakSegment(lady, index);
      }),
      world.events.on('obstacleDestroyed', ({ position, radius }) => {
        if (this.ladies.length === 0) return;
        this.burnt = this.burnt.filter(({ at: when }) => when === world.time);
        this.burnt.push({ position: position.clone(), radius, at: world.time });
      }),
    ];
  }

  update(now: number, dt: number, blend: number): void {
    const [lady] = this.ladies;
    if (lady?.isAlive) this.showLady(lady, now, dt, blend);
    else if (!this.fall.update(now, dt, blend)) this.corona?.hide();
    this.showShots(now);
  }

  warmUp(): void {
    this.corona?.warmUp();
  }

  dispose(): void {
    for (const stop of this.unsubscribe) stop();
    this.corona?.dispose();
  }

  /** She does not simply explode. */
  shatters({ entityId }: GameEvents['explosion']): boolean {
    const lady = this.context.world.entity(entityId);
    if (!(lady instanceof Eclipse)) return false;
    this.fall.begin(lady, this.litAt);
    return true;
  }

  draws({ ownerId, origin, end, radius, seconds, damage }: GameEvents['beamFired']): boolean {
    const lady = this.context.world.entity(ownerId);
    if (!(lady instanceof Eclipse)) return false;
    if (damage !== 'plasma' || Math.abs(radius - TOTALITY_RADIUS) > 0.5) return false;
    this.fire(lady, origin, end, seconds);
    return true;
  }

  // ----------------------------------------------------------------------------- the sun

  private showLady(lady: Eclipse, now: number, dt: number, blend: number): void {
    const { volumes } = this.context;
    placeOf(lady, blend, place);
    turnOf(lady, blend, turn);
    rotateToRef(Vector3.LeftHandedForwardReadOnly, turn, front);
    const mood = moodOf(lady);
    const isLoading = lady.bareUntil === Infinity;
    this.burn(lady, isLoading, dt);
    if (this.corona) {
      const { state } = this.corona;
      state.center.copyFrom(place);
      state.turn.copyFrom(turn);
      const hurt = 1 - lady.parts.conditionOf('core');
      const shiver = 0.05 + 0.3 * hurt * hurt;
      const isOpen = lady.phase >= 3;
      state.thrust = 1 - 0.85 * state.drink;
      state.heart =
        (isOpen ? 1.25 : 1) *
        (1 - 0.7 * state.drink) *
        (1 + shiver * Math.sin(now * 17) * Math.sin(now * 5.3) + 0.8 * mood.recoil);
      state.clearRays();
      this.shine(lady, state.burn, state.heart, now);
    }
    this.showEye(lady, mood, now);
    this.showBuds(lady, mood, now);
    this.showOpenings(lady, mood, now, dt);
    this.corona?.update();
    for (const [nozzle, size] of NOZZLES) {
      volumes.rings.flare(toWorld(nozzle, at), size, GOLD, 0.5);
    }
  }

  /** The fire on the rim: drawn in while she drinks, lit again at one point when she is done. */
  private burn({ isBare }: Eclipse, isLoading: boolean, dt: number): void {
    const { state } = this.corona ?? {};
    if (!state) return;
    const { rng } = this.context.kit;
    if (isBare !== this.wasBare) {
      this.wasBare = isBare;
      if (!isBare) {
        this.litAt = rng.range(0, Math.PI * 2);
        state.lit = 0;
        state.flare = 1;
        state.drink = 0;
        state.burn = 1;
      }
    }
    state.litAt = this.litAt;
    if (isBare) {
      state.drink = damp(state.drink, 1, 0.55, dt);
      state.burn = damp(state.burn, 0, state.drink > 0.6 ? 0.22 : 1.4, dt);
    } else {
      state.lit = Math.min(1, state.lit + dt / RELIGHT_SECONDS);
      state.burn = damp(state.burn, 1, 0.4, dt);
    }
    state.inflow = damp(state.inflow, isLoading ? 1 : 0, isLoading ? 0.6 : 0.25, dt);
    state.flare = damp(state.flare, 0, 1.1, dt);
    state.clock += dt * (1 + 1.2 * state.flare - 4.5 * state.drink);
    if (isBare || state.lit >= 1) return;
    this.showDiamond(state.lit, state.flare);
  }

  /** The diamond ring: the first point of light, which parts and runs around the rim both ways. */
  private showDiamond(lit: number, flare: number): void {
    const { volumes } = this.context;
    for (const side of lit < 0.06 ? [1] : [1, -1]) {
      const angle = this.litAt + side * lit * Math.PI * 1.25;
      if (lit * 1.25 > 1) break;
      onRim(angle, RIM_RADIUS + 3, 72, at);
      const power = 2.6 * (1 - lit) ** 1.5 + 0.8 * flare;
      volumes.rings.flare(at, 90 + 130 * (1 - lit) ** 3, PEARL, power);
    }
  }

  /** Real light: the heart on the gold around it, and the corona on whoever comes close. */
  private shine(lady: Eclipse, burning: number, heart: number, now: number): void {
    const { kit } = this.context;
    toWorld(HEART, at);
    kit.lights.flash(now, at, lady.velocity, GOLD, 52_000 * heart, 0.07);
    if (burning < 0.05) return;
    // One light stands for the whole ring: at the point of the rim that is closest to the eye.
    kit.frame.eye.subtractToRef(place, goal);
    const along = Vector3.Dot(goal, front);
    front.scaleAndAddToRef(-along, goal);
    if (goal.lengthSquared() < 1) return;
    goal
      .normalize()
      .scaleInPlace(RIM_RADIUS + 26)
      .addInPlace(place);
    front.scaleAndAddToRef(66, goal);
    kit.lights.flash(now, goal, lady.velocity, GOLD, 16_000 * burning, 0.07);
  }

  // ------------------------------------------------------------------------------ the gun

  /** Light gathers in the eye. The more of it, the closer the shot. */
  private showEye(lady: Eclipse, { drunk, iris, recoil }: EclipseMood, now: number): void {
    const { volumes, kit } = this.context;
    toWorld(EYE, at);
    if (iris > 0.02) volumes.rings.flare(at, 34 + 26 * iris, GOLD, 0.7 * iris);
    if (drunk < 0.02 && recoil < 0.02) return;
    const beat = 1 + 0.08 * Math.sin(now * 47);
    const gathered = drunk * drunk;
    volumes.rings.flare(at, (60 + 210 * gathered) * beat, PEARL, 0.5 + 3.4 * gathered);
    // The arc of the horizon, pulled in.
    volumes.rings.add(RingKind.Inwards, at, front, 168, GOLD, 0.8 * drunk, 0.01, (now * 1.1) % 1);
    kit.lights.flash(now, at, lady.velocity, PEARL, 34_000 * gathered + 60_000 * recoil, 0.07);
    kit.distortion?.addHaze(at, front, 60, 60 + 80 * drunk, 0.5 * drunk);
  }

  /** Totality: one stroke of all the light that she has drunk. */
  private fire(lady: Eclipse, origin: Vector3, end: Vector3, seconds: number): void {
    const { vfx, kit, world } = this.context;
    const { birth } = vfx;
    const direction = end.subtract(origin);
    const length = Math.max(direction.length(), 1);
    direction.scaleInPlace(1 / length);
    vfx.fireBeam(origin, direction, length, TOTALITY_RADIUS, FLAME, seconds);
    this.shots.push({ origin: origin.clone(), direction, length, birth, until: birth + seconds });
    if (this.shots.length > 8) this.shots.shift();

    flash(kit, birth, origin, lady.velocity, 230, PEARL, 8, 0.28);
    const { spec } = kit.glows;
    spec.kind = GlowKind.Streak;
    spec.position.copyFrom(origin);
    spec.drift.copyFrom(lady.velocity);
    spec.life = 0.55;
    spec.startSize = 420;
    spec.endSize = 980;
    spec.fade = 1.6;
    spec.heatShare = 0;
    setScaled(spec.tint, PEARL, 2.6);
    kit.glows.emit(birth);
    kit.lights.flash(birth, origin, lady.velocity, PEARL, 420_000, 0.7);
    kit.distortion?.shock(birth, origin, lady.velocity, 20, 420, 0.6, 1, 0.07);
    sparkFan(kit, birth, origin, lady.velocity, {
      count: 200,
      direction,
      spread: 0.55,
      slowest: 120,
      fastest: 900,
      shortest: 0.3,
      longest: 1.1,
      width: 0.5,
      heat: 1.2,
      drag: 1.6,
      scatter: 18,
    });
    vfx.feelBeam(origin, direction, length, TOTALITY_RADIUS);
    vfx.jolt({ exposure: 0.06, shake: 0.12 });
    for (const rock of this.burnt) {
      if (rock.at === world.time) this.pierce(rock.position, rock.radius, direction);
    }
    this.burnt.length = 0;
  }

  /** What stood in the way is no cover: the light comes out on the far side together with the rock. */
  private pierce(rock: Vector3, radius: number, direction: Vector3): void {
    const { vfx, kit } = this.context;
    const { rng, puffs } = kit;
    const { birth } = vfx;
    direction.scaleToRef(radius * 0.8, goal).addInPlace(rock);
    flash(kit, birth, rock, STILL, radius * 2.4, PEARL, 7, 0.35);
    flash(kit, birth + 0.03, goal, STILL, radius * 1.7, FLAME, 6, 0.4);
    kit.lights.flash(birth, rock, STILL, FLAME, 60 * radius * radius, 1.1);
    sparkFan(kit, birth, goal, STILL, {
      count: 260,
      direction,
      spread: 0.32,
      slowest: 90,
      fastest: 1250,
      shortest: 0.4,
      longest: 1.7,
      width: 0.55,
      heat: 1.15,
      drag: 1.3,
      scatter: radius * 0.35,
    });
    chunks(kit, birth, goal, STILL, {
      kind: DebrisKind.Rock,
      count: 20,
      direction,
      spread: 0.8,
      speed: 190,
      size: radius * 0.17,
      life: 5,
      tint: SLAG,
      heat: 1,
      scatter: radius * 0.6,
      trails: 5,
      trailFrom: radius * 0.12,
    });
    const { spec } = puffs;
    for (let i = kit.count(16); i > 0; i--) {
      kit.aroundToRef(direction, 0.45, way);
      kit
        .anyDirectionToRef(spec.position)
        .scaleInPlace(radius * 0.4)
        .addInPlace(rock);
      way.scaleToRef(rng.range(60, 420), spec.velocity);
      spec.drift.setAll(0);
      spec.layer = rng.next() < 0.6 ? FlipbookLayer.FireballA : FlipbookLayer.FireballB;
      spec.from = 0;
      spec.to = 0.95;
      spec.drag = 1.9;
      spec.life = rng.range(1, 2.4);
      spec.startSize = radius * rng.range(0.3, 0.5);
      spec.endSize = radius * rng.range(0.8, 1.4);
      spec.angle = rng.range(0, Math.PI * 2);
      spec.spin = rng.range(-0.4, 0.4);
      spec.isMirrored = rng.next() < 0.5;
      spec.tint.set(0.1, 0.085, 0.075);
      spec.opacity = 0.75;
      spec.heat = 1.3;
      spec.cooling = 0.35;
      spec.power = 11;
      spec.erosion = 0.95;
      puffs.emit(birth + rng.next() * 0.12);
    }
    vfx.feelBlast(rock, radius, 0.8);
  }

  /** A sheath of light around each shot, and the glow that stays for a moment where it went. */
  private showShots(now: number): void {
    const { threads } = this.context.volumes;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const shot = this.shots[i];
      if (!shot) continue;
      const over = (now - shot.until) / AFTERGLOW;
      if (over >= 1) {
        this.shots.splice(i, 1);
        continue;
      }
      if (now < shot.birth) continue;
      const { origin, direction, length } = shot;
      const fresh = over <= 0;
      const power = fresh ? 1.5 : 0.5 * (1 - over) ** 2;
      Vector3.CrossToRef(direction, Math.abs(direction.y) < 0.9 ? UP : RIGHT, side);
      side.normalize();
      Vector3.CrossToRef(direction, side, other);
      const strands = fresh ? 6 : 3;
      for (let j = 0; j < strands; j++) {
        const angle = (j / strands) * Math.PI * 2 + now * (fresh ? 9 : 0.5);
        const wide = TOTALITY_RADIUS * (fresh ? 1.02 : 0.25 + 0.5 * over);
        side.scaleToRef(Math.cos(angle) * wide, at);
        other.scaleAndAddToRef(Math.sin(angle) * wide, at);
        at.addInPlace(origin);
        direction.scaleToRef(length, goal).addInPlace(at);
        threads
          .style(fresh ? 1.3 : 2.4, fresh ? 5 : 9 * over, 0, fresh ? 16 : 1, 190)
          .add(at, goal, fresh ? PEARL : FLAME, power, (j * 0.171 + shot.birth * 0.37) % 1);
      }
    }
  }

  // ---------------------------------------------------------------------- generators, segments

  /** Gold marks what can be hurt now. In the dark the six flowers are the only light on her. */
  private showBuds(lady: Eclipse, { bloom }: EclipseMood, now: number): void {
    const { volumes, kit } = this.context;
    if (bloom < 0.03) return;
    for (const [i, id] of GENERATOR_IDS.entries()) {
      if (lady.isSegmentGone(i)) continue;
      const condition = lady.parts.conditionOf(id);
      onRim(segmentAngle(i), ORB.radius, ORB.z, at);
      const beat =
        1 + (0.1 + 0.4 * (1 - condition)) * Math.sin(now * (6 + 24 * (1 - condition)) + i);
      volumes.rings.flare(at, 58 * beat, WEAK_SPOT, 1.5 * bloom);
      const far = Vector3.Distance(at, kit.frame.eye);
      if (far > 1500) continue;
      kit.frame.eye.subtractToRef(at, way).normalize();
      volumes.rings.add(
        RingKind.Iris,
        at,
        way,
        31,
        WEAK_SPOT,
        0.95 * bloom,
        0.024,
        condition,
        now * 0.25 + i,
      );
      if (kit.rng.next() < 0.09 * bloom) this.arc(i, now);
    }
  }

  /** What a generator holds back jumps down its arm to the shell. */
  private arc(index: number, now: number): void {
    const { kit } = this.context;
    const { rng, lightning } = kit;
    const { spec } = lightning;
    onRim(segmentAngle(index), ORB.radius - 14, ORB.z, spec.from);
    const angle = segmentAngle(index) + rng.range(-0.45, 0.45);
    onRim(angle, SHELL_RADIUS, rng.range(-90, 30), spec.to);
    spec.width = 0.45;
    spec.wander = 13;
    spec.arms = 0.6;
    spec.life = rng.range(0.1, 0.24);
    setScaled(spec.tint, GOLD, 8);
    lightning.emit(now);
  }

  /**
   * The generator bursts, fire runs down both seams of the shell that it held, and the light of the
   * heart breaks out as the shell swings open.
   */
  private breakSegment(lady: Eclipse, index: number): void {
    const { vfx, kit } = this.context;
    const { rng } = kit;
    const { birth } = vfx;
    place.copyFrom(lady.position);
    turn.copyFrom(lady.rotation);
    const angle = segmentAngle(index);
    const orb = onRim(angle, ORB.radius, ORB.z, new Vector3());
    flash(kit, birth, orb, lady.velocity, 210, PEARL, 8, 0.3);
    kit.lights.flash(birth, orb, lady.velocity, GOLD, 520_000, 1.5, 0.2);
    kit.distortion?.shock(birth, orb, lady.velocity, 15, 330, 0.9, 1, 0.08);
    emitExplosion(kit, {
      birth,
      position: orb,
      velocity: lady.velocity,
      size: 25,
      surface: 'metal',
    });
    orb.subtractToRef(lady.position, way).normalize();
    sparkFan(kit, birth, orb, lady.velocity, {
      count: 320,
      direction: way,
      spread: 1.6,
      slowest: 40,
      fastest: 420,
      shortest: 0.5,
      longest: 2.4,
      width: 0.45,
      heat: 1.2,
      drag: 1.1,
      scatter: 14,
    });
    chunks(kit, birth, orb, lady.velocity, {
      kind: DebrisKind.Metal,
      count: 18,
      direction: way,
      spread: 1.4,
      speed: 95,
      size: 6,
      life: 6,
      tint: GILT,
      heat: 1,
      scatter: 12,
      trails: 5,
      trailFrom: 14,
    });
    vfx.feelBlast(orb, 70, 1);
    vfx.jolt({ shake: 0.25, exposure: 0.08 });
    if (this.corona) this.corona.state.flare = Math.max(this.corona.state.flare, 0.7);

    // Down the arm, then along both edges of the shell to its point.
    const mood = moodOf(lady);
    for (let i = 0; i < 17; i++) {
      const x = i / 16;
      const edge = i % 2 === 0 ? 1 : -1;
      const out = x < 0.2 ? ORB.radius - 60 * (x / 0.2) : SHELL_RADIUS + 3;
      const z = x < 0.2 ? ORB.z : 44 - 205 * ((x - 0.2) / 0.8);
      const spread = x < 0.2 ? 0 : 0.47 * Math.sqrt(Math.max(0, 1 - Math.max(0, x - 0.75) * 3));
      const local = new Vector3(
        Math.sin(angle + edge * spread) * out,
        Math.cos(angle + edge * spread) * out,
        z,
      );
      const size = rng.range(6, 12) * (1.2 - 0.4 * x);
      vfx.later(0.05 + 1.15 * x, () => {
        if (!lady.isAlive) return;
        place.copyFrom(lady.position);
        turn.copyFrom(lady.rotation);
        const spot = toWorld(onFallingShellToRef(mood, index, local, at), new Vector3());
        emitExplosion(kit, {
          birth: vfx.birth,
          position: spot,
          velocity: lady.velocity,
          size,
          surface: 'metal',
          richness: 0.45,
        });
        vfx.feelBlast(spot, size * 1.5, 0.4);
      });
    }
    this.openings.push({ index, age: 0, smoke: new Emission() });
  }

  /** Where shells are gone the heart shines out like a lighthouse, and turns with her. */
  private showOpenings(lady: Eclipse, mood: EclipseMood, now: number, dt: number): void {
    if (this.openings.length === 0) return;
    const { state } = this.corona ?? {};
    // With the last shell her heart burns in the open: rays would only be fog then.
    const isOpen = lady.segmentsLeft === 0;
    for (const opening of this.openings) {
      opening.age += dt;
      const { index, age } = opening;
      const angle = segmentAngle(index);
      way.set(Math.sin(angle), Math.cos(angle), 0);
      const burst = Math.exp(-age / 1.6) * smoothstep(0.15, 0.7, age);
      const calm = isOpen ? 0.5 * Math.exp(-age / 6) : 0.55;
      way.scaleToRef(38, at).addInPlace(HEART);
      state?.addRay(at, way, 820, 135, (calm + 2.2 * burst) * state.heart);
      if (age < 9) this.smoulder(lady, mood, opening, now, dt);
    }
  }

  /** Fire and smoke behind a shell that tumbles away. */
  private smoulder(
    lady: Eclipse,
    mood: EclipseMood,
    { index, age, smoke }: Opening,
    now: number,
    dt: number,
  ): void {
    const { kit } = this.context;
    const { rng, puffs, sparks } = kit;
    const left = 1 - age / 9;
    const angle = segmentAngle(index);
    for (let i = smoke.due(46 * left, dt); i > 0; i--) {
      const edge = rng.next() < 0.75 ? Math.sign(rng.range(-1, 1)) * 0.47 : rng.range(-0.45, 0.45);
      const z = rng.range(-150, 45);
      at.set(Math.sin(angle + edge) * SHELL_RADIUS, Math.cos(angle + edge) * SHELL_RADIUS, z);
      toWorld(onFallingShellToRef(mood, index, at, at), goal);
      const isFire = rng.next() < 0.35 + 0.5 * left;
      const { spec } = puffs;
      spec.position.copyFrom(goal);
      kit.anyDirectionToRef(spec.velocity).scaleInPlace(rng.range(3, 16));
      spec.drift.copyFrom(lady.velocity);
      spec.layer = isFire ? FlipbookLayer.FireballB : FlipbookLayer.SmokeA;
      spec.from = isFire ? 0.05 : 0.2;
      spec.to = 0.95;
      spec.drag = 0.8;
      spec.life = isFire ? rng.range(0.7, 1.5) : rng.range(2, 3.6);
      spec.startSize = rng.range(5, 10);
      spec.endSize = rng.range(16, 34);
      spec.angle = rng.range(0, Math.PI * 2);
      spec.spin = rng.range(-0.4, 0.4);
      spec.isMirrored = rng.next() < 0.5;
      spec.tint.set(0.06, 0.054, 0.05);
      spec.opacity = isFire ? 0.8 : 0.4;
      spec.heat = isFire ? 1.1 : 0.2;
      spec.cooling = 0.5;
      spec.power = 9;
      spec.erosion = 0.95;
      puffs.emit(now);
      if (rng.next() > 0.6) continue;
      const { spec: spark } = sparks;
      spark.position.copyFrom(goal);
      kit.anyDirectionToRef(spark.velocity).scaleInPlace(rng.range(20, 110));
      spark.drift.copyFrom(lady.velocity);
      spark.drag = 0.7;
      spark.life = rng.range(0.6, 2.2);
      spark.width = 0.3;
      spark.heat = 1;
      spark.curl = 0.05;
      spark.tintShare = 0;
      sparks.emit(now);
    }
    // The torn conduit on the arm keeps spitting.
    if (this.flames.due(20 * left, dt) === 0) return;
    onRim(angle, ORB.radius - 20, ORB.z + 6, at);
    onRim(angle, 1, 0, way).subtractInPlace(place).normalize();
    sparkFan(kit, now, at, lady.velocity, {
      count: 5,
      direction: way,
      spread: 0.8,
      slowest: 20,
      fastest: 150,
      shortest: 0.3,
      longest: 1.1,
      width: 0.22,
      drag: 1.4,
    });
  }
}

/** A place in the frame of the ship that is being drawn, in world space. */
function toWorld(local: Vector3, out: Vector3): Vector3 {
  return rotateToRef(local, turn, out).addInPlace(place);
}

/** Point at an angle from above around her axis, in world space. */
function onRim(angle: number, radius: number, z: number, out: Vector3): Vector3 {
  out.set(Math.sin(angle) * radius, Math.cos(angle) * radius, z);
  return toWorld(out, out);
}

const UP = new Vector3(0, 1, 0);
const RIGHT = new Vector3(1, 0, 0);
const STILL = new Vector3();
/** Light like the edge of an eclipse, and gold on the way to the dark. */
const PEARL = new Color3(1, 0.9, 0.74);
const GOLD = new Color3(1, 0.74, 0.4);
const FLAME = new Color3(1, 0.7, 0.34);
const WEAK_SPOT = new Color3(1, 0.63, 0.24);
const GILT = new Color3(0.62, 0.4, 0.15);
const SLAG = new Color3(0.2, 0.17, 0.15);
const place = new Vector3();
const turn = new Quaternion();
const front = new Vector3();
const at = new Vector3();
const goal = new Vector3();
const way = new Vector3();
const side = new Vector3();
const other = new Vector3();
