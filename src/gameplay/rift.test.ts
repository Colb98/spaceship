import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { createPilotCommand } from '@/contracts/command';
import type { PilotCommand } from '@/contracts/command';
import type { TelegraphShape } from '@/contracts/telegraph';

import { throwBoulder } from './Boulder';
import { closestOnSegmentToRef } from './collision';
import { Riftweaver } from './enemies/Riftweaver';
import { TurningGravity } from './hazards/TurningGravity';
import { PlayerShip } from './PlayerShip';
import { mouthForward } from './PortalSystem';
import { PLAYER_WEAPONS } from './weapons';
import { World } from './World';

function createWorld(): { world: World; player: PlayerShip } {
  const world = new World('rift');
  const player = world.spawnPlayer(new PlayerShip());
  player.place(Vector3.Zero(), Quaternion.Identity());
  return { world, player };
}

function run(
  world: World,
  seconds: number,
  change: Partial<PilotCommand> = {},
  until: () => boolean = () => false,
): void {
  const command = { ...createPilotCommand(), ...change };
  for (let i = 0; i < seconds * 60 && !until(); i++) world.step(command);
}

describe('turning gravity', () => {
  it('announces a turn, then drags ships along', () => {
    const { world, player } = createWorld();
    const gravity = new TurningGravity(Vector3.Zero(), 2000);
    world.hazards.push(gravity);
    let startsAt = 0;
    world.events.on('gravityTurning', (event) => (startsAt = event.startsAt));
    gravity.turnTo(world, new Vector3(1, 0, 0), 80, { warning: 3, seconds: 1 });
    expect(startsAt).toBeCloseTo(3);
    run(world, 2.8, { throttle: -1 });
    expect(Math.abs(player.position.x)).toBeLessThan(0.1);
    run(world, 4, { throttle: -1 });
    expect(player.position.x).toBeGreaterThan(30);
    // The engines still win: it is a hindrance, not a prison.
    expect(player.velocity.length()).toBeLessThan(60);
  });

  it('lets go outside its radius', () => {
    const { world } = createWorld();
    const gravity = new TurningGravity(Vector3.Zero(), 1000);
    gravity.turnTo(world, Vector3.Down(), 80, { warning: 0, seconds: 0.1 });
    world.hazards.push(gravity);
    run(world, 1);
    const pull = new Vector3();
    expect(gravity.pullAtToRef(Vector3.Zero(), pull).y).toBeCloseTo(-80, 1);
    expect(gravity.pullAtToRef(new Vector3(0, 0, 1100), pull).length()).toBeCloseTo(0);
    gravity.well = new Vector3(0, 0, 300);
    expect(gravity.pullAtToRef(Vector3.Zero(), pull).z).toBeCloseTo(80, 1);
  });
});

describe('falling rocks', () => {
  const plan = {
    from: new Vector3(0, 400, 0),
    direction: Vector3.Down(),
    length: 900,
    radius: 14,
    speed: 400,
    damage: 50,
    warning: 1.5,
  };

  it('hit whoever stays in the corridor, and burst', () => {
    const { world, player } = createWorld();
    const hits: number[] = [];
    world.events.on('hit', ({ targetId }) => hits.push(targetId));
    throwBoulder(world, plan);
    expect(world.telegraphs.active[0]?.shape.kind).toBe('corridor');
    run(world, 1.4, { throttle: -1 });
    player.place(Vector3.Zero(), Quaternion.Identity());
    player.flight.throttle = 0;
    run(world, 2);
    expect(hits).toEqual([player.id]);
    expect(world.entities).toHaveLength(1);
  });

  it('keep to the announced way, through portals and all', () => {
    const { world, player } = createWorld();
    player.place(new Vector3(0, 0, -3000), Quaternion.Identity());
    const portal = world.portals.open(world, {
      kind: 'rift',
      radius: 36,
      mouths: [
        { position: new Vector3(0, 100, 0), forward: Vector3.Down() },
        { position: new Vector3(800, 0, 0), forward: new Vector3(1, 0, 0) },
      ],
    });
    throwBoulder(world, plan);
    const corridors = world.telegraphs.active.map(({ shape }) => shape);
    expect(corridors).toHaveLength(2);
    // The mouth moves after the warning: that must not change anything.
    portal.mouths[1].position.y += 90;
    let strays = 0;
    let seen = 0;
    run(world, 5, {}, () => {
      const rock = world.entities.find(({ kind }) => kind === 'boulder');
      if (!rock) return false;
      seen++;
      if (!corridors.some((shape) => isInside(shape, rock.position))) strays++;
      return false;
    });
    expect(seen).toBeGreaterThan(100);
    expect(strays).toBe(0);
  });

  it('can be shot to pieces', () => {
    const { world, player } = createWorld();
    player.place(new Vector3(0, 0, -400), Quaternion.Identity());
    throwBoulder(world, { ...plan, from: new Vector3(0, 60, 0), speed: 5 });
    run(world, 1.6);
    const { heavyTorpedo } = PLAYER_WEAPONS;
    let isShattered = false;
    world.events.on('explosion', ({ surface }) => (isShattered = surface === 'rock'));
    const at = new Vector3(0, 60, -100);
    const velocity = new Vector3(0, 0, 900);
    world.projectiles.fire(heavyTorpedo, 'player', player.id, at, velocity, 400);
    run(world, 1);
    expect(isShattered).toBe(true);
  });
});

