import { DEFAULT_AIM_ASSIST, loadoutOfChapter } from '@/chapters/loadouts';
import { threatOf } from '@/chapters/threat';
import type { Difficulty } from '@/gameplay/CombatDirector';
import { buildLoadout } from '@/gameplay/progression';
import type { Hangar } from '@/gameplay/progression';
import type { Threat } from '@/gameplay/World';

import { findMission } from '../campaign';
import { flyMission } from './flyMission';
import { typicalHangar } from './hangars';

export interface OddsJob {
  kind: 'odds';
  missionId: string;
  difficulty: Difficulty;
  seed: string;
  /** `typical` is a player who enjoys the workshop, `plain` the one of the tests. */
  ship?: 'typical' | 'plain';
  /** Changes of the typical ship. */
  hangar?: Partial<Hangar>;
  /** Instead of the numbers in `threat.ts`. */
  threat?: Partial<Threat>;
  skill?: number;
}

export interface Odds {
  isWon: boolean;
  seconds: number;
  stars: number;
  kills: number;
  scrap: number;
  cores: number;
  reason: string;
  during: string;
  damage: Readonly<Record<string, number>>;
  /** Worst condition of the hull during the mission, 1 is untouched. */
  closeness: number;
}

/** One attempt with the ship that a player has in that chapter. */
export function measureOdds(job: OddsJob): Odds {
  const { missionId, difficulty, seed, skill } = job;
  const def = findMission(missionId);
  if (!def) throw new Error(`No mission ${missionId}`);
  const loadout =
    job.ship === 'plain'
      ? loadoutOfChapter(def.chapter)
      : buildLoadout({ ...typicalHangar(missionId), ...job.hangar }, DEFAULT_AIM_ASSIST);
  const log = flyMission(def, {
    loadout,
    difficulty,
    seed,
    threat: { ...threatOf(missionId), ...job.threat },
    ...(skill !== undefined && { skill }),
  });
  const { stars, kills, player } = log.mission;
  return {
    isWon: log.isWon,
    seconds: log.seconds,
    stars,
    kills,
    scrap: player.scrap,
    cores: player.cores,
    reason: log.reason,
    during: log.during,
    damage: log.damage,
    closeness: log.lowestHull,
  };
}
