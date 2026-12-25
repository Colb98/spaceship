import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { infection } from './infection';

// One file per mission, because files run in parallel.
it('the bot can win 4-3', () => {
  expectWinnable(infection);
}, 60_000);
