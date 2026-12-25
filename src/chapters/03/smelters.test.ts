import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { smelters } from './smelters';

// One file per mission, because files run in parallel.
it('the bot can win 3-3', () => {
  expectWinnable(smelters);
}, 60_000);
