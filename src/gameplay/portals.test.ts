import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { createPilotCommand } from '@/contracts/command';
import { MIN_TELEGRAPH_SECONDS } from '@/contracts/telegraph';
import type { TelegraphShape } from '@/contracts/telegraph';

import { announceBeam } from './enemies/attacks';
import { forwardToRef } from './mathUtils';
import { PlayerShip } from './PlayerShip';
import type { Portal } from './PortalSystem';
import { Prop } from './Prop';
import { PLAYER_WEAPONS } from './weapons';
import { World } from './World';

/** Player at the origin looking along +Z; in at z = 300, out far to the right, turned to +X. */
function createWorld(lifetime = Infinity): { world: World; player: PlayerShip; portal: Portal } {
  const world = new World('portals');
  const player = world.spawnPlayer(new PlayerShip());
  player.place(Vector3.Zero(), Quaternion.Identity());
  const portal = world.portals.open(world, {
    kind: 'gate',
    radius: 40,
    lifetime,
    mouths: [
      { position: new Vector3(0, 0, 300), forward: new Vector3(0, 0, 1) },
      { position: new Vector3(5000, 0, 0), forward: new Vector3(1, 0, 0) },
    ],
  });
  return { world, player, portal };
}

function run(world: World, seconds: number, until: () => boolean = () => false): void {
  const command = { ...createPilotCommand(), throttle: 1 };
  for (let i = 0; i < seconds * 60 && !until(); i++) world.step(command);
}

const target = (world: World, at: Vector3): Prop => {
  const prop = new Prop('target', 12, { faction: 'alien', toughness: 1e6 });
  prop.position.copyFrom(at);
  return world.spawn(prop);
};

describe('portals', () => {
  it('carry a ship with its speed, course and aim', () => {
    const { world, player } = createWorld();
    const passages: { from: Vector3; to: Vector3 }[] = [];
    world.events.on('portalPassed', (event) => passages.push(event));
    run(world, 6, () => passages.length > 0);
    expect(passages).toHaveLength(1);
    expect(passages[0]?.from.z).toBeCloseTo(300, -1);
    expect(player.position.x).toBeGreaterThan(4999);
    expect(player.velocity.x).toBeGreaterThan(80);
    expect(forwardToRef(player.flight.aim, new Vector3()).x).toBeCloseTo(1, 3);
    // Seen from outside the last step is as short as any other.
    expect(Vector3.Distance(player.previousPosition, player.position)).toBeLessThan(4);
    run(world, 2);
    expect(passages).toHaveLength(1);
    expect(player.position.x).toBeGreaterThan(5150);
  });

  it('work in both directions', () => {
    const { world, player } = createWorld();
    const back = Quaternion.RotationAxis(Vector3.Up(), -Math.PI / 2);
    player.place(new Vector3(5200, 0, 0), back);
    run(world, 4);
    expect(player.position.z).toBeLessThan(300);
    expect(player.velocity.z).toBeLessThan(-80);
  });

  it('let nothing through beside the opening, before it opens or while it is shut', () => {
    const { world, player, portal } = createWorld();
    portal.isShut = true;
    run(world, 4);
    expect(player.position.x).toBeLessThan(1);
    portal.isShut = false;
    player.place(new Vector3(60, 0, 0), Quaternion.Identity());
    run(world, 4);
    expect(player.position.z).toBeGreaterThan(320);
  });

  it('carry shots, and missiles find their target on the other side', () => {
    const { world, player } = createWorld();
    const prop = target(world, new Vector3(5400, 10, 0));
    const hits: number[] = [];
    world.events.on('hit', ({ targetId }) => hits.push(targetId));
    const fire = (weapon: keyof typeof PLAYER_WEAPONS): void => {
      const def = PLAYER_WEAPONS[weapon];
      const velocity = new Vector3(0, 0, def.speed);
      const at = new Vector3(0, 0, 20);
      world.projectiles.fire(def, 'player', player.id, at, velocity, def.damage, prop.id);
    };
    for (const weapon of ['pulseCannon', 'beamLaser', 'homingMissile'] as const) {
      hits.length = 0;
      fire(weapon);
      run(world, 3, () => hits.length > 0);
      expect(hits, weapon).toContain(prop.id);
    }
  });

  it('are shorter ways for those who look for one', () => {
    const { world, portal } = createWorld();
    const found = world.portals.shortcut(world, Vector3.Zero(), new Vector3(5300, 0, 0));
    expect(found?.entry).toBe(portal.mouths[0]);
    expect(world.portals.shortcut(world, Vector3.Zero(), new Vector3(0, 0, 500))).toBeNull();
  });

  it('close with their time or with their owner', () => {
    const { world, player } = createWorld(1);
    run(world, 1.1);
    expect(world.portals.active).toHaveLength(0);
    const prop = target(world, new Vector3(0, 900, 0));
    const mouth = { position: player.position, forward: Vector3.Up() };
    world.portals.open(world, {
      kind: 'thread',
      radius: 30,
      ownerId: prop.id,
      mouths: [mouth, mouth],
    });
    world.destroy(prop);
    run(world, 0.1);
    expect(world.portals.active).toHaveLength(0);
  });
});

describe('folded warnings', () => {
  /** A gun on the left shoots into the first mouth, the victim stands behind the second. */
  function shoot(world: World, victim: Vector3, track = false): TelegraphShape[] {
    const owner = target(world, new Vector3(0, 0, 100));
    const shown: TelegraphShape[] = [];
    world.events.on('telegraphStarted', ({ telegraph }) => {
      expect(telegraph.landsAt - telegraph.startsAt).toBeGreaterThanOrEqual(MIN_TELEGRAPH_SECONDS);
      shown.push(telegraph.shape);
    });
    if (world.player) world.player.place(victim, Quaternion.Identity());
    const attack = { owner, damage: 50, kind: 'laser', warning: 1.5 } as const;
    announceBeam(
      world,
      attack,
      {
        kind: 'beam',
        origin: owner.position.clone(),
        direction: track ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1),
        length: 2000,
        radius: 8,
      },
      track
        ? {
            track: (shape) => {
              shape.direction.set(0, 0, 1);
            },
          }
        : {},
    );
    return shown;
  }

  it('show and strike both pieces of a beam', () => {
    const { world, player } = createWorld();
    const beams: Vector3[] = [];
    world.events.on('beamFired', ({ origin }) => beams.push(origin));
    const shown = shoot(world, new Vector3(5300, 0, 0));
    expect(shown).toHaveLength(2);
    expect(shown[0]).toMatchObject({ kind: 'beam' });
    expect((shown[0] as { length: number }).length).toBeCloseTo(200, 3);
    expect((shown[1] as { length: number }).length).toBeCloseTo(1800, 3);
    player.velocity.setAll(0);
    player.flight.throttle = 0;
    for (let i = 0; i < 100; i++) world.step(createPilotCommand());
    expect(beams).toHaveLength(2);
    expect(player.parts.shield).toBeLessThan(20);
  });

  it('announce the second piece when the beam swings into a portal', () => {
    const { world } = createWorld();
    const shown = shoot(world, new Vector3(5300, 0, 0), true);
    expect(shown).toHaveLength(1);
    world.step(createPilotCommand());
    expect(shown).toHaveLength(2);
    expect((shown[1] as { direction: Vector3 }).direction.x).toBeCloseTo(1, 3);
  });
});
