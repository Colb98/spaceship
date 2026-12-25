import { describe, expect, it } from 'vitest';

import { EndlessRun } from '@/gameplay/endless/EndlessRun';

import { isEndlessOpen, settleEndless } from './endless';
import { createSave, exportSave, importSave } from './save';

/** Export code of a save that a version of the game wrote before there was an endless mode. */
function oldCode(endlessBest: number): string {
  const old: Record<string, unknown> = {
    ...createSave('normal'),
    version: 1,
    stars: { '1-1': 3 },
    endlessBest,
  };
  delete old.endless;
  return exportSave(old as unknown as Parameters<typeof exportSave>[0]);
}

describe('endless mode in the campaign', () => {
  it('opens when Eclipse has fallen, not before', () => {
    const save = createSave();
    expect(isEndlessOpen(save)).toBe(false);
    save.stars['10-4'] = 3;
    expect(isEndlessOpen(save)).toBe(false);
    save.stars['10-5'] = 1;
    expect(isEndlessOpen(save)).toBe(true);
  });

  it('books a run: pay, records and the last result', () => {
    const save = createSave();
    const run = new EndlessRun('book');
    for (let i = 0; i < 7; i++) run.finishWave(true);
    run.scrap = 40;
    run.seconds = 500;
    const outcome = settleEndless(save, run, { scrap: 5, seconds: 60 });
    expect(outcome.isBestScore && outcome.isBestWave).toBe(true);
    expect(outcome.seconds).toBe(560);
    expect(save.hangar.scrap).toBe(45 + run.reward);
    expect(save.endless).toMatchObject({ bestWave: 7, bestScore: run.score, runs: 1 });

    const worse = new EndlessRun('worse');
    worse.finishWave(false);
    const second = settleEndless(save, worse, { scrap: 0, seconds: 10 });
    expect(second.isBestScore || second.isBestWave).toBe(false);
    expect(save.endless).toMatchObject({ bestWave: 7, bestScore: run.score, runs: 2 });
    expect(save.endless.lastWave).toBe(1);
  });

  it('takes over saves of the time before, with their best wave', () => {
    const save = importSave(oldCode(12));
    expect(save?.version).toBe(2);
    expect(save?.stars).toEqual({ '1-1': 3 });
    expect(save?.endless).toEqual({ ...createSave().endless, bestWave: 12 });
    expect(save && 'endlessBest' in save).toBe(false);
  });
});
