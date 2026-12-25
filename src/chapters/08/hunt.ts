import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { announceBeam } from '@/gameplay/enemies/attacks';
import { RiftRunner } from '@/gameplay/enemies/RiftRunner';
import type { MissionDef, MissionMarker } from '@/gameplay/Mission';
import type { MouthPlan, Portal } from '@/gameplay/PortalSystem';

import { blinkers, heading, t, wasShotThroughPortal } from './common';

/** Pockets of open space in the belt. The chase leads from one to the other. */
const ROOMS = {
  south: new Vector3(0, 0, -900),
  east: new Vector3(2700, 350, 900),
  north: new Vector3(300, -300, 3300),
  west: new Vector3(-2700, 250, 1300),
} as const;

const mouth = (room: Vector3, yaw: number, outwards: boolean): MouthPlan => ({
  position: room.add(heading(yaw).scale(520)),
  // Into the ring means out of the room, and out of its twin into the next one.
  forward: heading(outwards ? yaw : yaw + 180),
});

/** Pairs of rings: each leads from the edge of one room to the edge of another. */
const LINKS: readonly (readonly [MouthPlan, MouthPlan])[] = [
  [mouth(ROOMS.south, 20, true), mouth(ROOMS.east, -140, false)],
  [mouth(ROOMS.east, 30, true), mouth(ROOMS.north, 160, false)],
  [mouth(ROOMS.north, 25, true), mouth(ROOMS.west, 100, false)],
  [mouth(ROOMS.west, -60, true), mouth(ROOMS.south, -100, false)],
  [mouth(ROOMS.north, -80, true), mouth(ROOMS.south, 110, false)],
];
const SECONDS = { easy: 400, normal: 340, hard: 310 } as const;

