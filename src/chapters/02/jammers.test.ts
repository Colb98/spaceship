import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { jammers } from './jammers';

// One file per mission, because files run in parallel.
it('the bot can win 2-4', () => {
  expectWinnable(jammers);
}, 60_000);
