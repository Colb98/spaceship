import { STEP_SECONDS } from '@/core/FixedLoop';
import { createMissionWorld } from '@/game/missionWorld';
import { Autopilot } from '@/gameplay/bot/Autopilot';
import type { MissionDef } from '@/gameplay/Mission';
import { BASE_LOADOUT } from '@/gameplay/PlayerShip';

/** 90 toughness of a wing times the 26% that make it scratched. */
const HEAVY = 18.2;
/** A mission that is not over by then has shown all it has. */
const LIMIT_SECONDS = 360;

/** Heavy hits on the player that no red shape announced, by kind of damage. Should be none. */
export function findSurprises(def: MissionDef): string[] {
  const { world, player, mission } = createMissionWorld(def, BASE_LOADOUT, 'normal', 'fair');
  const pilot = new Autopilot(mission);
  let landedAt = -1;
  const surprises: string[] = [];
  world.events.on('telegraphEnded', ({ wasCancelled }) => {
    if (!wasCancelled) landedAt = world.time;
  });
  world.events.on('hit', ({ targetId, damage, severity }) => {
    if (targetId !== player.id || damage === 'collision') return;
    if (severity * 90 >= HEAVY && landedAt !== world.time) surprises.push(damage);
  });
  while (mission.status === 'running' && world.time < LIMIT_SECONDS) {
    world.step(pilot.read(STEP_SECONDS));
    mission.step(STEP_SECONDS);
  }
  return surprises;
}
