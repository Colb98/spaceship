import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { station } from './station';

// One file per mission, because files run in parallel.
it('the bot can win 6-4', () => {
  expectWinnable(station);
}, 60_000);
