import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { nests } from './nests';

// One file per mission, because files run in parallel.
it('the bot can win 4-1', () => {
  expectWinnable(nests);
}, 60_000);
