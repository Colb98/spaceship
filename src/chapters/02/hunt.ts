import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Phantom } from '@/gameplay/enemies/Phantom';
import type { Entity } from '@/gameplay/Entity';
import { isHidden, Visibility } from '@/gameplay/Visibility';
import type { Mission, MissionDef, MissionMarker } from '@/gameplay/Mission';
import type { Script } from '@/gameplay/Script';
import { SensorBuoy } from '@/gameplay/SensorBuoy';

import { t } from './text';

const SENSORS = [
  new Vector3(-620, 60, -350),
  new Vector3(620, -80, -250),
  new Vector3(-420, 160, 720),
  new Vector3(560, 80, 800),
];

/** Shows the way to the nearest sensor that is ready, while there is nothing to shoot at. */
function guideToSensor(m: Mission, sensors: readonly SensorBuoy[]): () => void {
  let marker: MissionMarker | null = null;
  return () => {
    const nearest = sensors
      .filter((sensor) => sensor.isReady)
      .sort((a, b) => m.distanceTo(a.position) - m.distanceTo(b.position))[0];
    if (marker?.target === nearest) return;
    if (marker) m.unmark(marker);
    marker = nearest ? m.mark(nearest, 'objective', t('Phao cảm biến', 'Sensor buoy')) : null;
  };
}

/** 2-3: be the bait, and lead the hunters into the light of the sensor buoys. */
export const hunt: MissionDef = {
  id: '2-3',
  chapter: 2,
  kind: 'assault',
  title: t('Săn kẻ vô hình', 'Hunting the unseen'),
  briefing: t(
    'Một bầy Phantom đang cắt đứt đường tiếp tế. Bốn phao cảm biến đã được thả: bay sát một phao để nó quét sáng cả vùng và xé lớp tàng hình. Bạn là mồi nhử, hãy dụ chúng tới gần phao.',
    'A pack of Phantoms is cutting our supply line. Four sensor buoys are in place: fly close to one and its sweep lights up the area and tears every cloak. You are the bait. Lead them to the buoys.',
  ),
  goal: t(
    'Dụ bầy Phantom tới phao cảm biến và tiêu diệt chúng',
    'Lure the Phantoms to the sensor buoys and destroy them',
  ),
  threats: ['alien_phantom', 'alien_drone'],
  extras: ['prop_sensor'],
  bonus: t('Giữ được ít nhất ba phao cảm biến', 'Keep at least three sensor buoys'),
  reward: 190,
  start: { position: new Vector3(0, 0, -1900), yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: new Vector3(-1000, 100, -2100), yaw: 0.6 },
  ],
  clearings: [
    { position: new Vector3(0, 0, -1900), radius: 420 },
    ...SENSORS.map((position) => ({ position, radius: 200 })),
  ],
  *script(m) {
    const { world } = m;
    world.visibility = new Visibility(world, 700);
    const sensors = SENSORS.map((at) => world.spawn(new SensorBuoy(at)));
    const guide = guideToSensor(m, sensors);
    const watched = (isDone: () => boolean) => (): boolean => {
      guide();
      return isDone();
    };
    const hunters: Phantom[] = [];
    m.goal(
      t('Vào khu vực săn', 'Enter the hunting ground'),
      t('Bay tới phao cảm biến', 'Fly to a sensor buoy'),
    );
    yield 1;
    m.say(
      'scout',
      t(
        'Radar thường không thấy Phantom. Bay sát phao cảm biến, nó sẽ lột lớp tàng hình của chúng.',
        'Plain radar cannot see a Phantom. Fly past a sensor buoy and it strips their cloak.',
      ),
      8,
    );
    yield watched(() => sensors.some((sensor) => sensor.isSweeping));

    const pack = function* (count: number, at: Vector3): Script {
      const phantoms = m.squad(count, () => new Phantom(), at);
      hunters.push(...phantoms);
      m.goal(
        t('Săn Phantom', 'Hunt the Phantoms'),
        t(
          'Dụ chúng tới gần phao, bắn khi chúng hiện hình',
          'Lure them to a buoy, shoot while they show',
        ),
        () => hunters.filter(({ isAlive }) => !isAlive).length / 6,
      );
      yield watched(m.gone(phantoms));
    };
    yield pack(1, m.around(700, 250, 80));
    m.say(
      'commander',
      t(
        'Một con. Chúng không bao giờ đi lẻ, nên giữ mắt cho kỹ.',
        'One down. They never hunt alone, so keep your eyes open.',
      ),
    );
    yield 4;
    yield pack(2, m.around(-700, 200, 100));

    // They have understood what the buoys are for.
    m.say(
      'alien',
      t('Ánh sáng... của các ngươi... phải tắt.', 'Your little lights... must go out.'),
      5,
    );
    yield 3;
    const targets = sensors.filter((sensor) => sensor.isAlive).slice(0, 2);
    const raiders = targets.flatMap((sensor: Entity, i) =>
      m.drones(5, sensor.position.add(new Vector3(i === 0 ? -900 : 900, 200, 500)), sensor),
    );
    m.say(
      'engineer',
      t(
        'Drone đang tấn công các phao! Mất phao là ta mù hẳn.',
        'Drones are going for the buoys! Lose them and we are blind.',
      ),
      7,
    );
    m.goal(
      t('Bảo vệ phao cảm biến', 'Protect the sensor buoys'),
      t('Hạ bầy drone', 'Destroy the drones'),
      m.share(raiders),
    );
    yield m.gone(raiders, 1);
    m.say(
      'scout',
      t(
        'Cả bầy còn lại đang tới. Ba con, từ ba phía!',
        'Here comes the rest of the pack. Three, from three sides!',
      ),
    );
    yield pack(3, m.around(800, 0, 160));
    const isOpen = hunters.some((phantom) => phantom.isAlive && !isHidden(world, phantom));
    m.bonusDone = !isOpen && sensors.filter((sensor) => sensor.isAlive).length >= 3;
    m.say(
      'commander',
      t(
        'Cả bầy đã bị diệt. Giờ thì tới lượt chúng sợ sương mù.',
        'The whole pack is gone. Now they can be afraid of the fog.',
      ),
    );
    yield 3.5;
  },
};
