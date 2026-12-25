import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Bomber } from '@/gameplay/enemies/Bomber';
import { COOLERS, Smelter, STRUTS, Sunshade } from '@/gameplay/enemies/Smelter';
import type { Mission, MissionDef } from '@/gameplay/Mission';
import type { Script } from '@/gameplay/Script';

import { rubble, shadeOver } from './places';
import { startStorms } from './storms';
import { t } from './text';

const FIRST = new Vector3(-250, 40, -350);
const SECOND = new Vector3(-1250, -120, 1150);
const LAST = new Vector3(950, 160, 1700);
const START = new Vector3(0, 0, -2300);
const DOCK = new Vector3(850, 60, -900);
/** Cover within reach of each smelter, none of it over a smelter itself. */
const COVER = [
  shadeOver(new Vector3(250, 20, -850), 170),
  shadeOver(new Vector3(-1000, -80, 450), 180),
  shadeOver(new Vector3(-600, 100, 1650), 170),
  shadeOver(new Vector3(500, 60, 900), 190),
  shadeOver(new Vector3(1650, 60, 1250), 200),
];

/** Takes the radiators off a smelter; then the sun or the guns do the rest. */
function* shutDown(m: Mission, smelter: Smelter): Script {
  m.goal(
    t('Phá bốn giàn tản nhiệt', 'Destroy the four radiators'),
    t(
      'Không tản được nhiệt, lò sẽ nổ khi bão tới',
      'Without them the next storm blows up the furnace',
    ),
    () => smelter.parts.countBroken(COOLERS) / COOLERS.length,
  );
  yield () => smelter.isOverheating || !smelter.isAlive;
  if (!smelter.isAlive) return;
  m.goal(
    t('Lò đang quá nhiệt', 'The furnace is overheating'),
    t(
      'Bắn vào lò, hoặc nấp đi và để mặt trời làm nốt',
      'Shoot the furnace, or hide and let the sun finish it',
    ),
    () => 1 - smelter.parts.conditionOf('furnace'),
  );
  yield () => !smelter.isAlive;
}

/** 3-3: the storm as a weapon. */
export const smelters: MissionDef = {
  id: '3-3',
  chapter: 3,
  kind: 'sabotage',
  title: t('Phá lò luyện', 'Break the smelters'),
  briefing: t(
    'Ba lò luyện đúc giáp cho Forge Titan. Vỏ chúng không gì xuyên nổi, nhưng chúng sống nhờ các giàn tản nhiệt. Bắn rụng cả bốn giàn, rồi nấp đi: đợt bão kế tiếp sẽ nung nổ lò thay bạn.',
    'Three smelters cast the armour of the Forge Titan. Nothing gets through their shells, but they live off their radiators. Shoot off all four, then take cover: the next storm will blow the furnace for you.',
  ),
  goal: t('Phá ba lò luyện', 'Destroy three smelters'),
  threats: ['alien_smelter', 'alien_sunshade', 'alien_drone', 'alien_bomber', 'alien_interceptor'],
  extras: ['slag_ball'],
  bonus: t('Để mặt trời nung nổ ít nhất hai lò', 'Let the sun finish at least two smelters'),
  reward: 270,
  start: { position: START, yaw: 0 },
  stations: [{ id: 'repair', service: 'repair', position: DOCK, yaw: -2.2 }],
  clearings: [
    { position: START, radius: 420 },
    ...[FIRST, SECOND, LAST].map((position) => ({ position, radius: 480 })),
  ],
  landmarks: [
    ...COVER,
    ...rubble('smelters', new Vector3(-100, 0, 600), 1700, 70, [
      ...COVER,
      { position: START, radius: 300 },
      { position: DOCK, radius: 420 },
      ...[FIRST, SECOND].map((position) => ({ position, radius: 240 })),
      { position: LAST, radius: 520 },
    ]),
  ],
  *script(m) {
    const { world } = m;
    let burntOut = 0;
    const settle = (smelter: Smelter): void => {
      if (smelter.wasBurntOut) burntOut++;
      if (burntOut >= 2) m.bonusDone = true;
    };
    const first = world.spawn(new Smelter(FIRST));
    startStorms(m, { first: 38, calm: 26, warning: 11, burn: 7 });
    yield 1;
    m.mark(first, 'elite', t('Lò luyện', 'Smelter'));
    m.say(
      'engineer',
      t(
        'Vỏ lò dày cả mét, đừng phí đạn. Nhắm vào bốn giàn tản nhiệt quanh thân nó.',
        'That shell is a metre thick, do not waste your shots. Aim for the four radiators around it.',
      ),
      8,
    );
    m.drones(6, FIRST.add(new Vector3(300, 160, 300)));
    yield shutDown(m, first);
    settle(first);
    m.say(
      'scientist',
      t(
        'Nổ rồi! Mặt trời là khẩu pháo lớn nhất ở đây.',
        'There it goes! The sun is the biggest gun around here.',
      ),
    );
    yield 4;

    const second = world.spawn(new Smelter(SECOND));
    m.mark(second, 'elite', t('Lò luyện', 'Smelter'));
    m.drones(6, SECOND.add(new Vector3(-200, 250, 500)));
    let hasCalled = false;
    m.watch(() => {
      if (hasCalled || !second.isOverheating || !second.isAlive) return;
      hasCalled = true;
      m.interceptors(1, SECOND.add(new Vector3(500, 300, 900)));
    });
    yield shutDown(m, second);
    settle(second);
    yield 4;

    // The turn: the last one sits behind a sail, where no storm can reach it.
    const last = new Smelter(LAST);
    for (const id of COOLERS) last.parts.setArmour(id, 1);
    world.spawn(last);
    const shade = world.spawn(new Sunshade(world, LAST));
    m.mark(last, 'elite', t('Lò luyện', 'Smelter'));
    m.mark(shade, 'elite', t('Buồm che nắng', 'Sunshade'));
    m.goal(
      t('Hạ tấm buồm che nắng', 'Bring down the sunshade'),
      t('Bắn gãy bốn thanh chống ở mặt tối', 'Break the four struts on its dark side'),
      () => shade.parts.countBroken(STRUTS) / STRUTS.length,
    );
    m.say(
      'scout',
      t(
        'Chúng học nhanh đấy: một tấm buồm khổng lồ đang che nắng cho lò cuối. Bắn gãy các thanh chống!',
        'They learn fast: a giant sail keeps the sun off the last one. Break the struts that hold it!',
      ),
      8,
    );
    const bombers = m.squad(2, () => new Bomber(), LAST.add(new Vector3(400, 300, 1100)));
    yield () => !shade.isAlive;
    for (const id of COOLERS) last.parts.setArmour(id, 0);
    m.say(
      'engineer',
      t(
        'Buồm rách rồi! Giàn tản nhiệt của nó bắt đầu đỏ lên.',
        'The sail is torn! Its radiators are glowing already.',
      ),
    );
    yield shutDown(m, last);
    settle(last);
    yield m.gone(bombers);
    m.say(
      'commander',
      t(
        'Cả ba lò đã tắt. Forge Titan sẽ phải ra trận với bộ giáp vá víu.',
        'All three furnaces are cold. The Forge Titan will have to fight in patched armour.',
      ),
    );
    yield 4;
  },
};
