import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { salvage } from './salvage';

// One file per mission, because files run in parallel.
it('the bot can win 6-2', () => {
  expectWinnable(salvage);
}, 60_000);
