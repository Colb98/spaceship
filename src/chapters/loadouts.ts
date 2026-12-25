import type { PlayerLoadout } from '@/gameplay/PlayerShip';
import { buildLoadout, createHangar, UPGRADE_IDS } from '@/gameplay/progression';
import type { Hangar } from '@/gameplay/progression';

/** Aim assist cone at the middle of its slider, as in the game. */
export const DEFAULT_AIM_ASSIST = 0.022;

/** Level of the ship parts a player who buys something now and then has in each chapter. */
export const PART_LEVELS: readonly number[] = [1, 2, 2, 3, 3, 3, 4, 4, 4, 5];

/** The ship a normal player flies in a chapter: no early riches, no pointless poverty. */
export function loadoutOfChapter(chapter: number): PlayerLoadout {
  const hangar: Hangar = createHangar();
  const level = PART_LEVELS[chapter - 1] ?? 1;
  for (const id of UPGRADE_IDS) hangar.upgrades[id] = level;
  if (chapter > 1) hangar.abilities = ['emp', 'shieldBurst'];
  return buildLoadout(hangar, DEFAULT_AIM_ASSIST);
}
