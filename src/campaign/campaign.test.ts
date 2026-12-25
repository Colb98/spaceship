import { describe, expect, it } from 'vitest';

import { Mission } from '@/gameplay/Mission';
import { PlayerShip } from '@/gameplay/PlayerShip';
import { buildLoadout, buyUpgrade, createHangar, upgradePrice } from '@/gameplay/progression';
import { World } from '@/gameplay/World';

import { findMission, isUnlocked, settle, upgradeCap } from './campaign';
import { createSave, exportSave, importSave } from './save';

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

  it('survives export and import, and refuses nonsense', () => {
    const save = createSave('hard');
    save.hangar.scrap = 1234;
    expect(importSave(exportSave(save))).toEqual(save);
    expect(importSave('hello')).toBeNull();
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
    better.weaponLevels = { pulseCannon: 3 };
    const next = buildLoadout(better, 0.02);
    expect(next.flight.maxSpeed).toBeGreaterThan(base.flight.maxSpeed);
    expect(next.flight.turnRate).toBeGreaterThan(base.flight.turnRate);
    expect(next.parts[0]?.toughness).toBeGreaterThan(base.parts[0]?.toughness ?? 0);
    expect(next.shield.capacity).toBeGreaterThan(base.shield.capacity);
    expect(next.lockSeconds).toBeLessThan(base.lockSeconds);
    expect(next.primary.damage).toBeGreaterThan(base.primary.damage);
  });
});
