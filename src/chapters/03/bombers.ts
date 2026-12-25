import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Bomber } from '@/gameplay/enemies/Bomber';
import { Freighter } from '@/gameplay/Freighter';
import type { MissionDef } from '@/gameplay/Mission';

import { rubble, shadeOver } from './places';
import { startStorms } from './storms';
import { t } from './text';

/** Three tankers at anchor, too far apart to guard all of them at once. */
const ANCHORAGES = [
  { name: 'Lark', place: new Vector3(-1350, 60, 250) },
  { name: 'Heron', place: new Vector3(120, -120, 950) },
  { name: 'Swift', place: new Vector3(1450, 140, 150) },
];
const ROCKS = ANCHORAGES.map(({ place }) => shadeOver(place, 210, 90));
const START = new Vector3(0, 0, -2200);
/** Share of every part that comes back between the second and the third wave. */
const PATCHED = 0.75;
const DOCK = new Vector3(0, 90, -1350);

/** 3-2: three targets, one ship, and a wing of bombers that uses the storm as cover. */
export const bombers: MissionDef = {
  id: '3-2',
  chapter: 3,
  kind: 'defend',
  title: t('Chặn đoàn Bomber', 'Stop the bomber wing'),
  briefing: t(
    'Ba tàu chở nhiên liệu đang neo để nạp hàng, mỗi chiếc cách nhau hơn một cây số. Bomber bay chậm nhưng rất lì, và mỗi quả ngư lôi của chúng xé toạc một khoang. Đón chúng từ xa, và chọn đúng đoàn cần chặn trước.',
    'Three tankers lie at anchor to load fuel, more than a kilometre apart. Bombers are slow but tough, and each of their torpedoes tears a hold open. Meet them far out, and choose well whom to stop first.',
  ),
  goal: t('Bảo vệ ba tàu chở nhiên liệu khỏi Bomber', 'Protect three tankers from the Bombers'),
  threats: ['alien_bomber', 'alien_drone', 'alien_interceptor'],
  extras: ['ship_tanker'],
  bonus: t('Không mất tàu nào', 'Do not lose a single tanker'),
  reward: 250,
  start: { position: START, yaw: 0 },
  stations: [{ id: 'repair', service: 'repair', position: DOCK, yaw: Math.PI }],
  clearings: [
    { position: START, radius: 420 },
    ...ANCHORAGES.map(({ place }) => ({ position: place, radius: 400 })),
  ],
  landmarks: [
    ...ROCKS,
    ...rubble('bombers', new Vector3(0, 0, 700), 1900, 80, [
      ...ROCKS,
      { position: START, radius: 300 },
      { position: DOCK, radius: 420 },
      ...ANCHORAGES.map(({ place }) => ({ position: place, radius: 260 })),
    ]),
  ],
  *script(m) {
    const { world } = m;
    const tankers = ANCHORAGES.map(({ name, place }) => {
      const ship = new Freighter({ kind: 'ship_tanker', toughness: 6 });
      ship.isHolding = true;
      ship.teleport(place);
      world.spawn(ship);
      m.mark(ship, 'objective', t(name, name));
      return ship;
    });
    const alive = (): Freighter[] => tankers.filter((ship) => ship.isAlive);
    m.loseWhen(() => alive().length < 2, t('Đã mất hai tàu nhiên liệu', 'Two tankers were lost'));
    const storm = startStorms(m, { first: 46, calm: 48, warning: 12, burn: 8 });

    const wing: Bomber[] = [];
    /** Sends bombers at a tanker, or at the next one if that is gone already. */
    const send = (count: number, from: Vector3, index: number): Bomber[] => {
      const prey = tankers[index]?.isAlive ? tankers[index] : alive()[0];
      const group = m.squad(count, () => new Bomber(), from, prey);
      wing.push(...group);
      return group;
    };
    m.watch(() => {
      for (const bomber of wing) {
        if (!bomber.isAlive || world.entity(bomber.preferredPreyId)?.isAlive) continue;
        const next = alive()[bomber.id % Math.max(1, alive().length)];
        if (next) bomber.preferredPreyId = next.id;
      }
    });

    yield 1;
    m.say(
      'commander',
      t(
        'Ba tàu, ba điểm neo, một mình bạn. Bomber tới từ phía xa, sau các tàu.',
        'Three ships, three anchorages, and only you. The Bombers come from far out, beyond the ships.',
      ),
      7,
    );
    const first = send(2, new Vector3(-1500, 300, 2700), 0);
    m.goal(
      t('Đợt 1 trên 3: tàu Lark', 'Wave 1 of 3: the Lark'),
      t('Phá khoang ngư lôi, hoặc hạ hẳn Bomber', 'Destroy the torpedo bay, or the whole Bomber'),
      m.share(first),
    );
    m.drones(5, new Vector3(-700, 200, 1500));
    yield m.gone(first);

    m.say(
      'scout',
      t(
        'Hai tốp cùng lúc, nhắm vào Heron và Swift! Chọn đi, chặn tốp gần hơn trước.',
        'Two groups at once, for the Heron and the Swift! Pick one, the closer group first.',
      ),
      7,
    );
    yield 6;
    const second = [
      ...send(2, new Vector3(100, 250, 3200), 1),
      ...send(1, new Vector3(2800, 200, 3500), 2),
    ];
    m.goal(
      t('Đợt 2 trên 3: hai tốp', 'Wave 2 of 3: two groups'),
      t('Tốp gần tàu nhất là tốp nguy hiểm nhất', 'The group closest to a ship is the one to stop'),
      m.share(second),
    );
    yield m.gone(second);
    m.goal(
      t('Tạm yên', 'A moment of calm'),
      t('Drone của trạm đang vá các tàu', 'Drones from the station are patching up the tankers'),
    );
    for (const ship of alive()) {
      for (const id of ship.parts.ids()) ship.parts.repair(id, PATCHED);
    }
    yield 10;

    // The turn: they attack inside the storm, when the pilot has to stay in the shadows.
    storm.hasten(world);
    m.say(
      'scout',
      t(
        'Chúng bay thẳng trong bão! Vỏ chúng chịu nhiệt được. Nấp sau tảng đá của các tàu mà bắn!',
        'They are flying right through the storm! Their hulls can take it. Fight from the shadow of the ships!',
      ),
      8,
    );
    const third = [
      ...send(1, new Vector3(-2000, 260, 2500), 0),
      ...send(1, new Vector3(2100, 260, 2500), 2),
      ...send(2, new Vector3(150, 420, 3300), 1),
    ];
    m.interceptors(2, new Vector3(0, 300, 2300));
    m.goal(
      t('Đợt cuối: tấn công trong bão', 'Last wave: attack in the storm'),
      t('Bắn từ trong bóng râm', 'Shoot from inside the shadow'),
      m.share(third),
    );
    yield m.gone(third);
    m.bonusDone = alive().length === 3;
    m.say(
      'trader',
      t(
        'Bồn đã đầy, vỏ còn nguyên. Bạn vừa cứu cả mùa hàng của tôi!',
        'Tanks full and hulls whole. You just saved my whole season!',
      ),
    );
    yield 3.5;
  },
};
