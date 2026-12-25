import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { sphere } from './enemies/shapes';
import { Entity } from './Entity';
import type { Hazard } from './Hazard';
import { SporeField } from './hazards/SporeField';
import { clamp, rotateToRef } from './mathUtils';
import { PartModel } from './PartModel';
import type { World } from './World';

/** Radius of a growth when it has just taken root, and when it is about to burst. */
const SEEDLING = 3.5;
const RIPE = 14;
const BURST_DAMAGE = 1300;
/** Flying past within this distance sprays serum on a growth. */
export const SPRAY_RANGE = 62;
/** Serum for one growth, and what comes back per second: slowly by itself, fast at the lab. */
export const DOSE = 0.24;
const REFILL = 0.028;
const REFILL_AT_LAB = 0.2;
/** Chance that a spore shell which hits the station takes root. */
const ROOTING = 0.12;
/** Seconds between two doses. */
const SPRAY_SECONDS = 0.35;

/** Place on a hull where spores can take root, and the way up from the surface. */
export interface RootPlace {
  at: Vector3;
  up: Vector3;
}

const place = (x: number, y: number, z: number, ux: number, uy: number, uz: number): RootPlace => ({
  at: new Vector3(x, y, z),
  up: new Vector3(ux, uy, uz).normalize(),
});

/** Bare spots on the outside of the repair station, see the collision shapes in Station.ts. */
export const STATION_ROOTS: readonly RootPlace[] = [
  place(0, 40, -42, 0, 1, 0),
  place(88, 5, -42, 1, 0.1, 0),
  place(-88, 5, -42, -1, 0.1, 0),
  place(0, -4, -102, 0, 0, -1),
  place(0, -38, -42, 0, -1, 0),
  place(37, 16, 62, 1, 0.5, 0),
  place(-37, 16, 62, -1, 0.5, 0),
  place(0, -20, 78, 0, -1, 0.2),
  place(48, 11, -44, 0.2, 1, 0),
  place(-48, 11, -44, -0.2, 1, 0),
];

/** The same on a freighter. */
export const FREIGHTER_ROOTS: readonly RootPlace[] = [
  place(0, 14, 34, 0, 1, 0.2),
  place(16, -2, 8, 1, 0.1, 0),
  place(-16, -2, -14, -1, 0.1, 0),
  place(0, 9, -20, 0, 1, 0),
];

/**
 * A lump of living tissue on a friendly hull. It swells until it bursts, tears the hull and
 * spreads. Serum kills it cleanly; shot off, it leaves a cloud behind that seeds new ones.
 */
export class SporeBlister extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 85, isVital: true }]);
  shapes = [sphere('hull', [0, 0, 0], SEEDLING)];
  readonly boundingRadius = RIPE;
  /** 0 seedling, 1 ripe. */
  growth = 0;
  isCured = false;

  constructor(
    readonly host: Entity,
    readonly root: RootPlace,
    /** Seconds from the seed to the burst. */
    private readonly seconds: number,
  ) {
    super('spore_blister', 'alien');
    this.surface = 'flesh';
    this.follow();
  }

  /** Radius it has now. */
  get radius(): number {
    return SEEDLING + (RIPE - SEEDLING) * this.growth;
  }

  step(world: World, dt: number): void {
    if (!this.host.isAlive) {
      world.vanish(this);
      return;
    }
    this.growth = Math.min(1, this.growth + dt / this.seconds);
    this.shapes = [sphere('hull', [0, 0, 0], this.radius)];
    this.follow();
    if (this.growth < 1) return;
    // Ripe: it tears the hull open and throws its spores around.
    const { position, host, root } = this;
    const normal = rotateToRef(root.up, host.rotation, new Vector3());
    world.events.emit('blast', { position: position.clone(), radius: 46, damage: 'corrosive' });
    const into = normal.negate();
    const at = position.clone();
    world.damageEntity(host, 'hull', BURST_DAMAGE, 'corrosive', at, normal, into, this.id);
    this.spread(world, 1);
    world.vanish(this);
  }

  override onDestroyed(world: World): void {
    if (!this.isCured) this.spread(world, 0.75);
  }

  /** Dies without a trace. */
  cure(world: World): void {
    this.isCured = true;
    world.events.emit('blast', { position: this.position.clone(), radius: 24, damage: 'plasma' });
    world.vanish(this);
  }

  private spread(world: World, density: number): void {
    rotateToRef(this.root.up, this.host.rotation, offset).scaleInPlace(38);
    SporeField.of(world).add({
      position: offset.addInPlace(this.position),
      radius: 62,
      density,
      growth: 1.2,
      life: 16,
      drift: this.host.velocity,
    });
  }

  private follow(): void {
    const { host, root } = this;
    rotateToRef(root.at, host.rotation, this.position).addInPlace(host.position);
    this.velocity.copyFrom(host.velocity);
    // Its own up axis stands on the hull.
    Quaternion.FromUnitVectorsToRef(Vector3.UpReadOnly, root.up, upright);
    host.rotation.multiplyToRef(upright, this.rotation);
  }
}

