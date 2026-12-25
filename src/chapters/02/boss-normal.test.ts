import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { boss } from './boss';

it('the bot can beat the Leviathan on normal', () => {
  expectWinnable(boss, ['normal']);
}, 60_000);
