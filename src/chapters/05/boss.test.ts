import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { WARDEN } from './boss';

it('the bot can beat the Prism Warden', () => {
  expectWinnable(WARDEN);
}, 60_000);
