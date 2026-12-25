import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { STEP_SECONDS } from '@/core/FixedLoop';

import { Autopilot } from '../bot/Autopilot';
import { Mission } from '../Mission';
import type { MissionDef } from '../Mission';
import { PlayerShip } from '../PlayerShip';
import { World } from '../World';
import { Ace } from './Ace';
import { Blinker } from './Blinker';
import { Bomber } from './Bomber';
import { spawnDrones } from './Drone';
import type { EnemyShip } from './EnemyShip';
import { Frigate } from './Frigate';
import { Interceptor } from './Interceptor';
import { Lancer } from './Lancer';
import { Leech } from './Leech';
import { Minelayer } from './Minelayer';
import { Phantom } from './Phantom';
import { createStormPair } from './Stormcaller';

const text = { vi: '', en: '' };

/** Empty arena: the mission lasts until every enemy that was there at the start is gone. */
function duel(
  create: (world: World) => EnemyShip[],
  seed: string,
): { status: string; seconds: number; taken: number; heaviestUnannounced: number } {
  // On hard, where nothing helps the bot to hit: otherwise some of them die before they fire.
  const world = new World(seed, 'hard');
  const player = world.spawnPlayer(new PlayerShip());
  const enemies = create(world);
  for (const [i, ship] of enemies.entries()) {
    if (ship.id === 0) {
      // From the side and from behind: nobody flies into the guns on purpose.
      const angle = 1.6 + i * 1.4;
      const place = new Vector3(Math.sin(angle) * 900, 60 * i, Math.cos(angle) * 900);
      ship.teleport(place, Quaternion.RotationAxis(Vector3.Up(), angle + Math.PI));
      world.spawn(ship);
    }
  }
  const def: MissionDef = {
    id: '0-0',
    chapter: 0,
    kind: 'assault',
    title: text,
    briefing: text,
    goal: text,
    threats: [],
    bonus: text,
    reward: 0,
    stations: [],
    start: { position: Vector3.Zero(), yaw: 0 },
    clearings: [],
    *script(m) {
      yield m.gone(enemies);
    },
  };
  const mission = new Mission(def, world, player);
  const pilot = new Autopilot(mission);
  let taken = 0;
  let heaviestUnannounced = 0;
  world.events.on('hit', ({ targetId, severity, damage }) => {
    if (targetId !== player.id || damage === 'collision') return;
    taken += severity * 90;
  });
  world.events.on('shotFired', ({ faction, weapon }) => {
    if (faction !== 'alien') return;
    const shot = world.projectiles.pool.find((p) => p.isActive && p.weapon.id === weapon);
    heaviestUnannounced = Math.max(heaviestUnannounced, shot?.damage ?? 0);
  });
  while (mission.status === 'running' && world.time < 240) {
    world.step(pilot.read(STEP_SECONDS));
    mission.step(STEP_SECONDS);
    for (const { position } of world.entities) {
      if (!Number.isFinite(position.x + position.y + position.z)) throw new Error('Lost in space');
    }
  }
  return { status: mission.status, seconds: world.time, taken, heaviestUnannounced };
}

const TYPES: Record<string, (world: World) => EnemyShip[]> = {
  drones: (world) => spawnDrones(world, 8, new Vector3(0, 60, 1000)),
  interceptors: () => [new Interceptor(), new Interceptor()],
  frigate: () => [new Frigate()],
  phantoms: () => [new Phantom(), new Phantom()],
  bombers: () => [new Bomber(), new Bomber(), new Bomber()],
  minelayers: () => [new Minelayer(), new Minelayer(), new Minelayer()],
  lancers: () => [new Lancer(), new Lancer()],
  leeches: () => [new Leech(), new Leech(), new Leech()],
  stormcallers: () => createStormPair(),
  blinkers: () => [new Blinker(), new Blinker()],
  ace: () => [new Ace()],
};

describe('alien types', () => {
  it.each(Object.entries(TYPES))('%s fight back, fairly, and can be beaten', (name, create) => {
    const results = ['a', 'b', 'c'].map((seed) => duel(create, seed));
    if (import.meta.env.VITE_BOT_LOG) console.warn(name, results);
    expect(results.some(({ status }) => status === 'won')).toBe(true);
    expect(results.some(({ taken }) => taken > 0)).toBe(true);
    // 90 toughness of a wing times the 26% that make it scratched.
    for (const { heaviestUnannounced } of results) expect(heaviestUnannounced).toBeLessThan(18.2);
  });
});
