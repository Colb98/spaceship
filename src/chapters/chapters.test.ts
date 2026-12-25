import { describe, expect, it } from 'vitest';

import { MIN_TELEGRAPH_SECONDS } from '@/contracts/telegraph';
import { STEP_SECONDS } from '@/core/FixedLoop';
import { Autopilot } from '@/gameplay/bot/Autopilot';
import type { Difficulty } from '@/gameplay/CombatDirector';
import { Mission } from '@/gameplay/Mission';
import type { MissionDef } from '@/gameplay/Mission';
import { PlayerShip } from '@/gameplay/PlayerShip';
import { World } from '@/gameplay/World';

import { CHAPTER_1 } from './01/missions';

interface Report {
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

function play(def: MissionDef, seed: string, difficulty: Difficulty, limitMinutes = 14): Report {
  const world = new World(seed, difficulty);
  const player = world.spawnPlayer(new PlayerShip());
  const mission = new Mission(def, world, player);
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

describe('chapter 1', () => {
  it.each(CHAPTER_1.map((def) => [def.id, def] as const))(
    'the bot can win %s on easy and normal',
    (_id, def) => {
      for (const difficulty of ['easy', 'normal'] as const) {
        const reports = ['a', 'b', 'c'].map((seed) => play(def, seed, difficulty));
        if (import.meta.env.VITE_BOT_LOG) console.warn(def.id, difficulty, reports);
        expect(reports.some(({ status }) => status === 'won')).toBe(true);
      }
    },
    120_000,
  );
});
