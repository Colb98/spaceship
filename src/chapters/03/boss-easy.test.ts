import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { boss } from './boss';

it('the bot can beat the Forge Titan on easy', () => {
  expectWinnable(boss, ['easy']);
}, 60_000);
