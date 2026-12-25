import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Telegraph } from '@/contracts/telegraph';
import type { ColliderShape } from '@/gameplay/collision';
import { ForgeTitan, PLATES } from '@/gameplay/enemies/ForgeTitan';
import type { Plate } from '@/gameplay/enemies/ForgeTitan';
import { damp, forwardToRef, rotateToRef } from '@/gameplay/mathUtils';
import { FlipbookLayer } from '@/vfx/flipbooks';
import { GlowKind } from '@/vfx/Glows';
import { burstingSparks, flash, setScaled, sparkFan, WARM } from '@/vfx/recipes';
import { RingKind } from '@/vfx/Rings';

import { Emission, placeOf, turnOf } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';

/** Metres around the magnet from which loose metal is dragged in. */
const PULL_REACH = 620;

interface PlateGlow {
  readonly plate: Plate;
  readonly center: Vector3;
  readonly half: Vector3;
  heat: number;
}

/** The Forge Titan at work: its magnet, its open furnace, and the plates it heats. */
export class ForgeViews implements HazardView {
  private readonly titans: readonly ForgeTitan[];
  private readonly plates: PlateGlow[] = [];
  private readonly hammer = new Vector3();
  private readonly furnace = new Vector3();
  private readonly pull = new Emission();
  private readonly jet = new Emission();
  private readonly embers = new Emission();
  private magnet = 0;
  private vent = 0;
  private soft = 0;
  private isMeasured = false;

  constructor(private readonly context: HazardContext) {
    this.titans = context.roster.of(ForgeTitan);
  }

  /** The hammer comes down with a shock, not with a ball of fire; metal pours, it does not flash. */
  claims({ shape, ownerId }: Telegraph): boolean {
    const { world, kit, vfx } = this.context;
    if (!(world.entity(ownerId) instanceof ForgeTitan)) return false;
    if (shape.kind === 'corridor') {
      // The second warning of a wall runs out where the wall ends: nothing lands there.
      if (shape.length > 50) this.pour(shape.origin, shape.direction);
      return true;
    }
    if (shape.kind !== 'sphere') return false;
    const { center, radius } = shape;
    const { birth } = vfx;
    flash(kit, birth, center, STILL, radius * 0.9, WARM, 9, 0.2);
    kit.lights.flash(birth, center, STILL, WARM, 320_000, 0.7);
    kit.distortion?.shock(birth, center, STILL, radius * 0.2, radius * 1.9, 0.75, 1, 0.1);
    const { spec } = kit.glows;
    spec.kind = GlowKind.Shell;
    spec.position.copyFrom(center);
    spec.drift.setAll(0);
    spec.life = 0.5;
    spec.startSize = radius * 0.2;
    spec.endSize = radius;
    spec.fade = 1.2;
    spec.heatShare = 0;
    setScaled(spec.tint, WARM, 3);
    kit.glows.emit(birth);
    sparkFan(kit, birth, center, STILL, {
      count: 520,
      direction: UP,
      spread: 40,
      slowest: 30,
      fastest: radius * 2.6,
      shortest: 0.4,
      longest: 1.6,
      width: 0.22,
      drag: 1.9,
      scatter: 26,
    });
    burstingSparks(kit, birth, center, STILL, UP, 40, 22, 190, 0.2);
    vfx.feelBlast(center, radius * 0.6, 1);
    return true;
  }

  update(now: number, dt: number, blend: number): void {
    const { hasModel } = this.context;
    const [titan] = this.titans;
    if (!titan) return;
    if (!this.isMeasured) this.measure(titan.shapes);
    placeOf(titan, blend, place);
    turnOf(titan, blend, turn);
    forwardToRef(turn, front);
    this.showMagnet(titan, now, dt);
    this.showFurnace(titan, now, dt);
    this.showPlates(titan, now, dt, hasModel(titan.kind));
  }

  /** Reads the zones from the collision volumes, so the glow is always where the shots count. */
  private measure(shapes: readonly ColliderShape[]): void {
    this.isMeasured = true;
    for (const shape of shapes) {
      if (shape.kind === 'sphere' && shape.part === 'hammer') this.hammer.copyFrom(shape.center);
      if (shape.kind === 'sphere' && shape.part === 'furnace') this.furnace.copyFrom(shape.center);
      const plate = PLATES.find((id) => id === shape.part);
      if (plate && shape.kind === 'box') {
        this.plates.push({ plate, center: shape.center, half: shape.half, heat: 0 });
      }
    }
  }

  // ----------------------------------------------------------------- magnet

