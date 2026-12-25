import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import { SiegeGun } from '@/gameplay/enemies/SiegeGun';
import { Bastion, CANNON } from '@/gameplay/enemies/Bastion';
import { clamp, damp, rotateToRef } from '@/gameplay/mathUtils';
import { emitDischarge } from '@/vfx/electric';
import { emitExplosion } from '@/vfx/explosions';
import { FlipbookLayer } from '@/vfx/flipbooks';
import { FACTION_COLORS } from '@/vfx/palette';
import { flash, setScaled, sparkFan } from '@/vfx/recipes';
import { RingKind } from '@/vfx/Rings';
import { ShellKind } from '@/vfx/Shells';

import { Emission, placeOf, turnOf } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';

/** Coil and muzzle of a siege gun in its own frame. */
const COIL = new Vector3(0, 21, -13);
const MUZZLE = new Vector3(0, 23, 40);
/** The great cannon has its lens in front and gathers its charge from behind. */
const CANNON_BACK = 34;
/** Last seconds of a loading, in which the gun no longer follows its prey. */
const LOCKED = 0.95;

interface Loading {
  startsAt: number;
  firesAt: number;
  /** Blends out after the shot. */
  heat: number;
  readonly dust: Emission;
}

/** One heavy gun in this frame. */
interface Charge {
  readonly coil: Vector3;
  readonly muzzle: Vector3;
  /** 1 for a siege gun, more for the great cannon. */
  size: number;
}

/**
 * Guns that take seconds to load: light that is sucked into the coil, runs down the barrel and
 * swells at the muzzle. Gold is what can be shot, magenta is what is about to come out.
 */
export class HeavyGuns implements HazardView {
  private readonly guns: readonly SiegeGun[];
  private readonly forts: readonly Bastion[];
  private readonly loadings = new WeakMap<object, Loading>();
  private readonly unsubscribe: () => void;

  constructor(private readonly context: HazardContext) {
    const { roster, world } = context;
    this.guns = roster.of(SiegeGun);
    this.forts = roster.of(Bastion);
    this.unsubscribe = world.events.on('abilityUsed', (event) => {
      if (event.ability === 'backfire') this.backfire(event);
    });
  }

  update(now: number, dt: number, blend: number): void {
    for (const gun of this.guns) {
      if (!gun.isAlive) continue;
      placeOf(gun, blend, place);
      turnOf(gun, blend, turn);
      rotateToRef(COIL, turn, charge.coil).addInPlace(place);
      rotateToRef(MUZZLE, turn, charge.muzzle).addInPlace(place);
      charge.size = 1;
      this.show(gun, gun.firesAt, now, dt);
    }
    for (const fort of this.forts) {
      if (!fort.isAlive) continue;
      const { cannonFiresAt } = fort;
      charge.muzzle.copyFrom(fort.toWorld(CANNON));
      // It follows its prey: the charge gathers behind the lens, wherever that points.
      const aim = this.context.world.telegraphs.active.find(
        ({ ownerId, landsAt, shape }) =>
          ownerId === fort.id && shape.kind === 'beam' && Math.abs(landsAt - cannonFiresAt) < 0.1,
      );
      if (aim?.shape.kind === 'beam') axis.copyFrom(aim.shape.direction);
      axis.scaleToRef(-CANNON_BACK, charge.coil).addInPlace(charge.muzzle);
      axis.scaleAndAddToRef(16, charge.muzzle);
      charge.size = 2.3;
      this.show(fort, cannonFiresAt, now, dt);
    }
  }

