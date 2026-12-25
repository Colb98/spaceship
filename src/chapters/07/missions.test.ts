import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { CHAPTER_7 } from './missions';

it.each(CHAPTER_7.filter(({ kind }) => kind !== 'boss').map((def) => [def.id, def] as const))(
  'the bot can win %s',
  (_id, def) => {
    expectWinnable(def);
  },
  60_000,
);
