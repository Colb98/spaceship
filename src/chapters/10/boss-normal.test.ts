import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { eclipse } from './eclipse';

it('the bot can beat Eclipse on normal', () => {
  expectWinnable(eclipse, ['normal']);
}, 60_000);
