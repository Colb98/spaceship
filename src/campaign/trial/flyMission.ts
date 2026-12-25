import { STEP_SECONDS } from '@/core/FixedLoop';
import { createMissionWorld } from '@/game/missionWorld';
import { Autopilot } from '@/gameplay/bot/Autopilot';
import type { Difficulty } from '@/gameplay/CombatDirector';
import type { Mission, MissionDef } from '@/gameplay/Mission';
import type { PlayerLoadout } from '@/gameplay/PlayerShip';
import type { Threat } from '@/gameplay/World';

/** Nobody plays one mission for longer than this. The bot is stuck then. */
const LIMIT_SECONDS = 14 * 60;

export interface FlightPlan {
  loadout: PlayerLoadout;
  difficulty: Difficulty;
  seed: string;
  /** Of the autopilot, 0 to 1. */
  skill?: number;
  /** Instead of the numbers in `src/chapters/threat.ts`. */
  threat?: Threat;
}

export interface FlightLog {
  mission: Mission;
  isWon: boolean;
  /** Why it was lost, `stuck` when the time of the bot ran out. */
  reason: string;
  /** The task that was open when it was lost. */
  during: string;
  seconds: number;
  /** Damage taken before shield and difficulty, by source. */
  damage: Readonly<Record<string, number>>;
  /** Worst condition of the hull, 1 is untouched and 0 is lost. */
  lowestHull: number;
}

/** Lets the bot fly one attempt at a mission. */
export function flyMission(
  def: MissionDef,
  { loadout, difficulty, seed, skill, threat }: FlightPlan,
): FlightLog {
  const { world, player, mission } = createMissionWorld(def, loadout, difficulty, seed, threat);
  const pilot = new Autopilot(mission, skill);
  const damage: Record<string, number> = {};
  let lowestHull = 1;
  let during = '';
  world.events.on('hit', ({ targetId, damage: kind, severity }) => {
    if (targetId === player.id) damage[kind] = (damage[kind] ?? 0) + severity * 90;
  });
  while (mission.status === 'running' && world.time < LIMIT_SECONDS) {
    world.step(pilot.read(STEP_SECONDS));
    during = mission.objective?.title.en ?? during;
    mission.step(STEP_SECONDS);
    lowestHull = Math.min(lowestHull, player.parts.conditionOf('hull'));
  }
  return {
    mission,
    isWon: mission.status === 'won',
    reason: mission.lossReason?.en ?? (mission.status === 'won' ? '' : 'stuck'),
    during,
    seconds: world.time,
    damage,
    lowestHull,
  };
}