  /** Smoke and glowing gas that hang at the muzzle once the shot is out. */
  recoil({ ownerId, origin, end, radius }: GameEvents['beamFired']): void {
    const owner = this.context.world.entity(ownerId);
    if (!(owner instanceof SiegeGun)) return;
    const { kit, vfx } = this.context;
    const { rng, puffs } = kit;
    end.subtractToRef(origin, way).normalize();
    const { spec } = puffs;
    for (let i = kit.count(16); i > 0; i--) {
      kit.aroundToRef(way, 0.55, offset);
      spec.position.copyFrom(origin);
      offset.scaleToRef(rng.range(12, 80), spec.velocity);
      spec.drift.setAll(0);
      spec.layer = rng.next() < 0.5 ? FlipbookLayer.FireballA : FlipbookLayer.FireballB;
      spec.from = rng.range(0.2, 0.4);
      spec.to = 1;
      spec.drag = 2.2;
      spec.life = rng.range(1, 2.4);
      spec.startSize = radius * rng.range(0.4, 0.8);
      spec.endSize = radius * rng.range(1.4, 2.6);
      spec.angle = rng.range(0, Math.PI * 2);
      spec.spin = rng.range(-0.5, 0.5);
      spec.isMirrored = rng.next() < 0.5;
      spec.tint.set(0.08, 0.07, 0.075);
      spec.opacity = 0.5;
      spec.heat = 0.8;
      spec.cooling = 0.7;
      spec.power = 5;
      spec.erosion = 1;
      puffs.emit(vfx.birth + 0.1 + rng.next() * 0.3);
    }
  }

  dispose(): void {
    this.unsubscribe();
  }

  private show(gun: object, firesAt: number, now: number, dt: number): void {
    let loading = this.loadings.get(gun);
    if (!loading) {
      loading = { startsAt: 0, firesAt: 0, heat: 0, dust: new Emission() };
      this.loadings.set(gun, loading);
    }
    if (firesAt > 0 && loading.firesAt !== firesAt) loading.startsAt = now;
    loading.firesAt = firesAt;
    const isLoading = firesAt > 0;
    const span = Math.max(firesAt - loading.startsAt, 0.5);
    const x = isLoading ? clamp((now - loading.startsAt) / span, 0, 1) : 0;
    loading.heat = isLoading ? x : damp(loading.heat, 0, 0.5, dt);
    const { heat, dust } = loading;
    if (heat < 0.004) return;
    const { volumes, kit } = this.context;
    const { rings, threads, shells } = volumes;
    const { coil, muzzle, size } = charge;
    const isLocked = isLoading && firesAt - now < LOCKED;
    const beat = isLocked
      ? 0.72 + 0.28 * Math.sin(now * 58)
      : 1 + 0.14 * Math.sin(now * (6 + 22 * heat));
    // The coil: bare, golden, the place to shoot at.
    const gold = beat * (0.35 + 0.65 * heat);
    rings.flare(coil, (17 + 22 * heat) * size, WEAK_SPOT, 1.7 * gold);
    shells.add(ShellKind.Skin, coil, 9.6 * size, WEAK_SPOT, 1.5 * gold);
    kit.lights.flash(now, coil, STILL, WEAK_SPOT, 9000 * gold * size * size, 0.07, 0.2);
    if (!isLoading) return;
    kit.frame.eye.subtractToRef(coil, way);
    const far = way.length();
    way.scaleInPlace(1 / Math.max(far, 1));
    // The clock: the opening of the ring closes as the shot comes nearer.
    rings.add(
      RingKind.Iris,
      coil,
      way,
      16 * size,
      WEAK_SPOT,
      0.85,
      0.024,
      1 - 0.85 * x,
      now * 0.25,
    );
    if (far > 2200) return;
    // The barrel: beads of light race down to the muzzle, and rings slide along it.
    for (let k = 0; k < 3; k++) {
      threads
        .style((0.3 + 0.5 * x) * size, (0.5 + 1.6 * x) * size, 0, 3 + 11 * x, 24 * size)
        .add(coil, muzzle, HOT, (0.4 + 2 * x) * beat, k * 0.33);
    }
    muzzle.subtractToRef(coil, axisOfBarrel).normalize();
    for (let k = 0; k < 4; k++) {
      const y = (now * (0.8 + 2.4 * x) + k / 4) % 1;
      Vector3.LerpToRef(coil, muzzle, y, at);
      rings.add(
        RingKind.Line,
        at,
        axisOfBarrel,
        (6.4 + 1.6 * y) * size,
        HOT,
        (0.3 + 1.1 * x) * Math.sin(y * Math.PI),
        0.05,
      );
    }
    // The muzzle: a small sun that is ready to burst.
    const ball = x * x;
    shells.add(ShellKind.Discharge, muzzle, (1.5 + 8.5 * ball) * size, HOT, 1.6 * ball * beat);
    rings.flare(muzzle, (8 + 42 * ball) * size, HOT, (0.4 + 3 * ball) * beat);
    kit.lights.flash(now, muzzle, STILL, HOT, 20_000 * ball * beat * size * size, 0.07, 0.3);
    kit.distortion?.addHaze(muzzle, axisOfBarrel, 1, 18 * size, 0.4 * ball);
    this.gather(coil, size, x, dust, now, dt);
  }

