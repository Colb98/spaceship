import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { samples } from './samples';

// One file per mission, because files run in parallel.
it('the bot can win 4-2', () => {
  expectWinnable(samples);
}, 60_000);
