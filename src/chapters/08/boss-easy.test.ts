import { expect, it } from 'vitest';

import { expectWinnable } from '../playtest';
import { weaver } from './weaver';
import { chapter8Loadout } from './equipment';

it('the bot can beat the Riftweaver on easy', () => {
  const reports = expectWinnable(weaver, ['easy'], chapter8Loadout());
  expect(reports.filter(({ status }) => status === 'won').length).toBeGreaterThanOrEqual(2);
}, 60_000);
