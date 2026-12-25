import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { TWINS } from './boss';

it('the bot can beat the Tempest Twins', () => {
  expectWinnable(TWINS);
}, 60_000);
