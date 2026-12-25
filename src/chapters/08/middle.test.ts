import { expect, it } from 'vitest';

import { expectWinnable } from '../playtest';
import { chapter8Loadout } from './equipment';
import { CHAPTER_8 } from './missions';

// The missions of a chapter are split over several files, because files run in parallel.
it.each(CHAPTER_8.slice(2, 4).map((def) => [def.id, def] as const))(
  'the bot can win %s',
  (_id, def) => {
    const [easy, normal] = [['easy'], ['normal']] as const;
    const reports = expectWinnable(def, easy, chapter8Loadout());
    expect(reports.filter(({ status }) => status === 'won').length).toBeGreaterThanOrEqual(2);
    expectWinnable(def, normal, chapter8Loadout());
  },
  60_000,
);
