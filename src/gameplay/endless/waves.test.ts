import { describe, expect, it } from 'vitest';

import {
  budgetOf,
  FOES,
  HAZARD_BANS,
  MAX_GROUP_REDS,
  MAX_GROUP_SHIPS,
  PAIRINGS,
  planSector,
  pressureOf,
  redsOf,
  shipsOf,
  threatOf,
  WAVES_PER_SECTOR,
} from './waves';
import type { SectorPlan, WavePlan } from './waves';

const SEEDS = Array.from({ length: 40 }, (_, i) => `seed-${String(i)}`);
const SECTORS = 8;

const sectors: SectorPlan[] = SEEDS.flatMap((seed) =>
  Array.from({ length: SECTORS }, (_, index) => planSector(seed, index)),
);
const waves: WavePlan[] = sectors.flatMap((sector) => sector.waves);

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

describe('waves of the endless mode', () => {
  it('are the same again for the same seed, and others for another', () => {
    expect(planSector('a', 3)).toEqual(planSector('a', 3));
    expect(planSector('a', 3)).not.toEqual(planSector('b', 3));
  });

  it('always bring somebody, and never more than a pilot can keep an eye on', () => {
    for (const { groups } of waves) {
      expect(groups.length).toBeGreaterThan(0);
      for (const group of groups) {
        expect(shipsOf(group)).toBeGreaterThan(0);
        expect(shipsOf(group)).toBeLessThanOrEqual(MAX_GROUP_SHIPS);
        expect(redsOf(group)).toBeLessThanOrEqual(MAX_GROUP_REDS);
      }
    }
  });

  it('mix only kinds that belong together, each not before its time and not too many', () => {
    for (const { wave, groups } of waves) {
      for (const { foes } of groups) {
        const [lead, support] = foes;
        expect(
          PAIRINGS.some(
            (pairing) =>
              pairing.lead === lead?.kind && (!support || pairing.support === support.kind),
          ),
        ).toBe(true);
        for (const { kind, units } of foes) {
          expect(FOES[kind].from).toBeLessThanOrEqual(wave);
          expect(units).toBeLessThanOrEqual(FOES[kind].most);
        }
      }
    }
  });

  it('never set a hazard against the pilot that the foes make hopeless', () => {
    for (const { hazard, groups } of waves) {
      if (!hazard) continue;
      const kinds = groups.flatMap(({ foes }) => foes.map(({ kind }) => kind));
      for (const banned of HAZARD_BANS[hazard]) expect(kinds).not.toContain(banned);
    }
  });

  it('show the hazard of the place only in the second half of a sector', () => {
    for (const { hazard, waves: plans } of sectors) {
      expect(plans.map((plan) => plan.hazard)).toEqual([null, null, hazard, hazard]);
    }
  });

  it('stay within their budget and use most of it', () => {
    for (const { wave, groups, vigour } of waves) {
      const threat = groups.reduce((sum, group) => sum + threatOf(group), 0);
      // The first group may be dearer than its share: one unit of a kind is the least there is.
      expect(threat).toBeLessThanOrEqual(budgetOf(wave) + 20);
      // Tougher ships make up for ships that are not there, but nobody becomes a wall.
      expect(vigour).toBeLessThan(3);
    }
    const used = waves.map(
      ({ wave, groups }) =>
        groups.reduce((sum, group) => sum + threatOf(group), 0) / budgetOf(wave),
    );
    expect(mean(used)).toBeGreaterThan(0.7);
  });

  it('press harder with every single wave, in every run', () => {
    for (const seed of SEEDS) {
      const pressure = Array.from({ length: SECTORS }, (_, index) => planSector(seed, index).waves)
        .flat()
        .map(pressureOf);
      for (let i = 1; i < pressure.length; i++) {
        expect(pressure[i]).toBeGreaterThan(pressure[i - 1] ?? 0);
      }
    }
  });
});

describe('bosses of the endless mode', () => {
  it('come with every fifth wave, stronger each time, and never the same twice in a row', () => {
    for (const seed of SEEDS) {
      const bosses = Array.from({ length: SECTORS }, (_, index) => planSector(seed, index).boss);
      bosses.forEach((boss, i) => {
        expect(boss.wave).toBe((i + 1) * WAVES_PER_SECTOR);
        const last = bosses[i - 1];
        if (!last) return;
        expect(boss.kind).not.toBe(last.kind);
        expect(boss.vigour).toBeGreaterThan(last.vigour);
      });
    }
  });

  it('begin with one that asks for little, and are always changed in some way', () => {
    for (const { index, boss } of sectors) {
      if (index === 0) expect(boss.kind).not.toBe('bastion');
      expect(boss.modifiers.length).toBeGreaterThan(0);
      expect(new Set(boss.modifiers).size).toBe(boss.modifiers.length);
      if (boss.kind === 'tempestTwins') expect(boss.modifiers).not.toContain('swift');
      if (boss.kind === 'broodmother') expect(boss.modifiers).not.toContain('escorted');
    }
  });

  it('visit all ten star systems before one comes back', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      const visited = Array.from({ length: 10 }, (_, index) => planSector(seed, index).chapter);
      expect(new Set(visited).size).toBe(10);
    }
  });
});
