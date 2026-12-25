import { describe, expect, it } from 'vitest';

import { findMission } from '@/campaign/campaign';
import { typicalHangar } from '@/campaign/trial/hangars';
import { createPilotCommand } from '@/contracts/command';
import type { PilotCommand } from '@/contracts/command';
import { STEP_SECONDS } from '@/core/FixedLoop';
import { Autopilot } from '@/gameplay/bot/Autopilot';
import type { Mission } from '@/gameplay/Mission';
import { buildLoadout } from '@/gameplay/progression';

import { Coach } from './Coach';
import { createMissionWorld } from './missionWorld';

function start(id: string): Mission {
  const def = findMission(id);
  if (!def) throw new Error(`${id} is missing`);
  return createMissionWorld(def, buildLoadout(typicalHangar(id), 1), 'normal').mission;
}

/** Runs the mission and notes every line of the coach. */
function run(
  mission: Mission,
  coach: Coach,
  seconds: number,
  pilot: () => Readonly<PilotCommand>,
): string[] {
  const lines: string[] = [];
  for (let t = 0; t < seconds && mission.status === 'running'; t += STEP_SECONDS) {
    const command = pilot();
    coach.watch(command);
    mission.world.step(command);
    mission.step(STEP_SECONDS);
    coach.update(STEP_SECONDS);
    if (coach.line && coach.line.en !== lines.at(-1)) lines.push(coach.line.en);
  }
  return lines;
}

describe('coach', () => {
  it('starts with steering, and goes on when the pilot has understood', () => {
    const mission = start('1-1');
    const taught = new Set<string>();
    const coach = new Coach(mission, taught);
    const command = createPilotCommand();
    let clock = 0;
    const lines = run(mission, coach, 14, () => {
      clock += STEP_SECONDS;
      command.aimYaw = clock > 4 && clock < 5 ? 0.02 : 0;
      command.throttle = clock > 9 && clock < 10 ? 1 : 0;
      return command;
    });
    expect(lines[0]).toContain('{aim}');
    expect(lines[1]).toContain('{throttle}');
    expect(taught.has('aim') && taught.has('throttle')).toBe(true);
  });

  it('never says anything twice, not even in the next flight', () => {
    const taught = new Set<string>();
    const all: string[] = [];
    for (const id of ['1-1', '1-3', '1-4']) {
      const mission = start(id);
      const bot = new Autopilot(mission);
      all.push(...run(mission, new Coach(mission, taught), 240, () => bot.read(STEP_SECONDS)));
    }
    expect(all.length).toBeGreaterThan(3);
    // A line that an urgent one pushed aside may come back: that is the only repetition.
    expect(all.length - new Set(all).size).toBeLessThanOrEqual(1);
  });

  it('names the parts to shoot at to whoever fires at armour, once for each kind of enemy', () => {
    const mission = start('1-4');
    const { world, player } = mission;
    const taught = new Set<string>(['telegraph', 'repairKit', 'aim', 'throttle']);
    const coach = new Coach(mission, taught);
    const idle = createPilotCommand();
    const fireAtHull = (): string[] =>
      run(mission, coach, 6, () => {
        const frigate = world.entities.find(({ kind }) => kind === 'alien_frigate');
        const [at, up] = [player.position.clone(), player.position.clone()];
        if (frigate) world.damageEntity(frigate, 'hull', 1, 'kinetic', at, up, up, player.id);
        return idle;
      });
    expect(fireAtHull().join()).toMatch(/gold brackets: Turret \d/);
    expect(taught.has('armour-alien_frigate')).toBe(false);
    fireAtHull();
    expect(taught.has('armour-alien_frigate')).toBe(true);
    expect(fireAtHull().join()).not.toContain('gold brackets');
  });

  it('says nothing about controls the pilot uses already, and nothing at all when switched off', () => {
    const mission = start('1-1');
    const coach = new Coach(mission, new Set());
    const busy = { ...createPilotCommand(), aimYaw: 0.02, throttle: 1, boost: true, dodge: true };
    const lines = run(mission, coach, 8, () => busy);
    expect(lines.join()).not.toMatch(/\{(aim|throttle|boost|dodge)\}/);

    const quiet = new Coach(start('1-1'), new Set());
    quiet.isEnabled = false;
    quiet.update(5);
    expect(quiet.line).toBeNull();
  });
});
