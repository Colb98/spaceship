import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { bombers } from './bombers';

// One file per mission, because files run in parallel.
it('the bot can win 3-2', () => {
  expectWinnable(bombers);
}, 60_000);
