import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';

import type { ColliderShape } from '../collision';
import type { Damage, Entity } from '../Entity';
import { rotateToRef, unrotateToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import type { Script } from '../Script';
import type { World } from '../World';
import { announceBeam, announceBlast, predict } from './attacks';
import { Boss, withoutParts } from './Boss';
import type { Lane } from './Boss';
import { spawnDrones } from './Drone';
import { GunTower } from './GunTower';
import { Interceptor } from './Interceptor';
import { box, capsule, sphere } from './shapes';

/**
 * The trench runs along local Z through the whole fortress and is open above. Everything about
 * it is measured from the middle of its floor.
 */
export const TRENCH = { halfWidth: 65, height: 100, halfLength: 450 } as const;

export const REACTORS: readonly { id: string; z: number }[] = [
  { id: 'reactor_1', z: -210 },
  { id: 'reactor_2', z: 60 },
  { id: 'reactor_3', z: 330 },
];
export const REACTOR_IDS = REACTORS.map(({ id }) => id);
export const REACTOR_HEIGHT = 22;
export const CANNON = new Vector3(-125, 150, -250);

const SHAPES: readonly ColliderShape[] = [
  ...REACTORS.map(({ id, z }) => sphere(id, [0, REACTOR_HEIGHT, z], 19)),
  sphere('cannon', [CANNON.x, CANNON.y, CANNON.z], 20),
  capsule('hull', [CANNON.x, 98, CANNON.z], [CANNON.x, 126, CANNON.z], 16),
  // Keel under the trench and the two halves beside it
  box('hull', [0, -32, 0], [185, 32, 450]),
  box('hull', [-125, 50, 0], [60, 50, 450]),
  box('hull', [125, 50, 0], [60, 50, 450]),
  // Bridges between the reactors
  box('hull', [0, 92, -75], [65, 8, 14]),
  box('hull', [0, 92, 195], [65, 8, 14]),
  // Low ridges along the outer edges, which the towers shoot over, and a keep on each corner
  ...[-1, 1].flatMap((side) => [
    box('hull', [side * 162, 103, 0], [14, 3, 398]),
    ...[-423, 423].map((z) => box('hull', [side * 164, 118, z], [17, 18, 23])),
  ]),
];

/** Gun towers in two rows along the edges of the trench. */
const TOWER_Z = [-380, -120, 0, 130, 260, 390] as const;
/** The bars of a laser wall stand this far apart, and are this thick. */
export const BAR_SPACING = 26;
export const BAR_RADIUS = 9;
const CANNON_LOAD = 6;
/** Damage to the open lens that sets the charge off inside the cannon. */
const BACKFIRE_AT = 800;
/** Damage to a reactor that makes it vent. */
const VENT_AT = 1100;
/** Seconds from the last reactor to the end. */
const COLLAPSE_SECONDS = { easy: 26, normal: 21, hard: 17 } as const;
export const BLAST_RADIUS = 1350;

/**
 * Boss of chapter 9, a fortress of nine hundred metres with a trench through it. Its towers and
 * its great cannon rule the space around, and none of them reaches down into the trench. Down
 * there the three reactors lie one behind the other, guarded by walls of laser with a gap in
 * each. When the last one breaks, everything goes: whoever is still close goes with it.
 */
export class Bastion extends Boss {
  readonly phases = 3;
  readonly parts = new PartModel([
    // Nothing breaks the fortress itself: it goes with the third reactor.
    { id: 'hull', toughness: 1e6, isVital: true, armour: 1 },
    { id: 'cannon', toughness: 2600, overflow: 0, armour: 0.95 },
    ...REACTOR_IDS.map((id, i) => ({ id, toughness: 5200, overflow: 0, armour: i === 0 ? 0 : 1 })),
  ]);
  shapes = SHAPES;
  readonly boundingRadius = 510;
  override scrap = 330;
  override readonly stunFactor = 0;
  protected readonly flight = { speed: 0, turnRate: 0, thrustResponse: 1 };

  readonly towers: GunTower[] = [];
  /** Simulation time of the final explosion, 0 before the last reactor is gone. */
  blowsAt = 0;
  /** Simulation time at which the great cannon fires, 0 while it is not loading. */
  cannonFiresAt = 0;
  private lensDamage = 0;
  private ventDamage = 0;
  private readonly trench: Lane = { from: new Vector3(), to: new Vector3() };
  private readonly fighters: Entity[] = [];

  constructor() {
    super('boss_bastion');
  }

  get isCollapsing(): boolean {
    return this.blowsAt > 0;
  }

  /** How close the open reactor is to letting off steam, 0 to 1. For the view. */
  get pressure(): number {
    return Math.min(1, this.ventDamage / VENT_AT);
  }

  /** The reactor that lies open now, or null. */
  get openReactor(): { id: string; position: Vector3 } | null {
    const next = REACTORS.find(({ id }) => this.parts.stateOf(id) !== PartState.Broken);
    if (!next) return null;
    return { id: next.id, position: this.toWorld(new Vector3(0, REACTOR_HEIGHT, next.z)) };
  }

  /** Along the trench to the reactor that lies open. */
  override get wayIn(): Lane | null {
    const next = REACTORS.find(({ id }) => this.parts.stateOf(id) !== PartState.Broken);
    if (!next) return null;
    const { from, to } = this.trench;
    rotateToRef(from.set(0, 60, -TRENCH.halfLength - 330), this.rotation, from);
    rotateToRef(to.set(0, REACTOR_HEIGHT, next.z), this.rotation, to);
    from.addInPlace(this.position);
    to.addInPlace(this.position);
    return this.trench;
  }

  /** From the frame of the trench, measured from the middle of its floor, to the world. */
  toWorld(local: Vector3): Vector3 {
    return rotateToRef(local, this.rotation, new Vector3()).addInPlace(this.position);
  }

  toLocal(place: Vector3): Vector3 {
    const local = place.subtract(this.position);
    return unrotateToRef(local, this.rotation, local);
  }

  isInTrench(place: Vector3, margin = 0): boolean {
    const { x, y, z } = this.toLocal(place);
    return (
      Math.abs(x) < TRENCH.halfWidth + margin &&
      y > -margin &&
      y < TRENCH.height + margin &&
      Math.abs(z) < TRENCH.halfLength + margin
    );
  }

  /** Places the gun towers. Call it once the fortress stands where it should. */
  arm(world: World): void {
    const up = rotateToRef(Vector3.UpReadOnly, this.rotation, new Vector3());
    for (const x of [-1, 1]) {
      for (const z of TOWER_Z) {
        const tower = new GunTower({ minElevation: 0.14, range: 1000, toughness: 320 });
        const place = this.toWorld(new Vector3(x * 92, TRENCH.height, z));
        this.towers.push(world.spawn(tower.settle(place, up)));
      }
    }
  }

  override onDamaged(damage: Damage, world: World): void {
    const { part, amount } = damage;
    if (part === 'cannon' && this.cannonFiresAt > 0) {
      this.lensDamage += amount;
      if (this.lensDamage >= BACKFIRE_AT) this.backfire(world);
    }
    if (!REACTOR_IDS.includes(part)) return;
    this.ventDamage += amount;
    if (this.parts.stateOf(part) !== PartState.Broken) return;
    this.openNext(world);
  }

  override onDestroyed(world: World): void {
    super.onDestroyed(world);
    world.pickups.drop(world, 'core', 6, this.position, this.velocity);
    for (const tower of this.towers) world.destroy(tower);
    for (const fighter of this.fighters) world.destroy(fighter);
  }

  protected phaseByDamage(): number {
    return Math.min(3, 1 + this.parts.countBroken(REACTOR_IDS));
  }

  protected onPhase(): void {
    this.cannonFiresAt = 0;
    this.ventDamage = 0;
  }

  protected move(): void {
    this.velocity.setAll(0);
  }

  protected *attacks(world: World, phase: number): Script {
    if (this.isCollapsing) {
      yield* this.collapse(world);
      return;
    }
    yield 2.5;
    for (let round = 0; ; round++) {
      if (phase >= 2 && round % 4 === 0) this.launchFighters(world, phase);
      const { player } = world;
      if (player?.isAlive && this.isInTrench(player.position, 25)) {
        if (this.ventDamage >= VENT_AT) yield* this.vent(world);
        else if (phase === 3 && round % 3 === 2) yield* this.sweepTrench(world);
        else yield* this.raiseWalls(world, phase, round);
      } else yield* this.fireCannon(world);
      yield (phase === 1 ? 2.2 : 1.5) * world.director.pause;
    }
  }

  private openNext(world: World): void {
    const gone = REACTOR_IDS.filter((id) => this.parts.stateOf(id) === PartState.Broken);
    this.shapes = withoutParts(SHAPES, new Set(gone));
    const next = this.openReactor;
    if (next) this.parts.setArmour(next.id, 0);
    else if (!this.isCollapsing) {
      world.telegraphs.cancelOwner(world, this.id);
      this.blowsAt = world.time + COLLAPSE_SECONDS[world.director.difficulty];
      this.script.start(this.collapse(world));
    }
  }

  /**
   * The great cannon: a beam as wide as a street that follows the prey for six seconds. The
   * trench is out of its reach, and its lens lies open while it loads.
   */
  private *fireCannon(world: World): Script {
    const prey = this.findPrey(world);
    if (!prey || this.parts.stateOf('cannon') === PartState.Broken) {
      yield 1;
      return;
    }
    const delay = world.director.warningTime(CANNON_LOAD);
    const muzzle = this.toWorld(CANNON);
    this.cannonFiresAt = world.time + delay;
    this.lensDamage = 0;
    this.parts.setArmour('cannon', 0);
    let isBlind = false;
    announceBeam(
      world,
      { owner: this, damage: 85, kind: 'plasma', warning: CANNON_LOAD },
      {
        kind: 'beam',
        origin: muzzle,
        direction: prey.position.subtract(muzzle).normalize(),
        length: 3200,
        radius: 26,
      },
      {
        lockBefore: 1,
        seconds: 1,
        track: (shape) => {
          // Loses whoever dives into the trench, and burns over their head.
          isBlind = this.isInTrench(prey.position, 5);
          const left = Math.max(0, this.cannonFiresAt - world.time);
          const goal = predict(prey, left * 0.7);
          if (isBlind) goal.copyFrom(this.toWorld(new Vector3(0, TRENCH.height + 40, 0)));
          goal.subtractToRef(shape.origin, wanted).normalize();
          Vector3.LerpToRef(shape.direction, wanted, 0.05, shape.direction);
          shape.direction.normalize();
        },
      },
    );
    yield () => this.cannonFiresAt === 0 || world.time > this.cannonFiresAt;
    this.cannonFiresAt = 0;
    if (this.parts.stateOf('cannon') !== PartState.Broken) this.parts.setArmour('cannon', 0.95);
    yield 1.5;
  }

  /** The answer to the cannon: the charge goes off inside, and the towers go silent. */
  private backfire(world: World): void {
    world.telegraphs.cancelOwner(world, this.id);
    this.cannonFiresAt = 0;
    this.lensDamage = 0;
    this.parts.setArmour('cannon', 0.95);
    const position = this.toWorld(CANNON);
    world.events.emit('abilityUsed', { entityId: this.id, ability: 'backfire', position });
    world.events.emit('blast', { position, radius: 90, damage: 'plasma' });
    const near = this.towers
      .filter((tower) => tower.isAlive)
      .sort(
        (a, b) =>
          Vector3.DistanceSquared(a.position, position) -
          Vector3.DistanceSquared(b.position, position),
      );
    near.forEach((tower, i) => {
      if (i < 2) world.destroy(tower);
      else tower.stun(world, 9);
    });
  }

  /** Walls of light across the trench, near the prey, each with a gap. */
  private *raiseWalls(world: World, phase: number, round: number): Script {
    const { player } = world;
    if (!player?.isAlive) return;
    const here = this.toLocal(player.position);
    const along = unrotateToRef(player.velocity, this.rotation, new Vector3()).z;
    for (let i = 0; i < phase; i++) {
      // The first one where the ship will be, the next ones further along.
      const z = here.z + along * 1.1 + Math.sign(along || 1) * i * 95;
      if (Math.abs(z) > TRENCH.halfLength) continue;
      const isUpright = i === 0 || (round + i) % 2 === 0;
      this.raiseWall(world, z, isUpright, 1.5 + i * 0.25);
      yield 0.35;
    }
    yield 1.6;
  }

  private raiseWall(world: World, z: number, isUpright: boolean, warning: number): void {
    const gapSize = world.director.difficulty === 'hard' ? 1 : 2;
    const gap = world.rng.int(0, 5 - gapSize);
    for (let bar = 0; bar < 5; bar++) {
      if (bar >= gap && bar < gap + gapSize) continue;
      const shift = (bar - 2) * BAR_SPACING;
      const from = isUpright
        ? new Vector3(shift, 0, z)
        : new Vector3(-TRENCH.halfWidth, TRENCH.height / 2 + shift * 0.75, z);
      const direction = isUpright ? Vector3.Up() : Vector3.Right();
      announceBeam(
        world,
        { owner: this, damage: 44, kind: 'laser', warning },
        {
          kind: 'beam',
          origin: this.toWorld(from),
          direction: rotateToRef(direction, this.rotation, direction),
          length: isUpright ? TRENCH.height : TRENCH.halfWidth * 2,
          radius: BAR_RADIUS,
        },
        { seconds: 0.6 },
      );
    }
  }

  /** One half of the trench burns from end to end. */
  private *sweepTrench(world: World): Script {
    const { player } = world;
    if (!player?.isAlive) return;
    const side = this.toLocal(player.position).x < 0 ? -1 : 1;
    for (const half of [side, -side]) {
      announceBeam(
        world,
        { owner: this, damage: 58, kind: 'plasma', warning: 1.8 },
        {
          kind: 'beam',
          origin: this.toWorld(new Vector3(half * 34, 50, TRENCH.halfLength)),
          direction: rotateToRef(Vector3.Backward(), this.rotation, new Vector3()),
          length: TRENCH.halfLength * 2,
          radius: 28,
        },
        { seconds: 0.6 },
      );
      yield 2.6 * world.director.pause;
    }
  }

  /** A battered reactor lets off steam: keep a distance. */
  private *vent(world: World): Script {
    this.ventDamage = 0;
    const reactor = this.openReactor;
    if (!reactor) return;
    const attack = { owner: this, damage: 50, kind: 'plasma', warning: 1.6 } as const;
    announceBlast(world, attack, reactor.position, 175);
    yield 2.2;
  }

  private launchFighters(world: World, phase: number): void {
    if (this.fighters.filter((fighter) => fighter.isAlive).length > 2) return;
    const exit = this.toWorld(new Vector3(250, 60, -300));
    this.fighters.push(...spawnDrones(world, 5, exit));
    for (let i = 1; i < phase; i++) {
      const fighter = new Interceptor();
      fighter.position.copyFrom(exit).addInPlaceFromFloats(i * 50, 40, 0);
      this.fighters.push(world.spawn(fighter));
    }
  }

  /** Explosions run through the trench, until the whole thing goes. */
  private *collapse(world: World): Script {
    const finale = Math.max(5, world.director.warningTime(5));
    let step = 0;
    let hasWarned = false;
    while (world.time < this.blowsAt) {
      if (!hasWarned && this.blowsAt - world.time <= finale) {
        hasWarned = true;
        const attack = { owner: this, damage: 900, kind: 'explosive' } as const;
        const shape = {
          kind: 'sphere' as const,
          center: this.toWorld(MIDDLE),
          radius: BLAST_RADIUS,
        };
        world.telegraphs.warn(world, {
          ownerId: this.id,
          shape,
          delay: finale,
          onLand: () => {
            world.strike(shape, attack.damage, attack.kind, this.faction, this.id);
            world.events.emit('blast', {
              position: shape.center.clone(),
              radius: 700,
              damage: attack.kind,
            });
            world.destroy(this);
          },
        });
        this.blowsAt = world.time + finale;
      }
      // The fire follows the ship along the trench.
      const { player } = world;
      const here = player ? this.toLocal(player.position) : MIDDLE;
      const z = Math.max(-430, Math.min(430, here.z - 60 + world.rng.range(-70, 70)));
      const place = this.toWorld(new Vector3(world.rng.range(-55, 55), world.rng.range(5, 90), z));
      const attack = { owner: this, damage: 34, kind: 'explosive', warning: 1.3 } as const;
      if (!hasWarned) announceBlast(world, attack, place, 48);
      step++;
      yield step % 3 === 0 ? 1.1 : 0.6;
    }
    yield 2;
  }
}

const MIDDLE = new Vector3(0, 50, 0);
const wanted = new Vector3();
