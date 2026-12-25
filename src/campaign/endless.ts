import type { EndlessRun } from '@/gameplay/endless/EndlessRun';

import { CHAPTER_COUNT, isChapterFinished } from './campaign';
import type { SaveData } from './save';

/** The endless mode opens when Eclipse has fallen. */
export function isEndlessOpen(save: SaveData): boolean {
  return isChapterFinished(save, CHAPTER_COUNT);
}

export interface EndlessOutcome {
  score: number;
  waves: number;
  kills: number;
  seconds: number;
  /** Paid into the hangar: what was picked up, and a share of the score. */
  scrap: number;
  isBestScore: boolean;
  isBestWave: boolean;
}

/**
 * Books a run that is over. `scrap` and `seconds` are those of the last star system, which the
 * run itself has not counted yet.
 */
export function settleEndless(
  save: SaveData,
  run: EndlessRun,
  { scrap, seconds }: { scrap: number; seconds: number },
): EndlessOutcome {
  const { endless } = save;
  const outcome: EndlessOutcome = {
    score: run.score,
    waves: run.wave,
    kills: run.kills,
    seconds: run.seconds + seconds,
    scrap: run.scrap + scrap + run.reward,
    isBestScore: run.score > endless.bestScore,
    isBestWave: run.wave > endless.bestWave,
  };
  save.hangar.scrap += outcome.scrap;
  endless.runs++;
  endless.lastScore = run.score;
  endless.lastWave = run.wave;
  endless.bestScore = Math.max(endless.bestScore, run.score);
  endless.bestWave = Math.max(endless.bestWave, run.wave);
  return outcome;
}
