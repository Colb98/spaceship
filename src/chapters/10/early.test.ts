import { expect, it } from 'vitest';

import { expectWinnable } from '../playtest';
import { CHAPTER_10 } from './missions';

// The missions of a chapter are split over several files, because files run in parallel.
it.each(CHAPTER_10.slice(0, 2).map((def) => [def.id, def] as const))(
  'the bot can win %s',
  (_id, def) => {
    const reports = expectWinnable(def, ['easy']);
    expect(reports.filter(({ status }) => status === 'won').length).toBeGreaterThanOrEqual(2);
    expectWinnable(def, ['normal']);
  },
  60_000,
);
