import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GunTower } from '@/gameplay/enemies/GunTower';
import { SiegeGun } from '@/gameplay/enemies/SiegeGun';
import { ShieldProjector } from '@/gameplay/enemies/ShieldProjector';
import { PLATE_HALF } from '@/gameplay/FortPlate';
import type { MissionDef } from '@/gameplay/Mission';

import { buildPlate, t } from './common';

const START = new Vector3(0, 0, -2400);
/** The wall across the way in. Its guns look at whoever comes from the front. */
const WALL = [new Vector3(-430, -20, 0), new Vector3(0, 60, 70), new Vector3(430, -20, 0)] as const;
const FACE = new Vector3(0, 0, -1);
const CORNERS = [
  [-88, -88],
  [88, -88],
  [-88, 88],
  [88, 88],
] as const;

/** Two rows of plates, back to back: between them runs a channel no gun looks into. */
const CHANNEL_X = 92;
const CHANNEL_Z = [900, 1190, 1480, 1770, 2060] as const;
const CONTROL = new Vector3(0, -46, 2560);
/** No tower looks into the channel, but these two do, right along it. */
const SENTRIES = [new Vector3(-70, -46, 2230), new Vector3(70, -46, 2230)] as const;
const SECONDS = { easy: 240, normal: 210, hard: 160 } as const;

