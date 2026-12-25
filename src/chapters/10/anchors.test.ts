import { expect, it } from 'vitest';

import { expectWinnable } from '../playtest';
import { anchors } from './anchors';

// The missions of a chapter are split over several files, because files run in parallel.
it('the bot can break the three anchors', () => {
  const reports = expectWinnable(anchors, ['easy']);
  expect(reports.filter(({ status }) => status === 'won').length).toBeGreaterThanOrEqual(2);
  expectWinnable(anchors, ['normal']);
}, 60_000);
