import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { CHAPTER_1 } from './missions';

// The missions of a chapter are split over several files, because files run in parallel.
it.each(CHAPTER_1.slice(0, 2).map((def) => [def.id, def] as const))(
  'the bot can win %s',
  (_id, def) => {
    expectWinnable(def);
  },
  60_000,
);
