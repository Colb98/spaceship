import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { createPilotCommand } from '@/contracts/command';
import type { PilotCommand } from '@/contracts/command';
import { PartState } from '@/contracts/parts';

import { Freighter } from './convoy8';
import { Bastion, BLAST_RADIUS } from './enemies/Bastion';
import { BATTERY_IDS, Cruiser, PROJECTOR_IDS } from './enemies/Cruiser';
import { GunTower } from './enemies/GunTower';
import { RadarDish } from './enemies/RadarDish';
import { ShieldProjector } from './enemies/ShieldProjector';
import { SiegeGun } from './enemies/SiegeGun';
import { FortPlate } from './FortPlate';
import { SearchNet } from './hazards/SearchNet';
import { PlayerShip } from './PlayerShip';
import { PLAYER_WEAPONS } from './weapons';
import { World } from './World';

const UP = Vector3.Up();

function createWorld(at = Vector3.Zero()): { world: World; player: PlayerShip } {
  const world = new World('citadel');
  const player = world.spawnPlayer(new PlayerShip());
  hold(player, at);
  return { world, player };
}

/** Puts the ship somewhere with its engines off. */
function hold(player: PlayerShip, at: Vector3): void {
  player.place(at, Quaternion.Identity());
  player.flight.throttle = 0;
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

function shoot(world: World, from: Vector3, at: Vector3, damage = 20): void {
  const { beamLaser } = PLAYER_WEAPONS;
  const velocity = at.subtract(from).normalize().scale(beamLaser.speed);
  world.projectiles.fire(beamLaser, 'player', 1, from, velocity, damage);
}

describe('shield domes', () => {
  it('stop shots from outside only, and fall with their projector', () => {
    const { world } = createWorld(new Vector3(0, 0, -2000));
    const projector = world.spawn(new ShieldProjector(200, 100).settle(Vector3.Zero(), UP));
    run(world, 0.1);
    const goal = new Vector3(0, 24, 0);
    shoot(world, new Vector3(0, 24, -400), goal);
    run(world, 0.1);
    expect(projector.parts.conditionOf('hull')).toBe(1);
    shoot(world, new Vector3(0, 24, -150), goal);
    run(world, 0.1);
    expect(projector.parts.conditionOf('hull')).toBeLessThan(1);
    expect(world.domes).toHaveLength(1);
    shoot(world, new Vector3(0, 24, -150), goal, 500);
    run(world, 0.1);
    expect(projector.isAlive).toBe(false);
    expect(world.domes).toHaveLength(0);
  });
});

describe('gun towers', () => {
  it('neither see what flies low nor what is behind their plate', () => {
    const tower = new GunTower().settle(Vector3.Zero(), UP);
    expect(tower.covers(new Vector3(0, 300, 500))).toBe(true);
    expect(tower.covers(new Vector3(0, 60, 500))).toBe(false);
    expect(tower.covers(new Vector3(0, -200, 300))).toBe(false);
    expect(tower.covers(new Vector3(0, 900, 900))).toBe(false);
  });

  it('shoot over their plate but not through another one', () => {
    const count = (withWall: boolean): number => {
      const { world, player } = createWorld(new Vector3(0, 250, 400));
      world.spawn(new GunTower().settle(Vector3.Zero(), UP));
      if (withWall) world.spawn(new FortPlate(new Vector3(0, 130, 200), new Vector3(0, 0.6, 1)));
      let hits = 0;
      world.events.on('hit', ({ targetId }) => {
        if (targetId === player.id) hits++;
      });
      run(world, 8);
      return hits;
    };
    expect(count(false)).toBeGreaterThan(0);
    expect(count(true)).toBe(0);
  });
});

describe('siege guns', () => {
  const lander = (): Freighter =>
    new Freighter({
      kind: 'ally_lander',
      route: [new Vector3(0, 200, 700), new Vector3(400, 200, 700)],
      speed: 20,
      toughness: 3000,
      boundingRadius: 50,
      shapes: [{ kind: 'sphere', part: 'hull', center: Vector3.Zero(), radius: 25 }],
    });

  function load(): { world: World; gun: SiegeGun; ship: Freighter } {
    const { world } = createWorld(new Vector3(0, 100, -900));
    const ship = world.spawn(lander());
    const gun = world.spawn(new SiegeGun(900, 0.1).settle(Vector3.Zero(), UP));
    gun.chooseVictim = () => ship;
    run(world, 2, {}, () => gun.isLoading);
    expect(gun.isLoading).toBe(true);
    return { world, gun, ship };
  }

  it('break a transport that moves on slowly', () => {
    const { world, ship } = load();
    run(world, 6.5);
    expect(ship.parts.conditionOf('hull')).toBeCloseTo(0.7, 1);
  });

  it('are cut short by hits on the open coil', () => {
    const { world, gun, ship } = load();
    run(world, 1);
    const up = Vector3.Up();
    world.damageEntity(gun, 'breech', 200, 'plasma', gun.coil, up, up, 1);
    expect(gun.isLoading).toBe(false);
    expect(world.telegraphs.active).toHaveLength(0);
    expect(gun.parts.conditionOf('hull')).toBeLessThan(0.7);
    run(world, 6);
    expect(ship.parts.conditionOf('hull')).toBe(1);
  });
});

describe('the search net', () => {
  it('raises the alarm in the light, not behind a plate', () => {
    const measure = (withPlate: boolean): number => {
      const { world, player } = createWorld(new Vector3(0, 100, 600));
      const dish = world.spawn(new RadarDish({ sweepRate: 0 }).settle(Vector3.Zero(), UP));
      const net = new SearchNet([dish]);
      world.hazards.push(net);
      if (withPlate) world.spawn(new FortPlate(new Vector3(0, 60, 300), new Vector3(0, 0, 1)));
      run(world, 3);
      expect(net.isSeen).toBe(!withPlate);
      expect(player.isAlive).toBe(true);
      return net.alarm;
    };
    expect(measure(false)).toBeGreaterThan(0.3);
    expect(measure(true)).toBe(0);
  });
});

describe('the Cruiser', () => {
  const breakAll = (world: World, ship: Cruiser, ids: readonly string[]): void => {
    for (const id of ids) world.damageEntity(ship, id, 5000, 'plasma', ship.position, UP, UP, 1);
  };

  it('has to lose its shield, then its batteries, before the core opens', () => {
    const { world } = createWorld(new Vector3(600, 0, 0));
    const ship = world.spawn(new Cruiser());
    breakAll(world, ship, ['battery_1', 'core']);
    expect(ship.parts.conditionOf('battery_1')).toBe(1);
    breakAll(world, ship, PROJECTOR_IDS);
    expect(ship.isShieldUp).toBe(false);
    expect(ship.isCoreOpen).toBe(false);
    breakAll(world, ship, BATTERY_IDS.slice(0, 4));
    expect(ship.isCoreOpen).toBe(true);
    breakAll(world, ship, ['core']);
    expect(ship.isAlive).toBe(false);
  });

  it('is blind ahead and astern', () => {
    const ship = new Cruiser();
    expect(ship.flankTowards(new Vector3(500, 0, 0))).toBe(1);
    expect(ship.flankTowards(new Vector3(-500, 0, 100))).toBe(-1);
    expect(ship.flankTowards(new Vector3(100, 0, 600))).toBe(0);
    expect(ship.flankTowards(new Vector3(0, 100, -600))).toBe(0);
  });
});

describe('the Bastion', () => {
  function siege(at: Vector3): { world: World; player: PlayerShip; boss: Bastion } {
    const { world, player } = createWorld(at);
    const boss = world.spawn(new Bastion());
    boss.arm(world);
    return { world, player, boss };
  }
  const break_ = (world: World, boss: Bastion, id: string): void => {
    world.damageEntity(boss, id, 1e5, 'plasma', boss.position, UP, UP, 1);
  };

  it('opens its reactors one after the other', () => {
    const { world, boss } = siege(new Vector3(0, 60, -1500));
    break_(world, boss, 'reactor_2');
    expect(boss.parts.stateOf('reactor_2')).toBe(PartState.Intact);
    break_(world, boss, 'reactor_1');
    expect(boss.openReactor?.id).toBe('reactor_2');
    break_(world, boss, 'reactor_2');
    break_(world, boss, 'reactor_3');
    expect(boss.isCollapsing).toBe(true);
    expect(boss.isAlive).toBe(true);
  });

  it('hides whoever flies in the trench from every tower', () => {
    const { boss } = siege(new Vector3(0, 60, -1500));
    for (const z of [-400, -150, 0, 200, 420]) {
      for (const x of [-50, 0, 50]) {
        const place = new Vector3(x, 60, z);
        expect(boss.towers.filter((tower) => tower.covers(place))).toHaveLength(0);
      }
    }
    expect(boss.towers.some((tower) => tower.covers(new Vector3(0, 350, 0)))).toBe(true);
  });

  it('takes along whoever is still near when it blows up', () => {
    const end = (distance: number): boolean => {
      const { world, player, boss } = siege(new Vector3(0, 60, -1500));
      for (const id of ['reactor_1', 'reactor_2', 'reactor_3']) break_(world, boss, id);
      run(world, 30, {}, () => {
        hold(player, new Vector3(0, 60, -distance));
        return !boss.isAlive;
      });
      expect(boss.isAlive).toBe(false);
      return player.isAlive;
    };
    expect(end(BLAST_RADIUS * 0.7)).toBe(false);
    expect(end(BLAST_RADIUS + 100)).toBe(true);
  });

  it('is silenced when the cannon goes off inside', () => {
    const { world, boss } = siege(new Vector3(0, 300, -1200));
    run(world, 10, {}, () => boss.cannonFiresAt > 0);
    expect(boss.cannonFiresAt).toBeGreaterThan(0);
    const alive = boss.towers.length;
    world.damageEntity(boss, 'cannon', 900, 'plasma', boss.position, UP, UP, 1);
    expect(boss.cannonFiresAt).toBe(0);
    const left = boss.towers.filter((tower) => tower.isAlive);
    expect(left).toHaveLength(alive - 2);
    expect(left.every((tower) => tower.stunned > 0)).toBe(true);
  });
});

describe('freighters', () => {
  it('follow their course, wait when told to, and arrive', () => {
    const { world } = createWorld(new Vector3(0, 0, -900));
    const ship = world.spawn(
      new Freighter({
        kind: 'ally_lander',
        route: [Vector3.Zero(), new Vector3(0, 0, 300), new Vector3(200, 0, 500)],
        speed: 40,
        toughness: 100,
        boundingRadius: 20,
        shapes: [],
      }),
    );
    run(world, 5);
    expect(ship.progress).toBeGreaterThan(0.15);
    ship.isHalted = true;
    run(world, 12);
    const halted = ship.progress;
    run(world, 3);
    expect(ship.progress).toBeCloseTo(halted, 2);
    ship.isHalted = false;
    run(world, 25);
    expect(ship.hasArrived).toBe(true);
    expect(ship.progress).toBeGreaterThan(0.99);
  });
});
