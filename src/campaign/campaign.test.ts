import { describe, expect, it } from 'vitest';

import { Mission } from '@/gameplay/Mission';
import { PlayerShip } from '@/gameplay/PlayerShip';
import { buildLoadout, buyUpgrade, createHangar, upgradePrice } from '@/gameplay/progression';
import { World } from '@/gameplay/World';
import { PART_LEVELS } from '@/chapters/loadouts';

import { CHAPTERS, findMission, isUnlocked, settle, upgradeCap } from './campaign';
import { createSave, exportSave, importSave, parseSave } from './save';

describe('campaign', () => {
  it('opens missions one after the other', () => {
    const save = createSave();
    expect(isUnlocked(save, '1-1')).toBe(true);
    expect(isUnlocked(save, '1-2')).toBe(false);
    save.stars['1-1'] = 1;
    expect(isUnlocked(save, '1-2')).toBe(true);
    expect(isUnlocked(save, '2-1')).toBe(false);
    save.stars['1-5'] = 1;
    expect(isUnlocked(save, '2-1')).toBe(true);
    expect(upgradeCap(save)).toBe(3);
  });

  it('books rewards and unlocks once', () => {
    const save = createSave();
    const def = findMission('1-5');
    if (!def) throw new Error('1-5 is missing');
    const world = new World('settle');
    const mission = new Mission(def, world, world.spawnPlayer(new PlayerShip()));
    mission.player.collect('scrap', 10);
    mission.status = 'won';
    const first = settle(save, mission);
    expect(first.unlocked).toEqual(['gatlingRail', 'shieldBurst']);
    expect(save.hangar.scrap).toBe(def.reward + 10);
    const second = settle(save, mission);
    expect(second.unlocked).toEqual([]);
    expect(second.reward).toBeLessThan(first.reward);
  });

  it('keeps the best time of a mission, and calls only a faster one a record', () => {
    const save = createSave();
    const def = findMission('1-2');
    if (!def) throw new Error('1-2 is missing');
    const fly = (seconds: number, status: 'won' | 'lost'): boolean => {
      const world = new World('times');
      const mission = new Mission(def, world, world.spawnPlayer(new PlayerShip()));
      world.time = seconds;
      mission.status = status;
      return settle(save, mission).isBestTime;
    };
    expect(fly(90, 'lost')).toBe(false);
    expect(save.times).toEqual({});
    expect([fly(240, 'won'), fly(260, 'won'), fly(200.5, 'won')]).toEqual([false, false, true]);
    expect(save.times).toEqual({ '1-2': 200.5 });
  });

  it('survives export and import, and refuses nonsense', () => {
    const save = createSave('hard');
    save.hangar.scrap = 1234;
    save.times['1-1'] = 187.25;
    expect(importSave(exportSave(save))).toEqual(save);
    expect(importSave('hello')).toBeNull();
  });
});

describe('old and broken saves', () => {
  it('keeps what makes sense and mends the rest', () => {
    const save = parseSave(
      JSON.stringify({
        version: 1,
        difficulty: 'nightmare',
        hangar: {
          scrap: 500.4,
          cores: -3,
          hull: 'gunship',
          primary: 'deathRay',
          abilities: ['emp', 'laserEyes', 'decoy'],
          upgrades: { engine: 9, hull: 3 },
          owned: ['gunship', 'decoy', 'deathRay', 7],
          paint: 'rust',
        },
        stars: { '1-1': 3, '1-2': 9, '1-9': 1, nonsense: 2, '2-1': null },
      }),
    );
    expect(save).toMatchObject({ version: 2, difficulty: 'normal', stars: { '1-1': 3, '1-2': 3 } });
    expect(Object.keys(save?.stars ?? {})).toHaveLength(2);
    expect(save?.hangar).toMatchObject({
      scrap: 500,
      cores: 0,
      hull: 'gunship',
      primary: 'pulseCannon',
      secondary: 'homingMissile',
      abilities: ['emp', 'decoy'],
      upgrades: { engine: 5, wings: 1, hull: 3, cockpit: 1, reactor: 1 },
      // Never paid for.
      paint: 'ceramic',
    });
    expect(parseSave('{"stars":{}}')).toBeNull();
  });
});

describe('rewards and prices', () => {
  it('pay more with every mission, and never less than the chapter before', () => {
    let last = 0;
    for (const missions of Object.values(CHAPTERS)) {
      const rewards = missions.map(({ reward }) => reward);
      expect(rewards).toEqual([...rewards].sort((a, b) => a - b));
      expect(rewards[0]).toBeGreaterThanOrEqual(last * 0.75);
      last = rewards[3] ?? 0;
    }
  });

  it('allow the ship parts that the tests of each chapter fly with', () => {
    let scrap = 0;
    let cores = 0;
    for (const [index, level] of PART_LEVELS.entries()) {
      let price = 0;
      let needed = 0;
      for (let from = 1; from < level; from++) {
        price += upgradePrice(from).scrap * 5;
        needed += upgradePrice(from).cores * 5;
      }
      expect(price, `chapter ${String(index + 1)}`).toBeLessThanOrEqual(scrap);
      expect(needed, `chapter ${String(index + 1)}`).toBeLessThanOrEqual(cores);
      for (const { reward } of CHAPTERS[index + 1] ?? []) scrap += reward;
      // Every boss leaves at least three.
      cores += 3;
    }
  });
});

describe('progression', () => {
  it('charges for upgrades and respects the cap', () => {
    const hangar = createHangar();
    expect(buyUpgrade(hangar, 'engine', 3)).toBe(false);
    hangar.scrap = 1000;
    expect(buyUpgrade(hangar, 'engine', 3)).toBe(true);
    expect(hangar.scrap).toBe(1000 - upgradePrice(1).scrap);
    expect(buyUpgrade(hangar, 'engine', 2)).toBe(false);
  });

  it('makes every upgrade count', () => {
    const base = buildLoadout(createHangar(), 0.02);
    const better = createHangar();
    better.upgrades = { engine: 3, wings: 3, hull: 3, cockpit: 3, reactor: 3 };
    const next = buildLoadout(better, 0.02);
    expect(next.flight.maxSpeed).toBeGreaterThan(base.flight.maxSpeed);
    expect(next.flight.turnRate).toBeGreaterThan(base.flight.turnRate);
    expect(next.parts[0]?.toughness).toBeGreaterThan(base.parts[0]?.toughness ?? 0);
    expect(next.shield.capacity).toBeGreaterThan(base.shield.capacity);
    expect(next.lockSeconds).toBeLessThan(base.lockSeconds);
    expect(next.primary.damage).toBeGreaterThan(base.primary.damage);
  });
});
