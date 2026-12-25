import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { createPilotCommand } from '@/contracts/command';
import { STEP_SECONDS } from '@/core/FixedLoop';
import { createMissionWorld } from '@/game/missionWorld';
import { Autopilot } from '@/gameplay/bot/Autopilot';
import { Broodmother } from '@/gameplay/enemies/Broodmother';
import { Interceptor } from '@/gameplay/enemies/Interceptor';
import { EndlessRun } from '@/gameplay/endless/EndlessRun';
import { planSector, wearinessOf } from '@/gameplay/endless/waves';
import { PlayerShip } from '@/gameplay/PlayerShip';
import { World } from '@/gameplay/World';

import { loadoutOfChapter } from '../playtest';
import { watchSurprises } from '../surprises';
import { ARENA_RADIUS, HARBOURS, ringOfRocks, START } from './arena';
import { RunClock } from './RunClock';
import { createSector, isEndless } from './sector';

describe('arena of the endless mode', () => {
  it('always has rocks to hide behind, and never one in the way of a station', () => {
    for (let i = 0; i < 60; i++) {
      const rocks = ringOfRocks(`arena-${String(i)}`);
      // Shelter from the sun, and something for a serpent to run into.
      expect(rocks.filter(({ radius }) => radius >= 105).length).toBeGreaterThanOrEqual(5);
      for (const { position, radius } of rocks) {
        for (const place of [START, ...HARBOURS.map((harbour) => harbour.position)]) {
          expect(Vector3.Distance(position, place)).toBeGreaterThan(radius + 300);
        }
        // Where the bosses arrive.
        expect(position.length()).toBeGreaterThan(ARENA_RADIUS * 0.7 + radius);
      }
    }
  });

  it('is a mission like any other, in the star system of its plan', () => {
    const run = new EndlessRun('mission');
    const def = createSector(run);
    expect(isEndless(def.id)).toBe(true);
    expect(isEndless('10-5')).toBe(false);
    expect(def.chapter).toBe(run.plan.chapter);
    expect(def.threats.length).toBeGreaterThan(1);
  });
});

describe('fights of the endless mode', () => {
  it('come to an end, because foes tire after a while', () => {
    expect(wearinessOf('wave', 60)).toBe(1);
    expect(wearinessOf('wave', 300)).toBeGreaterThan(4);
    expect(wearinessOf('boss', 240)).toBe(1);
    expect(wearinessOf('boss', 900)).toBeGreaterThan(5);
  });

  it('never leave the way into the mother plugged by a rock', () => {
    const run = new EndlessRun('lane');
    const plan = {
      ...planSector('lane', 0),
      waves: [],
      boss: { wave: 5, kind: 'broodmother', modifiers: ['armoured'], vigour: 0.6 },
    } as const;
    const { world, player, mission } = createMissionWorld(
      createSector(run, plan),
      loadoutOfChapter(10),
      'easy',
    );
    player.isUntouchable = true;
    const step = (): void => {
      world.step(createPilotCommand());
      mission.step(STEP_SECONDS);
    };
    let mother: Broodmother | null = null;
    while (!mother && world.time < 60) {
      step();
      const found = world.entities.find((entity) => entity instanceof Broodmother);
      if (found instanceof Broodmother) mother = found;
    }
    if (!mother) throw new Error('She did not come');
    const down = Vector3.Down();
    for (const id of [...mother.parts.ids()].filter((part) => part.startsWith('bay_'))) {
      world.damageEntity(mother, id, 1e6, 'kinetic', mother.position, down, down, 1);
    }
    // The bay takes a moment to open.
    const limit = world.time + 20;
    while (!mother.lane && world.time < limit) step();
    const { lane } = mother;
    if (!lane) throw new Error('No way in');
    world.obstacles.add({
      id: 99_001,
      position: lane.from.clone(),
      rotation: mother.rotation.clone(),
      radius: 160,
      shapes: null,
      surface: 'rock',
      variant: 0,
      toughness: 1e5,
    });
    step();
    expect(world.obstacles.all.has(99_001)).toBe(false);
  });

  it('hurt badly only where a red shape was drawn', () => {
    const run = new EndlessRun('fair');
    const reports: (readonly string[])[] = [];
    for (let sector = 0; sector < 2 && run.wave < 10; sector++) {
      const { world, player, mission } = createMissionWorld(
        createSector(run),
        loadoutOfChapter(10),
        'easy',
      );
      const pilot = new Autopilot(mission);
      reports.push(watchSurprises(world, player));
      while (mission.status === 'running' && world.time < 900) {
        world.step(pilot.read(STEP_SECONDS));
        mission.step(STEP_SECONDS);
      }
    }
    expect(reports.flat()).toEqual([]);
  }, 30_000);
});

describe('clock of a run', () => {
  it('stretches time for everybody but the pilot, and gives hurried bosses more of it', () => {
    const world = new World('clock');
    const ship = world.spawnPlayer(new PlayerShip());
    const foe = world.spawn(new Interceptor());
    const clock = new RunClock(world);
    expect(clock.paceOf(foe)).toBe(1);
    clock.haste.set(foe, 1.22);
    expect(clock.paceOf(foe)).toBeCloseTo(1.22, 5);
    clock.haste.clear();
    clock.reflexes = 6;
    expect(clock.paceOf(ship)).toBe(1);
    expect(clock.paceOf(foe)).toBeLessThan(0.5);
    clock.step(world, 6);
    expect(clock.paceOf(foe)).toBe(1);
  });
});
