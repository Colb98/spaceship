import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { swarm } from './swarm';

// One file per mission, because files run in parallel.
it('the bot can win 6-3', () => {
  expectWinnable(swarm);
}, 60_000);
