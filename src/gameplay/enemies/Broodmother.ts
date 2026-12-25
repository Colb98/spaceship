import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';

import type { ColliderShape } from '../collision';
import { clamp, dampFactor, forwardToRef, lookRotationToRef, rotateToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import { PlayerShip } from '../PlayerShip';
import type { Script } from '../Script';
import type { World } from '../World';
import { announceBeam, announceBlast, predict, scatter } from './attacks';
import { Boss, withoutParts } from './Boss';
import { spawnDrones } from './Drone';
import type { Drone } from './Drone';

const BAYS: readonly { id: string; at: Vector3 }[] = [
  { id: 'bay_1', at: new Vector3(-128, 0, 95) },
  { id: 'bay_2', at: new Vector3(128, 0, 95) },
  { id: 'bay_3', at: new Vector3(-128, 0, -85) },
  { id: 'bay_4', at: new Vector3(128, 0, -85) },
];
const BAY_IDS = BAYS.map(({ id }) => id);

/**
 * The hull is a shell around a tunnel, 90 by 56 metres wide and open to the rear, that leads
 * to the core. The door closes it until the last phase. The boxes step down towards head and
 * stern like the model does: `?page=models&model=boss_broodmother&shapes=1` shows them.
 */
const SHAPES: readonly ColliderShape[] = [
  ...BAYS.map(({ id, at }) => ({ kind: 'sphere' as const, part: id, center: at, radius: 27 })),
  { kind: 'sphere', part: 'laser', center: new Vector3(0, 74, 90), radius: 17 },
  { kind: 'sphere', part: 'launcher', center: new Vector3(0, 66, -70), radius: 18 },
  { kind: 'sphere', part: 'emitter', center: new Vector3(0, -68, 20), radius: 18 },
  { kind: 'sphere', part: 'core', center: new Vector3(0, 0, 30), radius: 19 },
  { kind: 'box', part: 'door', center: new Vector3(0, 0, -186), half: new Vector3(45, 28, 5) },
  // Roof, floor and walls of the tunnel, amidships and at the stern
  box('hull', 0, 45, -15, 84, 17, 135),
  box('hull', 0, -45, -15, 84, 17, 135),
  box('hull', -77, 0, -15, 32, 42, 135),
  box('hull', 77, 0, -15, 32, 42, 135),
  box('hull', 0, 40, -171, 64, 12, 21),
  box('hull', 0, -40, -171, 64, 12, 21),
  box('hull', -66, 0, -171, 21, 36, 21),
  box('hull', 66, 0, -171, 21, 36, 21),
  // The ribs round off the corners of the tunnel
  ...[-1, 1].flatMap((side) => [
    limb(side * 46, 29, -180, side * 46, 29, 60, 7),
    limb(side * 46, -29, -180, side * 46, -29, 60, 7),
  ]),
  // Body in front of the core, neck and head
  box('hull', 0, 0, 95, 45, 28, 25),
  box('hull', 0, -4, 140, 78, 46, 20),
  box('hull', 0, -8, 178, 58, 38, 18),
  box('hull', 0, -10, 202, 34, 30, 7),
  ...[-1, 1].flatMap((side) => [
    // Pincers, then the engines at the corners of the stern
    limb(side * 82, -10, 130, side * 111, -17, 158, 13),
    limb(side * 111, -17, 158, side * 100, -22, 192, 10),
    limb(side * 80, 33, -140, side * 80, 33, -172, 16),
    limb(side * 80, -33, -140, side * 80, -33, -172, 16),
  ]),
];

const DRONES_PER_BAY = 3;
const MAX_DRONES = 9;

/**
 * Boss of chapter 1. Phases: her four hatcheries launch drones; with two gone she adds the
 * EMP pulse; with all gone the rear door opens and the way to the core is free.
 */
export class Broodmother extends Boss {
  readonly phases = 3;
  readonly parts = new PartModel([
    { id: 'core', toughness: 760, isVital: true, armour: 1 },
    { id: 'hull', toughness: 1e6, overflow: 0, armour: 1 },
    { id: 'door', toughness: 1e6, overflow: 0, armour: 1 },
    ...BAY_IDS.map((id) => ({ id, toughness: 260, overflow: 0 })),
    { id: 'laser', toughness: 300, overflow: 0 },
    { id: 'launcher', toughness: 300, overflow: 0 },
    { id: 'emitter', toughness: 300, overflow: 0 },
  ]);
  shapes = SHAPES;
  readonly boundingRadius = 232;
  override scrap = 160;
  protected readonly flight = { speed: 26, turnRate: 0.09, thrustResponse: 5 };

  private drones: Drone[] = [];

  constructor() {
    super('boss_broodmother');
  }

  override onDestroyed(world: World): void {
    super.onDestroyed(world);
    world.pickups.drop(world, 'core', 3, this.position, this.velocity);
    for (const drone of this.drones) world.destroy(drone);
  }

  protected phaseByDamage(): number {
    const lost = this.parts.countBroken(BAY_IDS);
    return lost >= 4 ? 3 : lost >= 2 ? 2 : 1;
  }

  protected onPhase(world: World, phase: number): void {
    if (phase !== 3) return;
    this.shapes = withoutParts(SHAPES, new Set(['door']));
    this.parts.setArmour('core', 0);
    this.lane = { from: new Vector3(), to: new Vector3() };
    const door = rotateToRef(new Vector3(0, 0, -186), this.rotation, new Vector3());
    door.addInPlace(this.position);
    world.events.emit('partChanged', {
      entityId: this.id,
      part: 'door',
      previous: PartState.Intact,
      state: PartState.Broken,
      position: door,
    });
  }

  protected move(world: World, dt: number): void {
    const prey = this.findPrey(world);
    const isWounded = this.phase >= 3;
    if (prey && !isWounded) {
      prey.position.subtractToRef(this.position, direction);
      const distance = Math.max(direction.length(), 1);
      direction.y *= 0.35;
      lookRotationToRef(direction.normalize(), Vector3.UpReadOnly, target);
      const angle = 2 * Math.acos(clamp(Math.abs(Quaternion.Dot(this.rotation, target)), 0, 1));
      const share = Math.min(1, (this.flight.turnRate * dt) / Math.max(angle, 1e-4));
      Quaternion.SlerpToRef(this.rotation, target, share, this.rotation);
      forwardToRef(this.rotation, direction);
      direction.scaleInPlace(this.flight.speed * clamp((distance - 700) / 400, -0.5, 1));
    } else {
      // Dead in space, so that flying into her stays fair.
      direction.setAll(0);
    }
    const share = dampFactor(this.flight.thrustResponse, dt);
    Vector3.LerpToRef(this.velocity, direction, share, this.velocity);
    if (this.lane) {
      rotateToRef(LANE_START, this.rotation, this.lane.from).addInPlace(this.position);
      rotateToRef(CORE, this.rotation, this.lane.to).addInPlace(this.position);
    }
  }

  protected *attacks(world: World, phase: number): Script {
    yield 1.5;
    for (let round = 0; ; round++) {
      if (phase < 3 && round % 2 === 0) yield* this.launchDrones(world);
      yield 2.2 * world.director.pause;
      if (this.works('launcher')) yield* this.missileRain(world, phase === 1 ? 4 : 7);
      yield 1.8 * world.director.pause;
      if (phase < 3 && this.works('laser')) yield* this.laserSweep(world);
      if (phase === 2 && this.works('emitter') && round % 2 === 0) {
        yield 1.4 * world.director.pause;
        this.empPulse(world);
        yield 2.6;
      }
      if (phase === 3) yield* this.coreFlare(world);
      yield 1.6 * world.director.pause;
    }
  }

  private works(part: string): boolean {
    return this.parts.stateOf(part) !== PartState.Broken;
  }

  private *launchDrones(world: World): Script {
    this.drones = this.drones.filter((drone) => drone.isAlive);
    for (const { id, at } of BAYS) {
      if (!this.works(id) || this.drones.length + DRONES_PER_BAY > MAX_DRONES) continue;
      const exit = rotateToRef(at.scale(1.35), this.rotation, new Vector3());
      this.drones.push(...spawnDrones(world, DRONES_PER_BAY, exit.addInPlace(this.position)));
      yield 0.8;
    }
  }

  /** Marks places around the prey and shells them one after the other. */
  private *missileRain(world: World, count: number): Script {
    for (let i = 0; i < count; i++) {
      const prey = this.findPrey(world);
      if (!prey) return;
      // Every other shell goes where the prey is heading, the rest close off the sides.
      const ahead = predict(prey, 1.5);
      const place = i % 2 === 0 ? ahead : scatter(world, ahead, 150);
      const attack = { owner: this, damage: 48, kind: 'explosive', warning: 1.6 } as const;
      announceBlast(world, attack, place, 46);
      yield 0.32;
    }
  }

  /** A fan of beams that lands from one side to the other. */
  private *laserSweep(world: World): Script {
    const prey = this.findPrey(world);
    if (!prey) return;
    const origin = rotateToRef(LASER, this.rotation, new Vector3()).addInPlace(this.position);
    const middle = predict(prey, 1.2).subtractInPlace(origin).normalize();
    const side = world.rng.chance(0.5) ? 1 : -1;
    const axis = rotateToRef(new Vector3(0, 1, 0), this.rotation, new Vector3());
    for (let i = -3; i <= 3; i++) {
      const turn = Quaternion.RotationAxis(axis, side * i * 0.13);
      const attack = { owner: this, damage: 55, kind: 'laser', warning: 1.4 } as const;
      announceBeam(
        world,
        attack,
        {
          kind: 'beam',
          origin: origin.clone(),
          direction: rotateToRef(middle, turn, new Vector3()),
          length: 3200,
          radius: 11,
        },
        { seconds: 0.3 },
      );
      yield 0.17;
    }
    yield 1.4;
  }

  /** Harmless to the hull, but it takes the shield and the instruments down. */
  private empPulse(world: World): void {
    const attack = { owner: this, damage: 8, kind: 'electric', warning: 2 } as const;
    const radius = 520;
    announceBlast(world, attack, this.position, radius, () => {
      const { player } = world;
      if (!player?.isAlive || player.isUntouchable) return;
      if (Vector3.Distance(player.position, this.position) > radius) return;
      if (player instanceof PlayerShip) player.disrupt(world, 4.5);
    });
  }

  /** Last defence: the core vents along the tunnel. Side walls give cover near the door. */
  private *coreFlare(world: World): Script {
    const origin = rotateToRef(CORE, this.rotation, new Vector3()).addInPlace(this.position);
    const out = rotateToRef(new Vector3(0, 0, -1), this.rotation, new Vector3());
    const offsets = [world.rng.range(-26, 26), world.rng.range(-26, 26)];
    for (const x of offsets) {
      const shift = rotateToRef(new Vector3(x, 0, 0), this.rotation, new Vector3());
      const attack = { owner: this, damage: 50, kind: 'plasma', warning: 1.5 } as const;
      announceBeam(
        world,
        attack,
        {
          kind: 'beam',
          origin: origin.add(shift),
          direction: out.clone(),
          length: 700,
          radius: 15,
        },
        { seconds: 0.5 },
      );
      yield 0.8;
    }
    yield 1.5;
  }
}

function box(
  part: string,
  x: number,
  y: number,
  z: number,
  hx: number,
  hy: number,
  hz: number,
): ColliderShape {
  return { kind: 'box', part, center: new Vector3(x, y, z), half: new Vector3(hx, hy, hz) };
}

/** Part of the hull that sticks out: a capsule between two points. */
function limb(
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  radius: number,
): ColliderShape {
  return {
    kind: 'capsule',
    part: 'hull',
    from: new Vector3(x0, y0, z0),
    to: new Vector3(x1, y1, z1),
    radius,
  };
}

const LANE_START = new Vector3(0, 0, -620);
const LASER = new Vector3(0, 84, 90);
const CORE = new Vector3(0, 0, 8);
const direction = new Vector3();
const target = new Quaternion();
