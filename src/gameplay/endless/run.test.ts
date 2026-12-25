import { describe, expect, it } from 'vitest';

import { Rng } from '@/core/Rng';

import { PlayerShip } from '../PlayerShip';
import { buildLoadout, createHangar } from '../progression';
import { BOON_IDS, BOONS, countOf, offerBoons, platingOf, withBoons } from './boons';
import type { BoonId } from './boons';
import { EndlessRun } from './EndlessRun';
import { WAVES_PER_SECTOR } from './waves';

const base = buildLoadout(createHangar(), 0.022);

describe('gifts of a run', () => {
  it('are three different ones that can still be taken', () => {
    const rng = new Rng('offer');
    const taken: BoonId[] = [];
    // Until nothing is left: every kind has an end.
    for (;;) {
      const offer = offerBoons(rng, taken);
      if (offer.length === 0) break;
      expect(new Set(offer).size).toBe(offer.length);
      for (const id of offer) expect(countOf(taken, id)).toBeLessThan(BOONS[id].most);
      const [first] = offer;
      if (first) taken.push(first);
    }
    expect(taken).toHaveLength(BOON_IDS.reduce((sum, id) => sum + BOONS[id].most, 0));
  });

  it('leave the loadout of the hangar alone and add up', () => {
    const before = structuredClone(base);
    const once = withBoons(base, ['firepower', 'engine', 'capacitor']);
    const twice = withBoons(base, ['firepower', 'firepower', 'engine', 'capacitor']);
    expect(base).toEqual(before);
    expect(once.primary.damage).toBeGreaterThan(base.primary.damage);
    expect(twice.primary.damage).toBeGreaterThan(once.primary.damage);
    expect(once.flight.maxSpeed).toBeGreaterThan(base.flight.maxSpeed);
    expect(once.shield.capacity).toBeGreaterThan(base.shield.capacity);
    expect(platingOf(['plating', 'plating'])).toBeLessThan(platingOf(['plating']));
  });
});

describe('endless run', () => {
  it('fits a gift to a flying ship at once, and to the next ship as well', () => {
    const run = new EndlessRun('fit');
    const first = new PlayerShip(buildLoadout(createHangar(), 0.022));
    run.board(first);
    const { repairKits, secondaryAmmo } = first;
    run.take('kits', first);
    run.take('warheads', first);
    run.take('engine', first);
    expect(first.repairKits).toBe(repairKits + 2);
    expect(first.secondaryAmmo).toBeGreaterThan(secondaryAmmo);
    expect(first.flight.stats.maxSpeed).toBeGreaterThan(base.flight.maxSpeed);
    first.repairKits = 1;
    run.leave(first, 300);

    const next = new PlayerShip(buildLoadout(createHangar(), 0.022));
    run.board(next);
    expect(next.repairKits).toBe(1);
    expect(next.flight.stats.maxSpeed).toBeCloseTo(first.flight.stats.maxSpeed, 5);
    expect(next.secondaryAmmo).toBe(first.loadout.secondaryAmmo);
  });

  it('scores kills and waves, and more of both while no part breaks', () => {
    const run = new EndlessRun('score');
    const plain = run.scoreKill('alien_interceptor');
    expect(plain).toBeGreaterThan(0);
    expect(run.scoreKill('prop_buoy')).toBe(0);
    expect(run.kills).toBe(1);
    run.finishWave(true);
    run.finishWave(true);
    expect(run.scoreKill('alien_interceptor')).toBeGreaterThan(plain);
    run.finishWave(false);
    expect(run.multiplier).toBe(1);
    expect(run.scoreKill('alien_interceptor')).toBe(plain);
  });

  it('jumps on after every fifth wave', () => {
    const run = new EndlessRun('jump');
    const visited = new Set<number>();
    for (let i = 0; i < WAVES_PER_SECTOR * 3; i++) {
      visited.add(run.plan.index);
      run.finishWave(true);
    }
    expect([...visited]).toEqual([0, 1, 2]);
    expect(run.sector).toBe(3);
    expect(run.reward).toBeGreaterThan(0);
  });
});
