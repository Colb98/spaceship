import { expect, it } from 'vitest';

import { playRun } from './playRun';

it('the bot gets past the first boss, and no wave goes on for ever', () => {
  const reports = ['a', 'b', 'c'].map((seed) => playRun(seed, 'easy', 7, 30));
  if (import.meta.env.VITE_BOT_LOG) console.warn('endless', reports);
  expect(reports.filter(({ waves }) => waves >= 5).length).toBeGreaterThanOrEqual(2);
  for (const { end, pace } of reports) {
    expect(end === 'limit' || end.startsWith('lost')).toBe(true);
    for (const seconds of pace) expect(seconds).toBeLessThan(900);
  }
}, 60_000);
