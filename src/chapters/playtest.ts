import { expect } from 'vitest';

import { MIN_TELEGRAPH_SECONDS } from '@/contracts/telegraph';
import { STEP_SECONDS } from '@/core/FixedLoop';
import { Autopilot } from '@/gameplay/bot/Autopilot';
import type { Difficulty } from '@/gameplay/CombatDirector';
import type { MissionDef } from '@/gameplay/Mission';
import type { PlayerLoadout } from '@/gameplay/PlayerShip';
import { buildLoadout, createHangar, UPGRADE_IDS } from '@/gameplay/progression';
import type { Hangar } from '@/gameplay/progression';
import { createMissionWorld } from '@/game/missionWorld';

/** Level of the ship parts a player who buys something now and then has in each chapter. */
const PART_LEVELS = [1, 2, 2, 3, 3, 3, 4, 4, 4, 5];

/** The ship a normal player flies in a chapter: no early riches, no pointless poverty. */
export function loadoutOfChapter(chapter: number): PlayerLoadout {
  const hangar: Hangar = createHangar();
  const level = PART_LEVELS[chapter - 1] ?? 1;
  for (const id of UPGRADE_IDS) hangar.upgrades[id] = level;
  if (chapter > 1) hangar.abilities = ['emp', 'shieldBurst'];
  return buildLoadout(hangar, 0.022);
}

export interface Report {
  status: string;
  reason: string;
  minutes: number;
  kills: number;
  stars: number;
  damageStates: number;
  /** Damage taken by the player, by source. */
  sources: string;
  /** What was still alive at the end. */
  left: string;
}

/** Lets the bot play one mission and reports how it went. */
export function play(
  def: MissionDef,
  seed: string,
  difficulty: Difficulty,
  limitMinutes = 14,
  loadout: PlayerLoadout = loadoutOfChapter(def.chapter),
): Report {
  const { world, player, mission } = createMissionWorld(def, loadout, difficulty, seed);
  const pilot = new Autopilot(mission);
  let damageStates = 0;
  const sources: Record<string, number> = {};
  world.events.on('hit', ({ targetId, damage, severity }) => {
    if (targetId !== player.id) return;
    sources[damage] = Math.round((sources[damage] ?? 0) + severity * 90);
  });
  world.events.on('partChanged', ({ entityId, previous, state }) => {
    if (entityId === player.id && state > previous) damageStates++;
  });
  world.events.on('telegraphStarted', ({ telegraph }) => {
    expect(telegraph.landsAt - telegraph.startsAt).toBeGreaterThanOrEqual(MIN_TELEGRAPH_SECONDS);
  });
  const limit = limitMinutes * 60;
  while (mission.status === 'running' && world.time < limit) {
    world.step(pilot.read(STEP_SECONDS));
    mission.step(STEP_SECONDS);
    expect(Number.isFinite(player.position.x + player.velocity.x)).toBe(true);
  }
  return {
    status: mission.status,
    reason: mission.lossReason?.en ?? '',
    minutes: Math.round((world.time / 60) * 10) / 10,
    kills: mission.kills,
    stars: mission.stars,
    damageStates,
    sources: JSON.stringify(sources).replace(/[{}"]/g, ''),
    left: world.entities
      .filter(({ faction }) => faction === 'alien')
      .map(
        ({ kind, position }) =>
          `${kind}@${String(Math.round(position.subtract(player.position).length()))}`,
      )
      .slice(0, 4)
      .join(' '),
  };
}

/**
 * The bot must win at least one of three attempts at each difficulty, with the ship that a player
 * has in that chapter unless another one is given. Returns the reports for further checks.
 */
export function expectWinnable(
  def: MissionDef,
  difficulties: readonly Difficulty[] = ['easy', 'normal'],
  loadout: PlayerLoadout = loadoutOfChapter(def.chapter),
): Report[] {
  const all: Report[] = [];
  for (const difficulty of difficulties) {
    const reports = ['a', 'b', 'c'].map((seed) => play(def, seed, difficulty, 14, loadout));
    if (import.meta.env.VITE_BOT_LOG) console.warn(def.id, difficulty, reports);
    expect(reports.some(({ status }) => status === 'won')).toBe(true);
    all.push(...reports);
  }
  return all;
}
