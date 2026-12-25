import { createHangar, UPGRADE_IDS } from '@/gameplay/progression';
import type { Hangar } from '@/gameplay/progression';

type Levels = readonly [
  engine: number,
  wings: number,
  hull: number,
  cockpit: number,
  reactor: number,
];

/** Parts during chapter 1, mission by mission: they come one at a time. */
const FIRST_LEVELS: readonly Levels[] = [
  [1, 1, 1, 1, 1],
  [1, 1, 2, 1, 1],
  [1, 1, 2, 1, 2],
  [2, 2, 2, 1, 2],
  [2, 2, 2, 2, 2],
];

/** From chapter 2 on: what `campaign.mjs run` finds in the hangar when the chapter begins. */
const LATER: Readonly<Record<number, { levels: Levels } & Partial<Hangar>>> = {
  2: { levels: [2, 2, 2, 2, 2] },
  3: { levels: [2, 2, 3, 2, 3], primary: 'gatlingRail' },
  4: { levels: [3, 3, 3, 3, 3], primary: 'gatlingRail', ammo: 'thermal' },
  5: { levels: [3, 3, 4, 3, 4], primary: 'gatlingRail', ammo: 'thermal', hull: 'gunship' },
  6: { levels: [4, 4, 4, 3, 4], primary: 'beamLaser', ammo: 'thermal', hull: 'gunship' },
  7: { levels: [4, 4, 4, 4, 4], primary: 'beamLaser', ammo: 'thermal', hull: 'gunship' },
  8: { levels: [4, 4, 4, 4, 4], primary: 'beamLaser', ammo: 'thermal', hull: 'vanguard' },
  9: { levels: [4, 4, 4, 4, 4], primary: 'riftLance', ammo: 'thermal', hull: 'vanguard' },
  10: { levels: [4, 4, 5, 4, 5], primary: 'riftLance', ammo: 'thermal', hull: 'vanguard' },
};

/** The ship with which a player who enjoys the workshop comes to a mission. */
export function typicalHangar(missionId: string): Hangar {
  const [chapter = 1, number = 1] = missionId.split('-').map(Number);
  const hangar = createHangar();
  const { levels = FIRST_LEVELS[number - 1], ...changes } = LATER[chapter] ?? {};
  UPGRADE_IDS.forEach((id, i) => {
    hangar.upgrades[id] = levels?.[i] ?? 1;
  });
  if (chapter > 1) hangar.abilities = ['emp', 'shieldBurst'];
  return { ...hangar, ...changes };
}
