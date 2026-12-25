import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Text } from '@/contracts/text';
import { TempestPair } from '@/gameplay/enemies/TempestTwins';
import { Storm } from '@/gameplay/hazards/Storm';
import type { MissionDef } from '@/gameplay/Mission';

const t = (vi: string, en: string): Text => ({ vi, en });

const CLOUDS = [
  new Vector3(-900, 260, 200),
  new Vector3(850, 200, 350),
  new Vector3(50, 380, 1100),
  new Vector3(-150, -300, -800),
  new Vector3(1000, -180, -650),
  new Vector3(-1050, -160, -550),
];

/** 7-5: the Tempest Twins. */
export const TWINS: MissionDef = {
  id: '7-5',
  chapter: 7,
  kind: 'boss',
  title: t('Tempest Twins', 'The Tempest Twins'),
  briefing: t(
    'Gale và Surge dùng chung một tấm khiên và chuyền nó cho nhau. Chỉ chiếc không có khiên mới bị thương. Nếu một chiếc gục, chiếc kia sẽ hồi sinh nó sau mười giây. Bào mòn cả hai đều nhau, rồi hạ cả hai liền tay.',
    'Gale and Surge share one shield and pass it between them. Only the one without it can be hurt. If one falls, the other revives it after ten seconds. Wear both down evenly, then finish both in one go.',
  ),
  goal: t('Hạ cả hai trong vòng mười giây', 'Bring both down within ten seconds of each other'),
  threats: ['boss_tempest_gale', 'boss_tempest_surge'],
  bonus: t('Không để chiếc nào hồi sinh', 'Let neither of them come back'),
  reward: 690,
  start: { position: new Vector3(0, 80, -2300), yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: new Vector3(-1300, 60, -2900), yaw: 0.4 },
    { id: 'fuel', service: 'fuel', position: new Vector3(1300, -40, -2900), yaw: -0.4 },
  ],
  clearings: [
    { position: new Vector3(0, 80, -2300), radius: 450 },
    { position: Vector3.Zero(), radius: 2000 },
  ],
  *script(m) {
    const { world } = m;
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    m.mark(m.station('fuel'), 'station', t('Trạm nhiên liệu', 'Fuel station'));
    const storm = new Storm({ clouds: CLOUDS.map((at) => ({ at, radius: 170, gain: 0.012 })) });
    world.hazards.push(storm);
    const pair = new TempestPair(storm);
    pair.enter(world, [new Vector3(520, 160, 500), new Vector3(-520, 40, 500)]);
    const { gale, surge } = pair;
    m.mark(gale, 'boss', t('Gale', 'Gale'));
    m.mark(surge, 'boss', t('Surge', 'Surge'));
    const progress = (): number =>
      1 - (gale.parts.conditionOf('hull') + surge.parts.conditionOf('hull')) / 2;
    const isOver = (): boolean => !gale.isAlive || !surge.isAlive;
    const wear = (): void => {
      m.goal(
        t('Bào mòn cả hai', 'Wear both down'),
        t('Bắn chiếc không có khiên, bào đều cả hai', 'Shoot whichever has no shield, evenly'),
        progress,
      );
    };
    wear();
    m.bonusDone = true;
    m.say(
      'commander',
      t(
        'Một tấm khiên, hai con tàu. Bắn chiếc nào không có khiên, và đừng để chiếc nào tụt xa chiếc kia.',
        'One shield, two ships. Shoot whichever lacks it, and never let one fall far behind the other.',
      ),
      9,
    );

    let hasSeenPhase = 1;
    while (!isOver()) {
      yield () => isOver() || pair.fallen !== null || pair.phase > hasSeenPhase;
      if (isOver()) break;
      const { fallen } = pair;
      if (fallen) {
        const standing = pair.other(fallen.twin);
        const name = standing === gale ? 'Gale' : 'Surge';
        m.deadline = fallen.until;
        m.goal(
          t(`Hạ ${name} ngay!`, `Bring down ${name}, now!`),
          t('Hết giờ là nó hồi sinh chiếc kia', 'When the clock runs out it revives its twin'),
          () => 1 - standing.parts.conditionOf('hull'),
        );
        m.say(
          'scout',
          t(
            `Một chiếc gục rồi! ${name} đang truyền điện cho nó, không còn khiên. Dồn hết vào!`,
            `One is down! ${name} is feeding it and has no shield. Give it everything!`,
          ),
          6,
        );
        yield () => isOver() || pair.fallen === null;
        m.deadline = null;
        if (isOver()) break;
        m.bonusFailed = true;
        wear();
        m.say(
          'commander',
          t(
            'Nó sống lại rồi. Lần tới hãy làm chúng yếu ngang nhau.',
            'It is back. Next time, wear them down evenly.',
          ),
          7,
        );
        continue;
      }
      hasSeenPhase = pair.phase;
      if (hasSeenPhase === 2) {
        m.say(
          'scientist',
          t(
            'Chúng gọi mây! Bay xuyên mây thì khiên bạn đầy lại, nhưng sét sẽ tìm theo.',
            'They are calling the clouds! Fly through one to refill your shield, but the bolt will follow.',
          ),
          8,
        );
      } else {
        m.say('alien', t('Hai là một. Một là bão.', 'Two are one. One is the storm.'));
      }
    }
    m.deadline = null;
    m.say(
      'commander',
      t(
        'Cả hai cùng rơi. Mảnh khoá thứ bảy là của ta, và bão đang tan.',
        'Both down together. The seventh key shard is ours, and the storm is breaking up.',
      ),
      8,
    );
    yield 7;
  },
};
