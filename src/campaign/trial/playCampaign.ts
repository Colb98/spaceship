import { DEFAULT_AIM_ASSIST } from '@/chapters/loadouts';
import type { Difficulty } from '@/gameplay/CombatDirector';
import { buildLoadout } from '@/gameplay/progression';

import { CHAPTERS, settle } from '../campaign';
import { createSave } from '../save';
import { flyMission } from './flyMission';
import { goShopping, meanLevel, TASTES } from './shopper';
import type { TasteId } from './shopper';

/** After that many losses in a row the bot is let through, so the rest can be measured. */
const MOST_ATTEMPTS = 12;

export interface CampaignJob {
  kind: 'campaign';
  difficulty: Difficulty;
  seed: string;
  taste?: TasteId;
  /** Play up to this chapter. */
  last?: number;
  skill?: number;
}

export interface MissionRecord {
  id: string;
  attempts: number;
  /** Beaten in the end, not waved through. */
  isBeaten: boolean;
  /** Of the winning attempt, and of all of them. */
  seconds: number;
  allSeconds: number;
  stars: number;
  losses: string[];
  /** Picked up in all attempts, and the pay for winning. */
  scrapFound: number;
  reward: number;
  cores: number;
  /** Mean level of the parts at the start, and money in hand after the last shopping. */
  level: number;
  scrapLeft: number;
  coresLeft: number;
  /** Bought after the mission. */
  bought: string[];
  spent: number;
}

/** Plays the campaign from an empty save, with visits to the workshop between the attempts. */
export function playCampaign(job: CampaignJob): MissionRecord[] {
  const save = createSave(job.difficulty);
  const taste = TASTES[job.taste ?? 'sensible'];
  const records: MissionRecord[] = [];
  for (const def of Object.values(CHAPTERS).flat()) {
    if (def.chapter > (job.last ?? 10)) break;
    const record: MissionRecord = {
      id: def.id,
      attempts: 0,
      isBeaten: false,
      seconds: 0,
      allSeconds: 0,
      stars: 0,
      losses: [],
      scrapFound: 0,
      reward: 0,
      cores: 0,
      level: meanLevel(save.hangar),
      scrapLeft: 0,
      coresLeft: 0,
      bought: [],
      spent: 0,
    };
    records.push(record);
    while (!record.isBeaten && record.attempts < MOST_ATTEMPTS) {
      record.attempts++;
      const { mission, isWon, seconds, reason, during } = flyMission(def, {
        loadout: buildLoadout(save.hangar, DEFAULT_AIM_ASSIST),
        difficulty: job.difficulty,
        seed: `${job.seed}/${def.id}/${String(record.attempts)}`,
        ...(job.skill !== undefined && { skill: job.skill }),
      });
      if (!isWon) mission.lose({ vi: reason, en: reason });
      const outcome = settle(save, mission);
      record.isBeaten = isWon;
      record.seconds = seconds;
      record.allSeconds += seconds;
      record.stars = outcome.stars;
      record.scrapFound += outcome.scrap;
      record.reward += outcome.reward;
      record.cores += outcome.cores;
      if (!isWon) record.losses.push(`${reason} (${during})`);
      for (const { id, price } of goShopping(save, taste)) {
        record.bought.push(id);
        record.spent += price.scrap;
      }
    }
    if (!record.isBeaten) save.stars[def.id] = 1;
    record.scrapLeft = save.hangar.scrap;
    record.coresLeft = save.hangar.cores;
  }
  return records;
}