  /** Matter from all around is drawn into the open coil. */
  private gather(
    coil: Vector3,
    size: number,
    x: number,
    dust: Emission,
    now: number,
    dt: number,
  ): void {
    const { kit } = this.context;
    const { rng, sparks, lightning } = kit;
    const { spec } = sparks;
    for (let i = dust.due((40 + 190 * x) * kit.density, dt); i > 0; i--) {
      kit.anyDirectionToRef(way);
      spec.life = rng.range(0.3, 0.7);
      way.scaleToRef(rng.range(22, 62) * size, spec.velocity);
      coil.addToRef(spec.velocity, spec.position);
      spec.velocity.scaleInPlace(-0.95 / spec.life);
      spec.drift.setAll(0);
      spec.drag = 0;
      spec.width = rng.range(0.08, 0.22) * size;
      spec.heat = 1;
      spec.curl = 0.04;
      setScaled(spec.tint, WEAK_SPOT, 0.8);
      spec.tintShare = 1;
      sparks.emit(now);
    }
    if (rng.next() > dt * (8 + 34 * x)) return;
    const { spec: bolt } = lightning;
    kit.anyDirectionToRef(way);
    way.scaleToRef(6 * size, bolt.from).addInPlace(coil);
    kit.aroundToRef(way, 0.9, offset);
    offset.scaleToRef(rng.range(13, 24) * size, bolt.to).addInPlace(coil);
    bolt.width = 0.16 * size;
    bolt.wander = 3.5 * size;
    bolt.arms = 0.5;
    bolt.life = rng.range(0.07, 0.16);
    setScaled(bolt.tint, WEAK_SPOT, 8);
    lightning.emit(now);
  }

  /** Hit in time: the charge goes off in the barrel, out of both of its ends. */
  private backfire({ entityId, position }: GameEvents['abilityUsed']): void {
    const { world, kit, vfx } = this.context;
    const { birth } = vfx;
    const owner = world.entity(entityId);
    const size = owner instanceof Bastion ? 2.4 : 1;
    emitExplosion(kit, {
      birth,
      position,
      velocity: STILL,
      size: 13 * size,
      surface: 'metal',
      richness: 0.9,
    });
    emitDischarge(kit, birth, position, 62 * size, STILL, HOT);
    flash(kit, birth, position, STILL, 62 * size, WEAK_SPOT, 10, 0.22);
    kit.lights.flash(birth, position, STILL, WEAK_SPOT, 160_000 * size * size, 0.8);
    if (owner) {
      rotateToRef(BARREL, owner.rotation, way);
      for (const sign of [-1, 1]) {
        way.scaleToRef(sign, offset);
        sparkFan(kit, birth, position, STILL, {
          count: 170,
          direction: offset,
          spread: 0.34,
          slowest: 40,
          fastest: 330 * Math.sqrt(size),
          shortest: 0.3,
          longest: 1.5,
          width: 0.26 * size,
          heat: 1.15,
          scatter: 5 * size,
        });
      }
    }
    vfx.feelBlast(position, 24 * size, 0.9);
  }
}

const BARREL = new Vector3(0, 0.06, 1).normalize();
const WEAK_SPOT = new Color3(1, 0.64, 0.2);
/** What comes out of alien guns is magenta, however large they are. */
const HOT = FACTION_COLORS.alien;
const STILL = new Vector3();
const place = new Vector3();
const turn = new Quaternion();
const axis = new Vector3(0, 0, -1);
const axisOfBarrel = new Vector3();
const way = new Vector3();
const offset = new Vector3();
const at = new Vector3();
const charge: Charge = { coil: new Vector3(), muzzle: new Vector3(), size: 1 };
