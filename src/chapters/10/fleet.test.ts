import { expect, it } from 'vitest';

import { expectWinnable } from '../playtest';
import { fleet } from './fleet';

// The missions of a chapter are split over several files, because files run in parallel.
it('the bot can save the falling fleet', () => {
  const reports = expectWinnable(fleet, ['easy']);
  expect(reports.filter(({ status }) => status === 'won').length).toBeGreaterThanOrEqual(2);
  expectWinnable(fleet, ['normal']);
}, 60_000);
