import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { mothership } from './mothership';

// One file per mission, because files run in parallel.
it('the bot can win 6-1', () => {
  expectWinnable(mothership);
}, 60_000);