describe('the Riftweaver', () => {
  function meet(): { world: World; player: PlayerShip; boss: Riftweaver } {
    const { world, player } = createWorld();
    player.place(new Vector3(0, 0, -700), Quaternion.Identity());
    const boss = new Riftweaver();
    boss.teleport(Vector3.Zero(), Quaternion.RotationAxis(Vector3.Up(), Math.PI));
    world.spawn(boss);
    return { world, player, boss };
  }
  const fire = (world: World, from: Vector3, course: Vector3): void => {
    const { gatlingRail } = PLAYER_WEAPONS;
    const velocity = course.normalizeToNew().scale(gatlingRail.speed);
    world.projectiles.fire(gatlingRail, 'player', 1, from, velocity, 20);
  };

  it('shrugs off shots from the front and suffers through her own threads', () => {
    const { world, player, boss } = meet();
    run(world, 0.2);
    fire(world, new Vector3(0, 0, -400), new Vector3(0, 0, 1));
    run(world, 0.5);
    expect(boss.parts.conditionOf('loom')).toBe(1);

    run(world, 30, {}, () => boss.threads.length > 0);
    const [thread] = boss.threads;
    if (!thread) throw new Error('No thread was spun');
    // Shoot into the mouth from where the thread comes out.
    const [, mouth] = thread.portal.mouths;
    const out = mouthForward(mouth);
    for (const side of [-20, 0, 20]) {
      const from = mouth.position.add(out.scale(200)).addInPlaceFromFloats(0, side, 0);
      fire(world, from, mouth.position.subtract(from).addInPlaceFromFloats(0, side * 0.7, 0));
    }
    run(world, 0.6);
    expect(boss.parts.conditionOf('loom')).toBeLessThan(1);
    expect(player.isAlive).toBe(true);
  });

  it('hits whoever flies on as if nothing had happened', () => {
    const { world, player } = meet();
    const heavy: number[] = [];
    world.events.on('hit', ({ targetId, severity }) => {
      if (targetId === player.id && severity * 90 > 40) heavy.push(severity);
    });
    run(world, 14, { throttle: 0 }, () => heavy.length > 0);
    expect(heavy.length).toBeGreaterThan(0);
  });

  it('flinches after so much pain and closes the way', () => {
    const { world, boss } = meet();
    run(world, 30, {}, () => boss.threads.length > 0);
    const up = Vector3.Up();
    world.damageEntity(boss, 'loom', 1200, 'plasma', boss.loom, up, up, 1);
    expect(boss.threads).toHaveLength(0);
    expect(world.portals.active.filter(({ kind }) => kind === 'thread')).toHaveLength(0);
  });
});

function isInside(shape: TelegraphShape, point: Vector3): boolean {
  if (shape.kind !== 'corridor') return false;
  const end = shape.origin.add(shape.direction.scale(shape.length));
  const nearest = closestOnSegmentToRef(point, shape.origin, end, new Vector3());
  return Vector3.Distance(nearest, point) < 0.5;
}
