import { describe, expect, it } from 'vitest';

import { findMission } from '@/campaign/campaign';
import { typicalHangar } from '@/campaign/trial/hangars';
import { createPilotCommand } from '@/contracts/command';
import { STEP_SECONDS } from '@/core/FixedLoop';
import type { Mission } from '@/gameplay/Mission';
import { buildLoadout } from '@/gameplay/progression';
import { Station } from '@/gameplay/Station';

import { KeyGuide } from './KeyGuide';
import { createMissionWorld } from './missionWorld';

function start(id: string): Mission {
  const def = findMission(id);
  if (!def) throw new Error(`${id} is missing`);
  return createMissionWorld(def, buildLoadout(typicalHangar(id), 0.022), 'normal').mission;
}

describe('list of keys', () => {
  it('shows what matters at the start of the first mission, and its own key last', () => {
    const keys = new KeyGuide(start('1-1')).read();
    expect(keys?.lines).toEqual([
      'firePrimary',
      'fireSecondary',
      'boost',
      'dodge',
      'throttle',
      'strafe',
      'roll',
      'ability1',
      'nextTarget',
      'lookBack',
      'keyList',
    ]);
  });

  it('is written anew only when the situation changes', () => {
    const mission = start('1-1');
    const guide = new KeyGuide(mission);
    const before = guide.read()?.lines;
    expect(guide.read()?.lines).toBe(before);
    mission.player.parts.damage('wingL', 60, true);
    expect(guide.read()?.lines[0]).toBe('repairKit');
    mission.player.repairKits = 0;
    expect(guide.read()?.lines).toEqual(before);
  });

  it('offers the dock beside a station, and the pulse where there is fog', () => {
    const mission = start('1-1');
    const guide = new KeyGuide(mission);
    const station = mission.world.entities.find((entity) => entity instanceof Station);
    mission.player.dockable = station ?? null;
    expect(guide.read()?.lines[0]).toBe('dock');
    expect(guide.read()?.lines).not.toContain('pulse');
    const foggy = start('2-1');
    // The fog rolls in with the first step of the script.
    foggy.step(STEP_SECONDS);
    expect(new KeyGuide(foggy).read()?.lines).toContain('pulse');
  });

  it('names what was used since the last picture, and forgets it again', () => {
    const guide = new KeyGuide(start('1-1'));
    const command = { ...createPilotCommand(), boost: true, roll: -1, strafe: 0.01 };
    guide.watch(command);
    guide.watch(createPilotCommand(), true);
    expect([...(guide.read()?.used ?? [])].sort()).toEqual(['boost', 'lookBack', 'roll']);
    expect(guide.read()?.used.size).toBe(0);
  });

  it('is not there when it is switched off', () => {
    const guide = new KeyGuide(start('1-1'));
    guide.isEnabled = false;
    expect(guide.read()).toBeNull();
  });
});
