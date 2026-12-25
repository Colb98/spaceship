import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { BATTERY_IDS, Cruiser, CRUISER_ENGINES, PROJECTOR_IDS } from '@/gameplay/enemies/Cruiser';
import type { MissionDef } from '@/gameplay/Mission';

import { t } from './common';

const DOCK = new Vector3(700, 250, 5200);

/** 9-4: a warship with a shield, a broadside and somewhere to run to. */
export const cruiser: MissionDef = {
  id: '9-4',
  chapter: 9,
  kind: 'assault',
  title: t('Hạ Cruiser', 'Bring down the Cruiser'),
  briefing: t(
    'Tàu tuần dương dài 260 mét, che chở cho Bastion. Phá bốn máy chiếu khiên trên các càng của nó trước, rồi tới các dàn pháo mạn. Mạn nào hướng về bạn mạn đó bắn; trước mũi và sau đuôi nó mù.',
    'A cruiser of 260 metres screens the Bastion. First destroy the four projectors on its outriggers, then the batteries. Whichever flank faces you will fire; ahead of its bow and behind its stern it is blind.',
  ),
  goal: t('Phá khiên, phá pháo mạn, rồi phá lõi', 'Break its shield, its batteries, then its core'),
  threats: ['alien_cruiser', 'alien_drone', 'alien_interceptor'],
  bonus: t('Phá cả sáu dàn pháo mạn', 'Destroy all six batteries'),
  reward: 440,
  start: { position: new Vector3(0, 0, -2400), yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: new Vector3(1000, 120, -2700), yaw: -0.4 },
    { id: 'fuel', service: 'fuel', position: new Vector3(-1000, -100, -2700), yaw: 0.4 },
  ],
  clearings: [
    { position: new Vector3(0, 0, -2400), radius: 420 },
    { position: new Vector3(0, 0, 200), radius: 1700 },
    { position: new Vector3(350, 125, 2700), radius: 1200 },
    { position: DOCK, radius: 800 },
  ],
  *script(m) {
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    m.mark(m.station('fuel'), 'station', t('Trạm nhiên liệu', 'Fuel station'));
    const ship = m.enter(new Cruiser(), new Vector3(0, 0, 300));
    ship.home.copyFrom(ship.position);
    m.mark(ship, 'elite', t('Cruiser', 'Cruiser'));
    const { parts } = ship;
    m.goal(
      t('Phá các máy chiếu khiên', 'Destroy the shield projectors'),
      t('Bốn máy, trên các càng trước và sau', 'Four of them, on the outriggers fore and aft'),
      () => parts.countBroken(PROJECTOR_IDS) / 4,
    );
    m.say(
      'commander',
      t(
        'Mạn tàu bắn hai loạt: loạt sau lấp vào khe của loạt trước. Đứng trước mũi hoặc sau đuôi thì nó không làm gì được.',
        'The broadside comes in two salvos, the second into the gaps of the first. Ahead of its bow or astern it cannot touch you.',
      ),
      9,
    );
    const watch = (isDone: () => boolean) => (): boolean => {
      m.bonusDone ||= parts.countBroken(BATTERY_IDS) === BATTERY_IDS.length;
      return isDone() || !ship.isAlive;
    };
    yield watch(() => !ship.isShieldUp);
    m.goal(
      t('Phá các dàn pháo mạn', 'Destroy the batteries'),
      t('Mất bốn dàn thì lõi trên lưng nó mở ra', 'With four gone the core on its back lies open'),
      () => Math.min(1, parts.countBroken(BATTERY_IDS) / 4),
    );
    m.say(
      'engineer',
      t(
        'Khiên sập rồi! Giờ thì mọi thứ trên tàu đó đều bắn được.',
        'Shield down! Everything on that ship is fair game now.',
      ),
      6,
    );
    yield watch(() => parts.countBroken(BATTERY_IDS) >= 3);

    // The turn: it breaks off the fight and runs home, where it would be whole again in an hour.
    if (ship.isAlive) {
      ship.destination = DOCK;
      const dock = m.mark(DOCK, 'objective', t('Ụ tàu của nó', 'Its dock'));
      m.say(
        'scout',
        t(
          'Nó bỏ chạy về ụ! Bắn động cơ của nó, nhanh lên!',
          'It is running for its dock! Shoot its engines, quick!',
        ),
        7,
      );
      m.goal(
        t('Chặn nó lại', 'Stop it'),
        t(
          'Phá hai động cơ ở đuôi, hoặc phá luôn lõi',
          'Destroy both engines at the stern, or the core',
        ),
        () => parts.countBroken(CRUISER_ENGINES) / 2,
      );
      m.loseWhen(
        () => ship.isAlive && Vector3.Distance(ship.position, DOCK) < 200,
        t('Cruiser đã về tới ụ', 'The Cruiser has reached its dock'),
      );
      yield watch(() => ship.drive <= 0);
      m.unmark(dock);
      ship.destination = null;
    }
    if (ship.isAlive) {
      m.goal(
        t('Kết liễu nó', 'Finish it'),
        t('Lõi nằm trên lưng, trước tháp chỉ huy', 'The core lies on its back, before the bridge'),
        () => 1 - parts.conditionOf('core'),
      );
      m.say(
        'commander',
        t(
          'Nó chết máy rồi. Phá nốt pháo để mở lõi, rồi kết thúc đi.',
          'Dead in space. Clear its guns to open the core, then end it.',
        ),
        6,
      );
    }
    yield watch(() => false);
    m.concludeGoals();
    m.say(
      'commander',
      t(
        'Cruiser đã gãy đôi. Đường tới Bastion trống rồi.',
        'The Cruiser broke in two. The way to the Bastion is clear.',
      ),
    );
    yield 5;
  },
};
