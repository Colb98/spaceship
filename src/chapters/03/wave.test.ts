import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { wave } from './wave';

// One file per mission, because files run in parallel.
it('the bot can win 3-4', () => {
  expectWinnable(wave);
}, 60_000);
