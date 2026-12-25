import { describe, expect, it } from 'vitest';

import { CHAPTERS } from '@/campaign/campaign';
import { createSave } from '@/campaign/save';
import { hasText } from '@/ui/i18n';
import { buyUpgrade } from '@/gameplay/progression';

import { briefingView, nextMission, starMapView, workshopView } from './menuViews';

describe('menu views', () => {
  it('opens one mission at a time on the star map', () => {
    const save = createSave();
    const first = starMapView(save);
    expect(first.selectedChapter).toBe(1);
    expect(first.systems[0]?.missions.map(({ progress }) => progress)).toEqual([
      'open',
      'locked',
      'locked',
      'locked',
      'locked',
    ]);
    save.stars['1-1'] = 2;
    expect(nextMission(save)?.id).toBe('1-2');
    expect(starMapView(save).systems[0]?.missions[1]?.progress).toBe('open');
  });

  it('keeps the name of a boss to itself until the way to it is open', () => {
    const save = createSave();
    const isKnown = (chapter: number): boolean | undefined =>
      starMapView(save).systems[chapter - 1]?.isBossKnown;
    expect(isKnown(1)).toBe(false);
    for (let number = 1; number <= 4; number++) save.stars[`1-${String(number)}`] = 1;
    expect(isKnown(1)).toBe(true);
    save.stars['1-5'] = 1;
    save.times['1-5'] = 301.4;
    const [first, second] = starMapView(save).systems;
    expect(first?.progress).toBe('done');
    expect(first?.missions.map(({ bestSeconds }) => bestSeconds)).toEqual([
      null,
      null,
      null,
      null,
      301.4,
    ]);
    expect(second?.isBossKnown).toBe(false);
  });

  it('gives every region that is closed at first a teaser, and something to win', () => {
    for (const { chapter, id, unlocks } of starMapView(createSave()).systems) {
      if (chapter > 1) expect(hasText('systemTeaser', id), id).toBe(true);
      expect(unlocks.length, id).toBeGreaterThan(0);
      for (const unlock of unlocks) expect(hasText(unlock.kind, unlock.id), unlock.id).toBe(true);
    }
  });

  it('marks only first encounters as new', () => {
    const save = createSave();
    const mission = nextMission(save);
    if (!mission) throw new Error('No mission');
    expect(briefingView(save, mission).threats.every(({ isNew }) => isNew)).toBe(true);
    save.stars['1-1'] = 1;
    const second = nextMission(save);
    if (!second) throw new Error('No second mission');
    expect(briefingView(save, second).threats).toEqual([
      { name: { vi: 'Tàu đưa tin', en: 'Courier' }, isNew: true },
      { name: { vi: 'Drone', en: 'Drone' }, isNew: false },
    ]);
  });

  it('writes every briefing in words, never with the id of something', () => {
    const save = createSave();
    for (const def of Object.values(CHAPTERS).flat()) {
      const { threats, story, objective, bonus } = briefingView(save, def);
      expect(threats.length, def.id).toBeGreaterThan(0);
      const texts = [...threats.map(({ name }) => name), story, objective, bonus ?? ''];
      for (const text of texts) {
        for (const line of typeof text === 'string' ? [text] : [text.vi, text.en]) {
          expect(line, def.id).not.toMatch(/_|undefined/);
        }
      }
    }
  });

  it('keeps all workshop bars between 0 and 1 and shows gains of upgrades', () => {
    const save = createSave();
    save.hangar.scrap = 9999;
    save.hangar.cores = 99;
    for (let level = 1; level <= 5; level++) {
      const view = workshopView(save);
      const items = [...view.hulls, ...view.primaries, ...view.secondaries, ...view.abilities];
      for (const { stats } of [...items, ...view.upgrades]) {
        for (const { value } of stats) {
          expect(value).toBeGreaterThan(0);
          expect(value).toBeLessThanOrEqual(1);
        }
      }
      for (const { stats, level: at } of view.upgrades) {
        if (at < 5) for (const s of stats) expect(s.value).toBeGreaterThan(s.current ?? 0);
      }
      for (const { id } of view.upgrades) buyUpgrade(save.hangar, id, 5);
    }
  });
});
