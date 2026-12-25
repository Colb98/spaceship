import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { CHAPTER_5 } from './missions';

it.each(CHAPTER_5.filter(({ kind }) => kind !== 'boss').map((def) => [def.id, def] as const))(
  'the bot can win %s',
  (_id, def) => {
    expectWinnable(def);
  },
  60_000,
);
