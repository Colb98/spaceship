import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';

import type { ColliderShape } from '../collision';
import type { Damage, Entity } from '../Entity';
import { clamp, forwardToRef, rightToRef, rotateToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { announceBeam, predict } from './attacks';
import { withoutParts } from './Boss';
import { spawnDrones } from './Drone';
import { EnemyShip } from './EnemyShip';
import { Interceptor } from './Interceptor';
import { box, capsule, sphere } from './shapes';

/** Shield projectors on outriggers, fore and aft on both sides. */
const PROJECTORS: readonly { id: string; at: Vector3 }[] = [
  { id: 'projector_1', at: new Vector3(-56, 10, 78) },
  { id: 'projector_2', at: new Vector3(56, 10, 78) },
  { id: 'projector_3', at: new Vector3(-56, 10, -66) },
  { id: 'projector_4', at: new Vector3(56, 10, -66) },
];
/** Broadside batteries, three on each side. */
const BATTERIES: readonly { id: string; at: Vector3; side: -1 | 1 }[] = [-1, 1].flatMap((side) =>
  [52, 6, -40].map((z, i) => ({
    id: `battery_${String(i + 1 + (side > 0 ? 3 : 0))}`,
    at: new Vector3(side * 33, -2, z),
    side: side as -1 | 1,
  })),
);
export const PROJECTOR_IDS = PROJECTORS.map(({ id }) => id);
export const BATTERY_IDS = BATTERIES.map(({ id }) => id);
export const CRUISER_ENGINES = ['engine_l', 'engine_r'] as const;
/** What the shield covers. */
const SHIELDED = [...BATTERY_IDS, ...CRUISER_ENGINES, 'hangar'];

const SHAPES: readonly ColliderShape[] = [
  ...PROJECTORS.map(({ id, at }) => sphere(id, [at.x, at.y, at.z], 9)),
  ...BATTERIES.map(({ id, at }) => sphere(id, [at.x, at.y, at.z], 10)),
  sphere('core', [0, 27, -14], 13),
  sphere('hangar', [0, -24, 26], 15),
  sphere('engine_l', [-19, 0, -120], 14),
  sphere('engine_r', [19, 0, -120], 14),
  box('hull', [0, 0, -4], [25, 19, 100]),
  box('hull', [0, -2, 112], [13, 11, 18]),
  // Bridge tower behind the core
  box('hull', [0, 32, -58], [10, 16, 15]),
  ...PROJECTORS.map(({ at }) =>
    capsule('hull', [Math.sign(at.x) * 22, 4, at.z], [Math.sign(at.x) * 46, 8, at.z], 3.5),
  ),
];

/** Batteries that have to go before the core lies open. */
const CORE_OPENS_AFTER = 4;
const RANGE = 1250;
const MAX_FIGHTERS = 6;
/** Flights of fighters it carries: whoever sits them out has peace. */
const FLIGHTS = 4;
const ESCAPE_SPEED = 50;
/** Distance from its post at which it turns back, metres. */
const LEASH = 900;

/**
 * Chapter 9. Warship of 260 metres. Four projectors on outriggers hold a shield over the rest;
 * after that its batteries can be shot away one by one. Its broadside covers both flanks with
 * parallel beams and nothing else: bow and stern are blind.
 */
export class Cruiser extends EnemyShip {
  readonly parts = new PartModel([
    { id: 'hull', toughness: 1e6, overflow: 0, armour: 1 },
    { id: 'core', toughness: 2600, isVital: true, armour: 1 },
    ...PROJECTOR_IDS.map((id) => ({ id, toughness: 460, overflow: 0 })),
    ...BATTERY_IDS.map((id) => ({ id, toughness: 440, overflow: 0, armour: 1 })),
    ...CRUISER_ENGINES.map((id) => ({ id, toughness: 900, overflow: 0, armour: 1 })),
    { id: 'hangar', toughness: 800, overflow: 0, armour: 1 },
  ]);
  shapes = SHAPES;
  readonly boundingRadius = 142;
  override scrap = 90;
  override readonly stunFactor = 0.4;
  protected readonly flight = { speed: 40, turnRate: 0.13, thrustResponse: 4 };

  /** Place it wants to reach; it circles its prey at gun range without one. */
  destination: Vector3 | null = null;
  /** Its post. */
  readonly home = new Vector3();
  private salvoClock = 5;
  private boltClock = 1.5;
  private launchClock = 9;
  private flightsLeft = FLIGHTS;
  private readonly fighters: Entity[] = [];

  constructor() {
    super('alien_cruiser');
  }

  get isShieldUp(): boolean {
    return this.parts.countBroken(PROJECTOR_IDS) < PROJECTOR_IDS.length;
  }

  get isCoreOpen(): boolean {
    return !this.isShieldUp && this.parts.countBroken(BATTERY_IDS) >= CORE_OPENS_AFTER;
  }

  /** Share of its speed the engines still give. */
  get drive(): number {
    return 1 - 0.5 * this.parts.countBroken(CRUISER_ENGINES);
  }

  override onDamaged(damage: Damage, world: World): void {
    if (this.parts.stateOf(damage.part) === PartState.Broken) this.losePart(damage.part, world);
    this.parts.setArmour('core', this.isCoreOpen ? 0 : 1);
  }

  private losePart(part: string, world: World): void {
    if (!PROJECTOR_IDS.includes(part)) return;
    const gone = PROJECTOR_IDS.filter((id) => this.parts.stateOf(id) === PartState.Broken);
    this.shapes = withoutParts(SHAPES, new Set(gone));
    if (this.isShieldUp || this.parts.armourOf('hangar') === 0) return;
    for (const id of SHIELDED) this.parts.setArmour(id, 0);
    world.events.emit('shieldChanged', {
      entityId: this.id,
      isUp: false,
      position: this.position.clone(),
    });
  }

  protected think(world: World, dt: number): void {
    const prey = this.findPrey(world);
    this.flight.turnRate = 0.13 * (0.4 + 0.6 * this.drive);
    if (this.destination) {
      this.destination.subtractToRef(this.position, direction);
      const isThere = direction.length() < 80;
      this.fly(world, direction, isThere ? 0 : ESCAPE_SPEED * this.drive, dt);
    } else if (prey) {
      // Shows its flank and keeps its distance.
      prey.position.subtractToRef(this.position, direction);
      const distance = Math.max(direction.length(), 1);
      direction.y *= 0.4;
      Vector3.CrossToRef(Vector3.UpReadOnly, direction, tangent);
      const along = Vector3.Dot(tangent, forwardToRef(this.rotation, nose)) < 0 ? -1 : 1;
      tangent.scaleInPlace(along / Math.max(tangent.length(), 1));
      direction.scaleInPlace(clamp((distance - 640) / 500, -0.8, 0.8) / distance);
      // Never far from its post: the fight should not wander off through the whole system.
      this.home.subtractToRef(this.position, scratch);
      direction.addInPlace(scratch.scaleInPlace(1 / Math.max(scratch.length(), LEASH)));
      this.fly(world, direction.addInPlace(tangent), this.flight.speed * this.drive, dt);
    } else {
      this.fly(world, forwardToRef(this.rotation, direction), 20, dt);
    }
    if (!prey) return;

    this.salvoClock -= dt;
    this.boltClock -= dt;
    this.launchClock -= dt;
    if (this.salvoClock <= 0) this.fireBroadside(world, prey);
    if (this.boltClock <= 0) this.fireBolts(world, prey);
    if (this.launchClock <= 0) this.launchFighters(world);
  }

  /** The flank that faces the prey, 0 when it stands before the bow or behind the stern. */
  flankTowards(place: Vector3): -1 | 0 | 1 {
    place.subtractToRef(this.position, scratch);
    const distance = Math.max(scratch.length(), 1);
    const across = Vector3.Dot(scratch, rightToRef(this.rotation, side)) / distance;
    return Math.abs(across) < 0.42 ? 0 : across < 0 ? -1 : 1;
  }

  private readyBatteries(flank: -1 | 0 | 1): typeof BATTERIES {
    return BATTERIES.filter(
      ({ id, side: own }) => own === flank && this.parts.stateOf(id) !== PartState.Broken,
    );
  }

  /** Two salvos of parallel beams: the second fills the gaps of the first. */
  private fireBroadside(world: World, prey: Entity): void {
    const flank = this.flankTowards(prey.position);
    const guns = this.readyBatteries(flank);
    if (guns.length === 0 || Vector3.Distance(prey.position, this.position) > RANGE) {
      this.salvoClock = 1;
      return;
    }
    this.salvoClock = world.rng.range(10.5, 13) * world.director.pause;
    forwardToRef(this.rotation, nose);
    const spacing = 74;
    [0, 1].forEach((salvo) => {
      const warning = 1.7 + salvo * 1.1;
      const goal = predict(prey, world.director.warningTime(warning) * 0.8);
      guns.forEach(({ at }, index) => {
        const muzzle = rotateToRef(at, this.rotation, new Vector3()).addInPlace(this.position);
        const shift = (index - (guns.length - 1) / 2 + salvo * 0.5) * spacing;
        const direct = goal.add(nose.scale(shift)).subtractInPlace(muzzle).normalize();
        announceBeam(
          world,
          { owner: this, damage: 55, kind: 'plasma', warning },
          { kind: 'beam', origin: muzzle, direction: direct, length: 1900, radius: 10 },
          { seconds: 0.4 },
        );
      });
    });
  }

  private fireBolts(world: World, prey: Entity): void {
    this.boltClock = 0.6 * world.director.pause;
    if (Vector3.Distance(prey.position, this.position) > 900) return;
    const [gun] = this.readyBatteries(this.flankTowards(prey.position));
    if (gun) this.fireAt(world, ALIEN_WEAPONS.alienFlak, gun.at, prey, 0.03);
  }

  private launchFighters(world: World): void {
    this.launchClock = 22 * world.director.pause;
    if (this.flightsLeft === 0 || this.parts.stateOf('hangar') === PartState.Broken) return;
    const flying = this.fighters.filter((fighter) => fighter.isAlive).length;
    if (flying >= MAX_FIGHTERS - 2) return;
    this.flightsLeft--;
    const exit = rotateToRef(HANGAR_EXIT, this.rotation, new Vector3()).addInPlace(this.position);
    if (flying === 0) this.fighters.push(...spawnDrones(world, 4, exit));
    const fighter = new Interceptor();
    fighter.position.copyFrom(exit);
    fighter.rotation.copyFrom(this.rotation);
    this.fighters.push(world.spawn(fighter));
  }
}

const HANGAR_EXIT = new Vector3(0, -62, 40);
const direction = new Vector3();
const tangent = new Vector3();
const nose = new Vector3();
const side = new Vector3();
const scratch = new Vector3();
