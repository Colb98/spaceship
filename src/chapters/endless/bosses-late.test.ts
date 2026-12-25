import { expect, it } from 'vitest';

import { BOSSES } from '@/gameplay/endless/waves';

import { canBeat } from './testBoss';

// Split over two files, because files run in parallel.
it.each(BOSSES.slice(4))(
  'the bot can beat the %s of the endless mode, however it is changed',
  (kind) => {
    expect(canBeat(kind, ['armoured'])).toBe(true);
    expect(canBeat(kind, ['torn'])).toBe(true);
    expect(canBeat(kind, kind === 'tempestTwins' ? ['escorted'] : ['swift', 'escorted'])).toBe(
      true,
    );
  },
  60_000,
);
