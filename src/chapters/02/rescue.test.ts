import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { rescue } from './rescue';

// One file per mission, because files run in parallel.
it('the bot can win 2-2', () => {
  expectWinnable(rescue);
}, 60_000);
