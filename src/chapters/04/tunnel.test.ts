import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { tunnel } from './tunnel';

// One file per mission, because files run in parallel.
it('the bot can win 4-4', () => {
  expectWinnable(tunnel);
}, 60_000);
