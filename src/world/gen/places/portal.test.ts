import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { Contact } from '@/gameplay/collision';
import { PlayerShip } from '@/gameplay/PlayerShip';
import { World } from '@/gameplay/World';

import { addPlaceObstacles, AT_ORIGIN } from './place';
import {
  addPull,
  carryPoint,
  crossesRing,
  GravityHazard,
  PortalHazard,
  portalObstacle,
  turnBetween,
  wellShare,
} from './portal';
import type { GravityWell, PortalPair } from './portal';

const PAIR: PortalPair = {
  a: { position: new Vector3(0, 0, 500), rotation: Quaternion.Identity(), radius: 60 },
  b: {
    position: new Vector3(4000, 300, -900),
    rotation: Quaternion.RotationYawPitchRoll(Math.PI / 2, 0, 0),
    radius: 60,
  },
};

function worldWithPlayer(position: Vector3): [World, PlayerShip] {
  const world = new World('test');
  const player = world.spawnPlayer(new PlayerShip());
  player.place(position, Quaternion.Identity());
  return [world, player];
}

describe('portal', () => {
  it('sees crossings of the opening only', () => {
    const at = (x: number, z: number): Vector3 => new Vector3(x, 0, 500 + z);
    expect(crossesRing(PAIR.a, at(0, -2), at(0, 2))).toBe(true);
    expect(crossesRing(PAIR.a, at(0, 2), at(0, -2))).toBe(true);
    expect(crossesRing(PAIR.a, at(70, -2), at(70, 2))).toBe(false);
    expect(crossesRing(PAIR.a, at(0, -4), at(0, -2))).toBe(false);
    // Stopping on the plane counts once.
    expect(crossesRing(PAIR.a, at(0, -2), at(0, 0))).toBe(true);
    expect(crossesRing(PAIR.a, at(0, 0), at(0, 2))).toBe(false);
  });

  it('brings a point back when it goes there and back', () => {
    const start = new Vector3(12, -30, 507);
    const p = start.clone();
    carryPoint(PAIR.a, PAIR.b, turnBetween(PAIR.a, PAIR.b), p);
    expect(Vector3.Distance(p, PAIR.b.position)).toBeCloseTo(
      Vector3.Distance(start, PAIR.a.position),
      3,
    );
    carryPoint(PAIR.b, PAIR.a, turnBetween(PAIR.b, PAIR.a), p);
    expect(Vector3.Distance(p, start)).toBeLessThan(1e-3);
  });

  it('carries the player with speed and heading, once', () => {
    const [world, player] = worldWithPlayer(new Vector3(10, 0, 501));
    player.previousPosition.set(10, 0, 499);
    player.velocity.set(0, 0, 150);
    const portal = new PortalHazard(PAIR);
    let passes = 0;
    portal.onPass = () => {
      passes++;
    };
    portal.step(world);
    portal.step(world);
    expect(passes).toBe(1);
    // Ring b looks along +X.
    expect(player.velocity.x).toBeCloseTo(150, 3);
    expect(player.position.x).toBeCloseTo(4001, 3);
    const nose = Vector3.Forward().applyRotationQuaternion(player.rotation);
    expect(nose.x).toBeCloseTo(1, 4);
    portal.isOpen = false;
    player.previousPosition.set(10, 0, 499);
    player.position.set(10, 0, 501);
    portal.step(world);
    expect(passes).toBe(1);
  });

  it('is solid around the opening and free inside', () => {
    const world = new World('test');
    addPlaceObstacles(world, AT_ORIGIN, [portalObstacle(PAIR.b)]);
    const contact = new Contact();
    const fly = (z: number): unknown => {
      const middle = PAIR.b.position.add(new Vector3(0, 0, z));
      const aside = new Vector3(50, 0, 0);
      return world.obstacles.sweep(middle.subtract(aside), middle.add(aside), 4, contact);
    };
    expect(fly(0)).toBeNull();
    expect(fly(50)).toBeNull();
    expect(fly(66)).not.toBeNull();
    expect(fly(90)).toBeNull();
  });
});

describe('gravity', () => {
  const well: GravityWell = { position: Vector3.Zero(), core: 40, reach: 900, strength: 120 };

  it('pulls towards the core, more the closer', () => {
    const near = new Vector3();
    const far = new Vector3();
    addPull(well, new Vector3(100, 0, 0), near);
    addPull(well, new Vector3(600, 0, 0), far);
    expect(near.x).toBeLessThan(far.x);
    expect(far.x).toBeLessThan(0);
    expect(wellShare(well, { x: 0, y: 950, z: 0 })).toBe(0);
    expect(wellShare(well, { x: 0, y: 20, z: 0 })).toBe(1);
  });

  it('changes the speed of ships', () => {
    const [world, player] = worldWithPlayer(new Vector3(0, 0, -200));
    new GravityHazard([well]).step(world, 0.1);
    expect(player.velocity.z).toBeGreaterThan(1);
    expect(player.velocity.x).toBeCloseTo(0, 6);
  });
});