/** 9-1: round the back of a wall of guns, then down the channel behind it. */
export const breach: MissionDef = {
  id: '9-1',
  chapter: 9,
  kind: 'assault',
  title: t('Khe hở trên thành luỹ', 'A gap in the wall'),
  briefing: t(
    'Vành đai pháo đài quanh mặt trời không có cửa. Nhưng tháp pháo của nó chỉ nhìn ra ngoài: không hạ nòng được sát mặt tấm, và không thấy gì sau lưng. Vòng ra sau, phá ba máy chiếu khiên, rồi lao vào con hào phía trong tới phòng điều khiển cổng.',
    'The fortress ring around the sun has no door. But its guns only look outwards: they cannot aim down along their own plate, and see nothing behind it. Go round the back, destroy three shield projectors, then race down the channel inside to the gate control.',
  ),
  goal: t(
    'Phá ba máy chiếu khiên, rồi phá phòng điều khiển cổng',
    'Destroy three shield projectors, then the gate control',
  ),
  threats: [
    'alien_turret',
    'alien_projector',
    'alien_siege_gun',
    'alien_interceptor',
    'alien_plate',
  ],
  bonus: t('Phá tám tháp pháo', 'Destroy eight gun towers'),
  reward: 140,
  start: { position: START, yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: new Vector3(-900, 150, -2700), yaw: 0.35 },
    { id: 'fuel', service: 'fuel', position: new Vector3(900, -120, -2700), yaw: -0.35 },
  ],
  clearings: [
    { position: START, radius: 420 },
    { position: new Vector3(0, 0, 0), radius: 1150 },
    { position: new Vector3(0, 0, 1500), radius: 900 },
    { position: CONTROL, radius: 600 },
  ],
  *script(m) {
    const { world } = m;
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    m.mark(m.station('fuel'), 'station', t('Trạm nhiên liệu', 'Fuel station'));
    const guns: GunTower[] = [];
    const projectors = WALL.map((at) => {
      const { plate, towers } = buildPlate(world, at, FACE, CORNERS);
      guns.push(...towers);
      // It hangs from the back of the plate, and its dome reaches round to the front.
      const projector = new ShieldProjector(215, 2300, plate.position);
      return world.spawn(projector.settle(plate.place(0, -34, 0), plate.up.scale(-1)));
    });
    for (const z of CHANNEL_Z) {
      for (const side of [-1, 1]) {
        const at = new Vector3(side * CHANNEL_X, 0, z);
        guns.push(...buildPlate(world, at, new Vector3(side, 0, 0), [[0, 60]]).towers);
      }
    }
    for (const at of [CONTROL, new Vector3(0, -46, 2230)]) {
      buildPlate(world, at.subtract(Vector3.Up().scale(PLATE_HALF.y)), Vector3.Up(), []);
    }
    const control = world.spawn(new ShieldProjector(170, 4000).settle(CONTROL, Vector3.Up()));
    let nextLoad = 0;
    const sentries = SENTRIES.map((at) => {
      const gun = new SiegeGun(60, 1, 1.8);
      gun.isAwake = false;
      gun.mayLoad = () => {
        if (world.time < nextLoad) return false;
        nextLoad = world.time + 8 * world.director.pause;
        return true;
      };
      return world.spawn(gun.settle(at, Vector3.Up(), Vector3.Backward()));
    });
    let fallen = 0;
    world.events.on('explosion', ({ entityId }) => {
      if (guns.some(({ id }) => id === entityId)) fallen++;
      m.bonusDone ||= fallen >= 8;
    });

    const markers = projectors.map((projector) =>
      m.mark(projector, 'elite', t('Máy chiếu khiên', 'Shield projector')),
    );
    m.goal(
      t('Phá ba máy chiếu khiên', 'Destroy three projectors'),
      t(
        'Chúng treo sau lưng các tấm. Bay vào trong vòm khiên rồi hãy bắn',
        'They hang from the back of the plates. Fly in under the dome before you shoot',
      ),
      m.share(projectors),
    );
    m.say(
      'scout',
      t(
        'Mười hai tháp pháo, tất cả quay ra phía ta. Lượn vòng qua mép tấm, sau lưng chúng là vùng mù!',
        'Twelve gun towers, all facing us. Swing round the edge of the plates, behind them they are blind!',
      ),
      9,
    );
    yield () => {
      const next = projectors
        .filter((projector) => projector.isAlive)
        .sort((a, b) => m.distanceTo(a.position) - m.distanceTo(b.position))[0];
      for (const marker of markers) {
        if (marker.target === next) marker.order = 'shoot';
        else delete marker.order;
      }
      return projectors.filter((projector) => projector.isAlive).length <= 2;
    };
    m.say(
      'engineer',
      t(
        'Khiên cản đạn chứ không cản tàu. Cứ bay thẳng vào trong rồi bắn. EMP cũng làm nó tắt một lúc.',
        'The shield stops shots, not ships. Fly right in, then fire. An EMP knocks it out for a while, too.',
      ),
      8,
    );
    m.interceptors(2, new Vector3(0, 500, 600));
    yield () => {
      const left = projectors
        .filter((projector) => projector.isAlive)
        .sort((a, b) => m.distanceTo(a.position) - m.distanceTo(b.position));
      for (const marker of markers) {
        if (marker.target === left[0]) marker.order = 'shoot';
        else delete marker.order;
      }
      return left.length === 0;
    };
    for (const marker of markers) m.unmark(marker);

    // The turn: the ring seals itself, and the way in is as wide as a street.
    const deadline = world.time + SECONDS[m.difficulty];
    m.deadline = deadline;
    m.loseWhen(
      () => control.isAlive && world.time > deadline,
      t('Vành đai đã đóng kín', 'The ring has sealed itself'),
    );
    m.say(
      'commander',
      t(
        'Vành đai đang tự đóng kín! Bay trong hào, tháp pháo không nhìn vào đó được. Nhưng hai khẩu pháo công thành ở cuối hào thì có!',
        'The ring is sealing itself! Stay in the channel, the towers cannot see into it. But two siege guns at its end can!',
      ),
      8,
    );
    m.goal(
      t('Phá phòng điều khiển cổng', 'Destroy the gate control'),
      t('Bay theo con hào giữa hai hàng tấm', 'Follow the channel between the two rows of plates'),
      () => 1 - control.parts.conditionOf('hull'),
    );
    for (const gun of sentries) gun.isAwake = true;
    const path = [new Vector3(0, 0, 620), new Vector3(0, 0, 1480), new Vector3(0, 30, 1980)];
    for (const [index, point] of path.entries()) {
      const marker = m.mark(point, 'objective', t('Con hào', 'The channel'), 'fly');
      yield () => m.distanceTo(point) < 110 || m.player.position.z > point.z + 60;
      m.unmark(marker);
      if (index === 1) m.drones(4, new Vector3(0, 200, 2300));
    }
    const guards = sentries.map((gun) =>
      m.mark(gun, 'elite', t('Pháo công thành', 'Siege gun'), 'shoot'),
    );
    m.say(
      'engineer',
      t(
        'Cuộn nạp của chúng lộ ra khi đang nạp. Bắn vào đó là đạn nổ ngay trong nòng!',
        'Their coils lie bare while they load. Hit those and the shot goes off in the barrel!',
      ),
      7,
    );
    yield m.gone(sentries);
    for (const marker of guards) m.unmark(marker);
    m.mark(control, 'elite', t('Điều khiển cổng', 'Gate control'), 'shoot');
    yield m.gone([control]);
    m.concludeGoals();
    m.say(
      'commander',
      t(
        'Vành đai đã hở một mảng. Hạm đội vào được rồi!',
        'There is a hole in the ring. The fleet can get in!',
      ),
    );
    yield 4;
  },
};
