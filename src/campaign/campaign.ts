import { CHAPTER_1 } from '@/chapters/01/missions';
import { CHAPTER_2 } from '@/chapters/02/missions';
import { CHAPTER_3 } from '@/chapters/03/missions';
import { CHAPTER_4 } from '@/chapters/04/missions';
import { CHAPTER_5 } from '@/chapters/05/missions';
import { CHAPTER_6 } from '@/chapters/06/missions';
import { CHAPTER_7 } from '@/chapters/07/missions';
import { CHAPTER_8 } from '@/chapters/08/missions';
import { CHAPTER_9 } from '@/chapters/09/missions';
import { CHAPTER_10 } from '@/chapters/10/missions';
import type { Mission, MissionDef } from '@/gameplay/Mission';
import { CHAPTER_UNLOCKS, levelCap } from '@/gameplay/progression';

import type { SaveData } from './save';

/** Missions by chapter, in order. */
export const CHAPTERS: Readonly<Record<number, readonly MissionDef[]>> = {
  1: CHAPTER_1,
  2: CHAPTER_2,
  3: CHAPTER_3,
  4: CHAPTER_4,
  5: CHAPTER_5,
  6: CHAPTER_6,
  7: CHAPTER_7,
  8: CHAPTER_8,
  9: CHAPTER_9,
  10: CHAPTER_10,
};

export const CHAPTER_COUNT = 10;
export const MISSIONS_PER_CHAPTER = 5;

export function findMission(id: string): MissionDef | null {
  for (const missions of Object.values(CHAPTERS)) {
    const mission = missions.find((def) => def.id === id);
    if (mission) return mission;
  }
  return null;
}

export function isFinished(save: SaveData, id: string): boolean {
  return (save.stars[id] ?? 0) > 0;
}

export function isChapterFinished(save: SaveData, chapter: number): boolean {
  return isFinished(save, `${String(chapter)}-${String(MISSIONS_PER_CHAPTER)}`);
}

/** A mission opens when the one before it is finished; a chapter with the boss before it. */
export function isUnlocked(save: SaveData, id: string): boolean {
  const [chapter = 1, number = 1] = id.split('-').map(Number);
  if (number > 1) return isFinished(save, `${String(chapter)}-${String(number - 1)}`);
  return chapter === 1 || isChapterFinished(save, chapter - 1);
}

export function finishedChapters(save: SaveData): number {
  let count = 0;
  while (count < CHAPTER_COUNT && isChapterFinished(save, count + 1)) count++;
  return count;
}

export function upgradeCap(save: SaveData): number {
  return levelCap(finishedChapters(save));
}

export interface MissionOutcome {
  isWon: boolean;
  stars: number;
  /** Faster than ever before. A first win has nothing to beat. */
  isBestTime: boolean;
  /** Pay for the mission, zero after a loss. */
  reward: number;
  scrap: number;
  cores: number;
  unlocked: readonly string[];
}

/** Books the result of a mission. Collected scrap stays with the player even after a loss. */
export function settle(save: SaveData, mission: Mission): MissionOutcome {
  const { def, player } = mission;
  const isWon = mission.status === 'won';
  const { stars } = mission;
  const isFirstWin = isWon && !isFinished(save, def.id);
  // Repeating a mission pays a third, so nobody has to grind and nobody can.
  const reward = isWon ? Math.round(isFirstWin ? def.reward : def.reward / 3) : 0;
  const cores = isFirstWin || def.kind !== 'boss' ? player.cores : 0;
  save.hangar.scrap += player.scrap + reward;
  save.hangar.cores += cores;
  let unlocked: readonly string[] = [];
  let isBestTime = false;
  if (isWon) {
    save.stars[def.id] = Math.max(save.stars[def.id] ?? 0, stars);
    const seconds = mission.world.time;
    const best = save.times[def.id];
    isBestTime = best !== undefined && seconds < best;
    if (best === undefined || isBestTime) save.times[def.id] = seconds;
    if (def.kind === 'boss' && isFirstWin) unlocked = CHAPTER_UNLOCKS[def.chapter] ?? [];
  }
  return { isWon, stars, isBestTime, reward, scrap: player.scrap, cores, unlocked };
}
