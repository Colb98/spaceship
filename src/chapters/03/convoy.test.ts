import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { convoy } from './convoy';

// One file per mission, because files run in parallel.
it('the bot can win 3-1', () => {
  expectWinnable(convoy);
}, 60_000);