  private showMagnet(titan: ForgeTitan, now: number, dt: number): void {
    const { world, volumes, kit } = this.context;
    const { rng, sparks, lightning } = kit;
    this.magnet = damp(this.magnet, titan.magnet ? 1 : 0, titan.magnet ? 0.35 : 0.1, dt);
    if (this.magnet < 0.02) return;
    const power = this.magnet;
    rotateToRef(this.hammer, turn, at).addInPlace(place);
    const { player } = world;
    const target = player?.isAlive ? player.position : kit.frame.eye;
    target.subtractToRef(at, way);
    const distance = Math.max(1, way.length());
    way.scaleInPlace(1 / distance);
    volumes.rings.flare(at, 95, STEEL, 1.5 * power);
    // Rings run from the ship to the hammer: that is where it drags you.
    for (let i = 0; i < 4; i++) {
      const x = (now * 0.75 + i / 4) % 1;
      const along = Math.min(distance, PULL_REACH) * (1 - x) ** 1.3;
      way.scaleToRef(along, spot).addInPlace(at);
      const width = 26 + along * 0.11;
      const seen = Math.min(1, x * 5) * Math.min(1, (1 - x) * 8);
      volumes.rings.add(RingKind.Line, spot, way, width, STEEL, power * seen * 0.34, 0.01);
    }
    volumes.rings.add(RingKind.Inwards, at, way, 130, STEEL, power * 0.8, 0.014, (now * 0.8) % 1);
    // Filings stream in, straight and ever denser towards the pole.
    for (let i = this.pull.due(420 * power, dt); i > 0; i--) {
      const { spec } = sparks;
      const isNearShip = rng.next() < 0.6;
      if (isNearShip) {
        kit.anyDirectionToRef(spot).scaleInPlace(rng.range(8, 130)).addInPlace(target);
      } else kit.anyDirectionToRef(spot).scaleInPlace(rng.range(90, 420)).addInPlace(at);
      spec.position.copyFrom(spot);
      at.subtractToRef(spot, spec.velocity);
      const reach = Math.max(1, spec.velocity.length());
      const speed = rng.range(230, 420);
      spec.life = Math.min(1.1, reach / speed);
      spec.velocity.scaleInPlace(speed / reach);
      spec.drift.setAll(0);
      spec.drag = 0;
      spec.width = rng.range(0.05, 0.13);
      spec.heat = 1;
      spec.curl = 0.012;
      setScaled(spec.tint, STEEL, 0.9);
      spec.tintShare = 1;
      sparks.emit(now);
    }
    if (rng.next() < dt * 16 * power) {
      const { spec } = lightning;
      kit.anyDirectionToRef(spot);
      spot.scaleToRef(24, spec.from).addInPlace(at);
      spot.scaleToRef(rng.range(50, 105), spec.to).addInPlace(at);
      spec.width = 0.3;
      spec.wander = 11;
      spec.arms = 0.6;
      spec.life = rng.range(0.12, 0.25);
      setScaled(spec.tint, STEEL, 9);
      lightning.emit(now);
    }
    kit.lights.flash(now, at, titan.velocity, STEEL, 22_000 * power, 0.07, 0.4);
  }

  // ---------------------------------------------------------------- furnace

  private showFurnace(titan: ForgeTitan, now: number, dt: number): void {
    const { volumes, kit } = this.context;
    const { rng, puffs, sparks } = kit;
    const isOpen = titan.venting > 0 && titan.isAlive;
    this.vent = damp(this.vent, isOpen ? 1 : 0, isOpen ? 0.2 : 0.45, dt);
    const idle = titan.phase >= 3 ? 0.22 : 0;
    const power = Math.max(this.vent, idle);
    if (power < 0.02) return;
    rotateToRef(this.furnace, turn, at).addInPlace(place);
    front.scaleAndAddToRef(9, at);
    const beat = 0.88 + 0.12 * Math.sin(now * 7);
    volumes.rings.flare(at, 62, FURNACE_LIGHT, 1.5 * power * beat);
    volumes.rings.add(
      RingKind.Iris,
      at,
      front,
      27,
      FURNACE_LIGHT,
      0.45 * this.vent,
      0.03,
      this.vent,
    );
    kit.lights.flash(now, at, titan.velocity, FURNACE_LIGHT, 60_000 * power * beat, 0.07, 0.3);
    if (this.vent < 0.05) return;
    kit.distortion?.addHaze(at, front, 150, 34, 0.45 * this.vent);
    for (let i = this.jet.due(62 * this.vent, dt); i > 0; i--) {
      const { spec } = puffs;
      kit.aroundToRef(front, 0.5, way);
      way.scaleToRef(rng.range(4, 16), spec.position).addInPlace(at);
      way.scaleToRef(rng.range(60, 130), spec.velocity);
      spec.layer = rng.next() < 0.5 ? FlipbookLayer.FireballA : FlipbookLayer.FireballB;
      spec.from = rng.range(0.03, 0.12);
      spec.to = 0.7;
      spec.drift.copyFrom(titan.velocity);
      spec.drag = 1.5;
      spec.life = rng.range(0.6, 1.15);
      spec.startSize = rng.range(10, 16);
      spec.endSize = rng.range(30, 52);
      spec.angle = rng.range(0, Math.PI * 2);
      spec.spin = rng.range(-0.7, 0.7);
      spec.isMirrored = rng.next() < 0.5;
      spec.tint.set(0.05, 0.046, 0.044);
      spec.opacity = 0.75;
      spec.heat = 1.5;
      spec.cooling = 0.55;
      spec.power = 10;
      spec.erosion = 0.95;
      puffs.emit(now - rng.next() * dt);
    }
    for (let i = this.embers.due(190 * this.vent, dt); i > 0; i--) {
      const { spec } = sparks;
      kit.aroundToRef(front, 0.8, way);
      way.scaleToRef(rng.range(2, 18), spec.position).addInPlace(at);
      way.scaleToRef(rng.range(50, 230), spec.velocity);
      spec.drift.copyFrom(titan.velocity);
      spec.drag = 1.5;
      spec.life = rng.range(0.5, 1.6);
      spec.width = rng.range(0.08, 0.24);
      spec.heat = 1.05;
      spec.curl = 0.05;
      spec.tintShare = 0;
      sparks.emit(now);
    }
  }

