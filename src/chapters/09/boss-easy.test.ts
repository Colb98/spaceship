import { expect, it } from 'vitest';

import { expectWinnable } from '../playtest';
import { bastion } from './bastion';
import { chapter9Loadout } from './equipment';

it('the bot can beat the Bastion on easy', () => {
  const reports = expectWinnable(bastion, ['easy'], chapter9Loadout());
  expect(reports.filter(({ status }) => status === 'won').length).toBeGreaterThanOrEqual(2);
}, 60_000);
