import { describe, expect, it } from 'vitest';

import { createSave } from '@/campaign/save';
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

  it('marks only first encounters as new', () => {
    const save = createSave();
    const mission = nextMission(save);
    if (!mission) throw new Error('No mission');
    expect(briefingView(save, mission).threats.every(({ isNew }) => isNew)).toBe(true);
    save.stars['1-1'] = 1;
    const second = nextMission(save);
    if (!second) throw new Error('No second mission');
    expect(briefingView(save, second).threats).toEqual([
      { name: 'Courier', isNew: true },
      { name: 'Drone', isNew: false },
    ]);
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
