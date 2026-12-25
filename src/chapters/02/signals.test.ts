import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { signals } from './signals';

// One file per mission, because files run in parallel.
it('the bot can win 2-1', () => {
  expectWinnable(signals);
}, 60_000);