  // ----------------------------------------------------------------- plates

  private showPlates(titan: ForgeTitan, now: number, dt: number, isModelled: boolean): void {
    const { volumes, kit } = this.context;
    this.soft = damp(this.soft, titan.isSoft ? 1 : 0, 0.6, dt);
    for (const entry of this.plates) {
      const isWorking = titan.parts.conditionOf(entry.plate) > 0;
      const wanted = !isWorking ? 0 : titan.isGlowing(entry.plate) ? 1 : 0.62 * this.soft;
      entry.heat = damp(entry.heat, wanted, wanted > entry.heat ? 0.7 : 0.9, dt);
      if (entry.heat < 0.02) continue;
      const { center, half, heat } = entry;
      rotateToRef(center, turn, at).addInPlace(place);
      // The volume is a little larger than the plate: rivets and rims have to glow as well.
      volumes.decals.heat(at, front, half.x + 3, half.y + 3, half.z + 9, heat, center.x * 0.13);
      const size = Math.max(half.x, half.y);
      const beat = 0.85 + 0.15 * Math.sin(now * 5 + center.x);
      front.scaleToRef(half.z + 6, spot).addInPlace(at);
      volumes.rings.flare(spot, size * 2.6, FURNACE_LIGHT, (isModelled ? 0.6 : 1.4) * heat * beat);
      kit.lights.flash(now, spot, titan.velocity, FURNACE_LIGHT, 9000 * heat * beat, 0.07);
      if (kit.rng.next() < dt * 26 * heat) this.shedSpark(titan, half, now);
    }
  }

  private shedSpark(titan: ForgeTitan, half: Vector3, now: number): void {
    const { kit } = this.context;
    const { rng, sparks } = kit;
    const { spec } = sparks;
    way.set(rng.range(-half.x, half.x), rng.range(-half.y, half.y), half.z);
    rotateToRef(way, turn, spec.position).addInPlace(at);
    kit.aroundToRef(front, 0.9, spec.velocity).scaleInPlace(rng.range(8, 40));
    spec.drift.copyFrom(titan.velocity);
    spec.drag = 1;
    spec.life = rng.range(0.6, 1.5);
    spec.width = 0.14;
    spec.heat = 1;
    spec.curl = 0.05;
    spec.tintShare = 0;
    sparks.emit(now);
  }

  /** The ladle tips: a gush of drops where the wall sets out. */
  private pour(origin: Vector3, direction: Vector3): void {
    const { kit, vfx } = this.context;
    flash(kit, vfx.birth, origin, STILL, 70, FURNACE_LIGHT, 7, 0.25);
    kit.lights.flash(vfx.birth, origin, STILL, FURNACE_LIGHT, 200_000, 0.8);
    sparkFan(kit, vfx.birth, origin, STILL, {
      count: 380,
      direction,
      spread: 0.8,
      slowest: 60,
      fastest: 330,
      shortest: 0.4,
      longest: 1.4,
      width: 0.4,
      drag: 1.3,
      scatter: 20,
    });
    vfx.feelBlast(origin, 30, 0.6);
  }
}

const UP = new Vector3(0, 1, 0);
const STILL = new Vector3();
const STEEL = new Color3(0.5, 0.72, 1);
const FURNACE_LIGHT = new Color3(1, 0.43, 0.08);
const place = new Vector3();
const at = new Vector3();
const spot = new Vector3();
const way = new Vector3();
const front = new Vector3();
const turn = new Quaternion();