/** 8-4: thieves that flee through portals, until there are no portals left. */
export const hunt: MissionDef = {
  id: '8-4',
  chapter: 8,
  kind: 'recon',
  title: t('Đuổi qua khe hở', 'Through the cracks'),
  briefing: t(
    'Ba Blinker đang mang những sợi tơ cuối cùng về cho Riftweaver. Chúng chạy qua các vòng cổng nối bốn khoảng trống trong vành đai. Bám theo chúng xuyên qua cổng và hạ cả ba trước khi tổ dệt xong.',
    'Three Blinkers carry the last threads home to the Riftweaver. They flee through rings that link four pockets in the belt. Follow them through and bring down all three before the web is done.',
  ),
  goal: t('Hạ ba Blinker mang tơ', 'Bring down three thread carriers'),
  threats: ['alien_blinker'],
  bonus: t('Bắn trúng một con bằng đạn bay qua cổng', 'Hit one with a shot through a portal'),
  reward: 410,
  start: { position: new Vector3(0, 0, -2100), yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: new Vector3(700, -200, -2300), yaw: -0.4 },
    { id: 'fuel', service: 'fuel', position: new Vector3(-700, 150, -2300), yaw: 0.4 },
  ],
  clearings: [
    { position: new Vector3(0, 0, -2100), radius: 420 },
    ...Object.values(ROOMS).map((position) => ({ position: position.clone(), radius: 820 })),
  ],
  *script(m) {
    const { world, player } = m;
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    m.mark(m.station('fuel'), 'station', t('Trạm nhiên liệu', 'Fuel station'));
    const portals = LINKS.map((mouths) =>
      world.portals.open(world, { kind: 'gate', radius: 42, mouths }),
    );
    const carriers = new Set<number>();
    world.events.on('hit', ({ targetId, position }) => {
      if (!m.bonusDone && carriers.has(targetId)) {
        m.bonusDone = wasShotThroughPortal(world, position);
      }
    });
    const markers = new Map<RiftRunner, MissionMarker>();
    const launch = (toughness: number, at: Vector3): RiftRunner => {
      const runner = m.enter(new RiftRunner(toughness), at);
      runner.portals = [...portals];
      carriers.add(runner.id);
      const marker = m.mark(runner, 'elite', t('Kẻ mang tơ', 'Thread carrier'), 'shoot');
      markers.set(runner, marker);
      return runner;
    };
    const drop = (runner: RiftRunner): void => {
      const marker = markers.get(runner);
      if (marker) m.unmark(marker);
    };

    yield 1;
    const deadline = world.time + SECONDS[m.difficulty];
    m.deadline = deadline;
    const first = launch(1000, ROOMS.south.add(new Vector3(0, 60, 0)));
    let down = 0;
    m.goal(
      t('Hạ những kẻ mang tơ', 'Bring down the carriers'),
      t('Chúng chạy vào cổng nào, bay theo vào cổng đó', 'Whatever ring they take, take it too'),
      () => down / 3,
    );
    m.loseWhen(
      () => m.deadline !== null && world.time > deadline,
      t('Tơ đã về tới tổ', 'The threads have reached the web'),
    );
    m.say(
      'scout',
      t(
        'Con đầu tiên kia rồi, nó chạy về phía vòng cổng! Đừng để mất dấu.',
        'There is the first one, heading for that ring! Do not lose it.',
      ),
    );
    yield m.gone([first]);
    drop(first);
    down++;
    m.say(
      'scientist',
      t(
        'Còn hai con, chúng tách ra rồi. Đạn cũng bay qua cổng được đấy, nhớ nhé.',
        'Two left, and they split up. Remember: your shots go through the rings as well.',
      ),
      7,
    );
    const second = launch(1200, ROOMS.north.clone());
    const escort = blinkers(m, 1, m.around(700, 200, 100));
    yield m.gone([second]);
    drop(second);
    down++;
    yield m.gone(escort);

    // The turn: the last one is the strongest, and it shuts the rings behind itself.
    m.say('alien', t('Kẻ đi săn. Giờ ngươi là con mồi.', 'Hunter. Now you are the prey.'), 5);
    blinkers(m, 2, m.around(-500, 0, 120));
    const last = launch(2600, m.around(700, 100, 60));
    const doomed: { portal: Portal; at: number }[] = [];
    last.onPassed = (portal) => {
      last.portals = last.portals.filter((other) => other !== portal);
      doomed.push({ portal, at: world.time + 9 });
    };
    m.goal(
      t('Dồn con cuối vào đường cùng', 'Corner the last one'),
      t(
        'Cổng nào nó đi qua sẽ đóng lại sau chín giây',
        'Every ring it uses closes nine seconds later',
      ),
      () => 1 - last.parts.conditionOf('hull'),
    );
    let nextLance = world.time + 8;
    let wasCornered = false;
    yield () => {
      for (const { portal, at } of doomed) if (world.time >= at) world.portals.close(world, portal);
      if (!last.isAlive) return true;
      if (last.isCornered && !wasCornered) {
        wasCornered = true;
        m.say(
          'scout',
          t(
            'Hết cổng rồi, nó quay lại đánh! Kết thúc đi.',
            'No rings left, it turns to fight! Finish it.',
          ),
        );
      }
      if (world.time < nextLance || !player.isAlive) return false;
      nextLance = world.time + 8 * world.director.pause;
      if (m.distanceTo(last.position) > 1300) return false;
      announceBeam(
        world,
        { owner: last, damage: 46, kind: 'rift', warning: 1.5 },
        {
          kind: 'beam',
          origin: last.position.clone(),
          direction: player.position.subtract(last.position).normalize(),
          length: 1700,
          radius: 7,
        },
        {
          track: (shape) => {
            shape.origin.copyFrom(last.position);
            player.position.subtractToRef(last.position, shape.direction).normalize();
          },
        },
      );
      return false;
    };
    down++;
    m.concludeGoals();
    m.say(
      'commander',
      t(
        'Không sợi tơ nào về tới tổ. Giờ thì đi tìm kẻ dệt.',
        'Not one thread got home. Now for the weaver itself.',
      ),
    );
    yield 4;
  },
};
