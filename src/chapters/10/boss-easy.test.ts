import { expect, it } from 'vitest';

import { expectWinnable } from '../playtest';
import { eclipse } from './eclipse';

it('the bot can beat Eclipse on easy', () => {
  const reports = expectWinnable(eclipse, ['easy']);
  expect(reports.filter(({ status }) => status === 'won').length).toBeGreaterThanOrEqual(2);
}, 60_000);
