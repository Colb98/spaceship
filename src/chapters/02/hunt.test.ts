import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { hunt } from './hunt';

// One file per mission, because files run in parallel.
it('the bot can win 2-3', () => {
  expectWinnable(hunt);
}, 60_000);
