import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { createPilotCommand } from '@/contracts/command';
import type { SurfaceKind } from '@/contracts/surfaces';

import { announceFoldedBeam } from './enemies/foldedBeam';
import { PrismLancer } from './enemies/PrismLancer';
import { LightBeam } from './hazards/LightBeam';
import { EchoCrystal, TurningMirror } from './Mirror';
import { BASE_LOADOUT, PlayerShip } from './PlayerShip';
import { Prop } from './Prop';
import { bouncePointToRef, findBanks, isInTheClear, LightPath, traceLight } from './reflection';
import { PLAYER_WEAPONS } from './weapons';
import { World } from './World';

const QUERY = { length: 5000, bounces: 3, radius: 5 };

function addObstacle(
  world: World,
  position: Vector3,
  radius: number,
  surface: SurfaceKind = 'crystal',
): void {
  world.obstacles.add({
    id: world.takeId(),
    position,
    rotation: Quaternion.Identity(),
    radius,
    shapes: null,
    surface,
    variant: 0,
    toughness: Infinity,
  });
}

function wait(world: World, seconds: number): void {
  for (let i = 0; i < seconds * 60; i++) world.step(createPilotCommand());
}

describe('traceLight', () => {
  it('goes straight through rock and small crystals, and folds at large ones', () => {
    const world = new World('light');
    addObstacle(world, new Vector3(0, 0, 500), 80, 'rock');
    addObstacle(world, new Vector3(0, 0, 900), 20);
    const path = traceLight(world, Vector3.Zero(), new Vector3(0, 0, 1), QUERY, new LightPath());
    expect(path.count).toBe(1);
    addObstacle(world, new Vector3(0, 0, 1500), 100);
    traceLight(world, Vector3.Zero(), new Vector3(0, 0, 1), QUERY, path);
    // Hit in the middle: straight back.
    expect(path.count).toBe(2);
    expect(path.legs[0]?.length).toBeCloseTo(1440, 0);
    expect(path.legs[1]?.direction.z).toBeCloseTo(-1, 5);
    const total = path.active.reduce((sum, leg) => sum + leg.length, 0);
    expect(total).toBeCloseTo(QUERY.length, 3);
  });

  it('obeys the law of reflection at a plate and stops at planets', () => {
    const world = new World('light');
    const source = new Vector3(-800, 0, 0);
    const goal = new Vector3(0, 0, 1200);
    const mirror = new TurningMirror(
      Vector3.Zero(),
      TurningMirror.between(Vector3.Zero(), source, goal),
      0,
    );
    world.spawn(mirror);
    const path = traceLight(world, source, new Vector3(1, 0, 0), QUERY, new LightPath());
    expect(path.count).toBe(2);
    expect(path.legs[1]?.direction.z).toBeCloseTo(1, 4);
    expect(mirror.outgoing(source, 0).z).toBeCloseTo(1, 4);
    world.bodies.push({ id: 'moon', position: new Vector3(0, 0, 3000), radius: 1000 });
    traceLight(world, source, new Vector3(1, 0, 0), QUERY, path);
    expect(path.legs[1]?.length).toBeCloseTo(2000, 0);
  });

  it('finds the bounce that reaches a place', () => {
    const world = new World('light');
    const start = new Vector3(-900, 0, 0);
    const goal = new Vector3(900, 40, 0);
    addObstacle(world, new Vector3(0, 0, 0), 110);
    addObstacle(world, new Vector3(0, 0, 700), 120);
    expect(isInTheClear(world, start, goal)).toBe(false);
    const banks = findBanks(world, start, goal, 4000, 5);
    expect(banks.length).toBeGreaterThan(0);
    const point = new Vector3();
    const reflector = banks[0]?.reflector;
    if (!reflector) throw new Error('No way around the corner');
    expect(bouncePointToRef(reflector, start, goal, point)).toBe(true);
    const path = traceLight(world, start, point.subtract(start), QUERY, new LightPath());
    const leg = path.legs[1];
    if (!leg) throw new Error('The beam did not bounce');
    const along = Vector3.Dot(goal.subtract(leg.origin), leg.direction);
    const nearest = leg.origin.add(leg.direction.scale(along));
    expect(Vector3.Distance(nearest, goal)).toBeLessThan(6);
  });
});

