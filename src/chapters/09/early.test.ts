import { expect, it } from 'vitest';

import { expectWinnable } from '../playtest';
import { chapter9Loadout } from './equipment';
import { CHAPTER_9 } from './missions';

// The missions of a chapter are split over several files, because files run in parallel.
it.each(CHAPTER_9.slice(0, 2).map((def) => [def.id, def] as const))(
  'the bot can win %s',
  (_id, def) => {
    const [easy, normal] = [['easy'], ['normal']] as const;
    const reports = expectWinnable(def, easy, chapter9Loadout());
    expect(reports.filter(({ status }) => status === 'won').length).toBeGreaterThanOrEqual(2);
    expectWinnable(def, normal, chapter9Loadout());
  },
  60_000,
);