export interface InfectionPlan {
  /** Seconds from the seed to the burst of a growth on the station. */
  ripening: number;
  /** Growths on the station at the same time, at most. */
  most: number;
}

/**
 * The fight for an infected station: spores that hit its hull or hang over it take root, and the
 * ship carries serum that kills every growth it flies past.
 */
export class Infection implements Hazard {
  readonly kind = 'infection';
  isActive = true;
  readonly blisters: SporeBlister[] = [];
  /** Serum on board, 0 to 1. */
  serum = 1;
  /** Share of the cure that is brewed. It rests while the laboratory is overgrown. */
  brew = 0;
  /** Growths on the station with which the laboratory still works. */
  readonly tolerance = 2;
  brewSeconds = 160;
  cured = 0;
  private sprayIn = 0;
  private seedIn = 2;

  constructor(
    world: World,
    readonly station: Entity & { readonly dockPosition: Vector3 },
    readonly plan: InfectionPlan,
  ) {
    world.events.on('hit', ({ targetId, damage, position }) => {
      // A spore shell that found its mark.
      if (targetId !== station.id || damage !== 'corrosive') return;
      if (world.rng.chance(ROOTING)) this.seed(world, position);
    });
  }

  /** Growths that sit on the station itself. */
  get onStation(): SporeBlister[] {
    return this.blisters.filter(({ host, isAlive }) => isAlive && host === this.station);
  }

  get isBrewing(): boolean {
    return this.onStation.length <= this.tolerance;
  }

  /** The free place nearest to a point takes the seed. Without a point, any free place. */
  seed(world: World, near?: Vector3): SporeBlister | null {
    const { onStation, plan, station } = this;
    if (onStation.length >= plan.most) return null;
    const free = STATION_ROOTS.filter((root) => !onStation.some((entry) => entry.root === root));
    if (free.length === 0) return null;
    const distance = ({ at }: RootPlace): number =>
      near
        ? Vector3.Distance(rotateToRef(at, station.rotation, offset).add(station.position), near)
        : world.rng.next();
    const root = free
      .map((entry) => ({ entry, gap: distance(entry) }))
      .sort((a, b) => a.gap - b.gap)[0]?.entry;
    return root ? this.plant(world, station, root, plan.ripening) : null;
  }

  plant(world: World, host: Entity, root: RootPlace, seconds: number): SporeBlister {
    const blister = world.spawn(new SporeBlister(host, root, seconds));
    this.blisters.push(blister);
    return blister;
  }

  step(world: World, dt: number): void {
    for (let i = this.blisters.length - 1; i >= 0; i--) {
      if (!this.blisters[i]?.isAlive) this.blisters.splice(i, 1);
    }
    if (this.isBrewing) this.brew = Math.min(1, this.brew + dt / this.brewSeconds);
    this.seedFromClouds(world, dt);
    this.spray(world, dt);
  }

  /** Spores that hang over the hull find a crack in it sooner or later. */
  private seedFromClouds(world: World, dt: number): void {
    this.seedIn -= dt;
    if (this.seedIn > 0) return;
    this.seedIn = 5;
    const reach = this.station.boundingRadius;
    for (const cloud of SporeField.of(world).clouds) {
      if (cloud.density < 0.3) continue;
      if (Vector3.Distance(cloud.position, this.station.position) > reach + cloud.radius) continue;
      this.seed(world, cloud.position);
      return;
    }
  }

  private spray(world: World, dt: number): void {
    const { player } = world;
    if (!player?.isAlive) return;
    const isAtLab = Vector3.Distance(player.position, this.station.dockPosition) < 170;
    this.serum = clamp(this.serum + (isAtLab ? REFILL_AT_LAB : REFILL) * dt, 0, 1);
    this.sprayIn -= dt;
    if (this.sprayIn > 0 || this.serum < DOSE) return;
    for (const blister of this.blisters) {
      const gap = Vector3.Distance(blister.position, player.position) - blister.radius;
      if (!blister.isAlive || gap > SPRAY_RANGE) continue;
      this.serum -= DOSE;
      this.sprayIn = SPRAY_SECONDS;
      this.cured++;
      blister.cure(world);
      return;
    }
  }
}

const offset = new Vector3();
/** Shared by `follow`, which runs for one growth after the other. */
const upright = new Quaternion();
