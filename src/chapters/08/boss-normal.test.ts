import { it } from 'vitest';

import { expectWinnable } from '../playtest';
import { weaver } from './weaver';
import { chapter8Loadout } from './equipment';

it('the bot can beat the Riftweaver on normal', () => {
  expectWinnable(weaver, ['normal'], chapter8Loadout());
}, 60_000);
