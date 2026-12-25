import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { bastion } from './bastion';
import { chapter9Loadout } from './equipment';

it('the bot can beat the Bastion on normal', () => {
  expectWinnable(bastion, ['normal'], chapter9Loadout());
}, 60_000);
