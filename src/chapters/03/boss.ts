import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';
import { ForgeTitan, PLATES } from '@/gameplay/enemies/ForgeTitan';
import type { MissionDef } from '@/gameplay/Mission';

import { rubble, shadeOver } from './places';
import { startStorms } from './storms';
import { t } from './text';

const START = new Vector3(0, 60, -2200);
const HOME = new Vector3(0, 0, 350);
/** The rock in whose shadow the titan works, and cover for the ship around the arena. */
const ANVIL = shadeOver(HOME, 250, 330);
const COVER = [
  shadeOver(new Vector3(-250, 60, -850), 165),
  shadeOver(new Vector3(950, 100, -300), 175),
  shadeOver(new Vector3(-1050, -60, 100), 175),
  shadeOver(new Vector3(850, -80, 1150), 185),
];
const REPAIR = new Vector3(-1100, 60, -1700);
const FUEL = new Vector3(1150, 60, -1650);

/** 3-5: the walking factory. */
export const boss: MissionDef = {
  id: '3-5',
  chapter: 3,
  kind: 'boss',
  title: t('Forge Titan', 'The Forge Titan'),
  briefing: t(
    'Xưởng chiến tranh cao ba trăm rưỡi mét tự vá giáp bằng cách nung đỏ từng tấm, và tấm đang đỏ thì mềm như sáp. Dụ nó ra khỏi bóng đá trước khi bão tới, cả bộ giáp sẽ mềm đi. Lõi nổ nó ném ra cũng nung được chính nó.',
    'A war factory three hundred and fifty metres tall. It mends its armour by heating one plate at a time, and a glowing plate is as soft as wax. Lure it out of the shadow before a storm and its whole armour softens. Its own cores burn it too.',
  ),
  goal: t('Phá bốn tấm giáp, rồi bắn vào lò', 'Break four armour plates, then hit the furnace'),
  threats: ['boss_forge_titan'],
  extras: ['forge_core'],
  bonus: t(
    'Phá cả búa từ trường lẫn gáo kim loại',
    'Destroy both the magnetic hammer and the ladle',
  ),
  reward: 440,
  start: { position: START, yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: REPAIR, yaw: 0.5 },
    { id: 'fuel', service: 'fuel', position: FUEL, yaw: -0.5 },
  ],
  clearings: [
    { position: START, radius: 420 },
    { position: HOME, radius: 1300 },
  ],
  landmarks: [
    ANVIL,
    ...COVER,
    ...rubble('titan', new Vector3(0, 0, 300), 2300, 80, [
      ANVIL,
      ...COVER,
      { position: START, radius: 320 },
      { position: HOME, radius: 720 },
      { position: REPAIR, radius: 420 },
      { position: FUEL, radius: 420 },
    ]),
  ],
  *script(m) {
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    m.mark(m.station('fuel'), 'station', t('Trạm nhiên liệu', 'Fuel station'));
    const titan = new ForgeTitan();
    titan.home.copyFrom(HOME);
    m.enter(titan, HOME);
    titan.velocity.setAll(0);
    m.mark(titan, 'boss', t('Forge Titan', 'Forge Titan'));
    startStorms(m, { first: 40, calm: 40, warning: 12, burn: 9 });
    m.watch(() => {
      m.bonusDone ||= ['hammer', 'ladle'].every(
        (id) => titan.parts.stateOf(id) === PartState.Broken,
      );
    });
    m.goal(
      t('Phá bốn tấm giáp', 'Break the four plates'),
      t('Bắn vào tấm đang đỏ rực', 'Shoot the plate that glows'),
      () => titan.parts.countBroken(PLATES) / PLATES.length,
    );
    m.say(
      'engineer',
      t(
        'Nó tự vá giáp bằng cách nung nóng! Tấm nào đỏ lên thì bắn ngay tấm đó.',
        'It mends itself by heating the metal! Whichever plate glows, that is the one to shoot.',
      ),
      8,
    );
    const isDown = (): boolean => !titan.isAlive;
    yield () => titan.magnet !== null || isDown();
    m.say(
      'commander',
      t(
        'Búa từ trường đang hút bạn lại! Tăng tốc ra khỏi quả cầu đỏ!',
        'Its magnet is dragging you in! Boost out of the red sphere!',
      ),
    );
    yield () => titan.phase >= 2 || isDown();
    if (!isDown()) {
      m.say(
        'scout',
        t(
          'Nó sắp đổ kim loại nóng chảy. Đừng lùi, hãy vòng qua mép tường!',
          'It is going to pour molten metal. Do not back away, fly around the edge of the wall!',
        ),
        7,
      );
    }
    yield () => titan.phase >= 3 || isDown();
    if (!isDown()) {
      m.goal(
        t('Bắn vào lò luyện trong ngực', 'Hit the furnace in its chest'),
        t('Lò mở toang mỗi khi nó thở', 'It lies wide open whenever the titan vents'),
        () => 1 - titan.parts.conditionOf('furnace'),
      );
      m.say(
        'engineer',
        t(
          'Hết giáp rồi! Đợi nó xả hơi nóng rồi bắn thẳng vào lò!',
          'No armour left! Wait until it vents, then shoot straight into the furnace!',
        ),
        7,
      );
    }
    yield isDown;
    m.say(
      'commander',
      t(
        'Forge Titan đã sập. Mảnh khoá thứ ba, và một mặt trời yên tĩnh hơn hẳn.',
        'The Forge Titan has fallen. The third key shard is ours, and the sun seems a good deal quieter.',
      ),
      8,
    );
    yield 7;
  },
};