describe('folded beams', () => {
  it('announce every leg, land together, and hurt nobody twice', () => {
    const world = new World('fold');
    const player = world.spawnPlayer(new PlayerShip());
    player.place(new Vector3(0, 0, 600), Quaternion.Identity());
    const lancer = world.spawn(new PrismLancer());
    lancer.stunned = 1e6;
    const echo = new EchoCrystal();
    echo.position.set(0, 0, 1000);
    world.spawn(echo);
    const path = traceLight(
      world,
      lancer.position,
      new Vector3(0, 0, 1),
      { ...QUERY, length: 2000 },
      new LightPath(),
    );
    expect(path.count).toBe(2);
    let hits = 0;
    const lands = new Set<number>();
    world.events.on('telegraphStarted', ({ telegraph }) => lands.add(telegraph.landsAt));
    world.events.on('hit', ({ targetId }) => (hits += targetId === player.id ? 1 : 0));
    announceFoldedBeam(world, { owner: lancer, damage: 45, kind: 'laser', warning: 1.5 }, path);
    expect(world.telegraphs.active).toHaveLength(2);
    expect(lands.size).toBe(1);
    // The player drifts forward inside the beam; the echo sends it back into the Lancer.
    wait(world, 1.6);
    expect(hits).toBe(1);
    expect(lancer.isAlive).toBe(false);
  });

  it('lets a Lancer shoot around a corner', () => {
    const world = new World('corner');
    const player = world.spawnPlayer(new PlayerShip());
    player.place(Vector3.Zero(), Quaternion.Identity());
    addObstacle(world, new Vector3(0, 0, 500), 160);
    addObstacle(world, new Vector3(600, 0, 500), 150);
    const lancer = new PrismLancer({ posts: [new Vector3(0, 0, 1000)] });
    lancer.teleport(new Vector3(0, 0, 1000));
    world.spawn(lancer);
    let legs = 0;
    world.events.on('telegraphStarted', () => legs++);
    const stop = { ...createPilotCommand(), throttle: -1 };
    for (let i = 0; i < 60 * 4; i++) world.step(stop);
    expect(legs).toBeGreaterThanOrEqual(2);
    expect(player.parts.shield).toBeLessThan(player.parts.shieldSpec?.capacity ?? 0);
  });
});

describe('mirrors', () => {
  it('turn by notches when their rim is shot, towards the side that was hit', () => {
    const world = new World('turn');
    const player = world.spawnPlayer(new PlayerShip());
    player.place(new Vector3(0, 0, -300), Quaternion.Identity());
    const base = TurningMirror.between(
      Vector3.Zero(),
      new Vector3(-500, 0, -500),
      new Vector3(500, 0, -500),
    );
    for (const sign of [1, -1]) {
      const mirror = world.spawn(new TurningMirror(Vector3.Zero(), base, 0));
      const rim = mirror.rimToRef(player.position, sign, new Vector3());
      const shot = rim.subtract(player.position).normalize();
      for (let i = 0; i < 6; i++) {
        world.damageEntity(mirror, 'hull', 6, 'plasma', rim, shot.scale(-1), shot, player.id);
      }
      expect(Math.sign(mirror.notch)).toBe(sign);
      wait(world, 1);
      expect(mirror.isTurning).toBe(false);
      world.destroy(mirror);
    }
  });

  it('say how many notches they are off, and which way to turn', () => {
    for (const off of [-4, 3]) {
      const world = new World('guide');
      const lamp = world.spawn(new Prop('lamp', 5));
      lamp.teleport(new Vector3(-600, 0, -600));
      const goal = new Vector3(600, 0, -600);
      const base = TurningMirror.between(Vector3.Zero(), lamp.position, goal);
      const mirror = world.spawn(new TurningMirror(Vector3.Zero(), base, off));
      mirror.lightGoal = goal;
      const towards = lamp.position.negate().normalize();
      const light = new LightBeam(lamp, lamp.position.add(towards.scale(20)), towards);
      world.hazards.push(light);
      wait(world, 0.1);
      expect(light.astray).toBe(mirror);
      expect(light.notchesOff(mirror)).toBe(-off);
      mirror.notch = 0;
      wait(world, 2);
      expect(light.astray).toBeNull();
      expect(mirror.isEdgeOn(lamp.position)).toBe(false);
      expect(mirror.isEdgeOn(new Vector3(500, 0, 0))).toBe(true);
    }
  });

  it('send laser shots of the player on, and nothing else', () => {
    for (const [weapon, expected] of [
      [PLAYER_WEAPONS.beamLaser, true],
      [PLAYER_WEAPONS.pulseCannon, false],
    ] as const) {
      const world = new World('shot');
      const player = world.spawnPlayer(
        new PlayerShip({ ...BASE_LOADOUT, primary: weapon, aimAssist: 0 }),
      );
      player.place(new Vector3(0, 0, -400), Quaternion.Identity());
      const goal = new Vector3(600, 0, 5);
      const at = new Vector3(0, 5, 0);
      world.spawn(new TurningMirror(at, TurningMirror.between(at, player.position, goal), 0));
      let isTurned = false;
      const command = { ...createPilotCommand(), firePrimary: true, throttle: -1 };
      for (let i = 0; i < 60; i++) {
        world.step(command);
        isTurned ||= world.projectiles.pool.some((p) => p.isActive && p.velocity.x > 400);
      }
      expect(isTurned).toBe(expected);
    }
  });
});
