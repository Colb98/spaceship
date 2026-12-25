import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Blinker } from '@/gameplay/enemies/Blinker';
import { Freighter } from '@/gameplay/Freighter';
import { AccretionStream, leeOf } from '@/gameplay/hazards/AccretionStream';
import { DriftingRock } from '@/gameplay/hazards/DriftingRock';
import type { Mission, MissionDef } from '@/gameplay/Mission';
import type { Script } from '@/gameplay/Script';

import { CHAPTER, discOf, t } from './common';

const ID = '10-1';
const { disc, at } = discOf(ID, 1300, 620);
const START = at(150, 1450, -2050);
/** Rocks that hold still. The first three get a lamp each, and so does the last. */
const ROCKS = [
  { position: at(-350, 850, -1250), radius: 215 },
  { position: at(950, 520, -650), radius: 240 },
  { position: at(150, 200, 150), radius: 220 },
  { position: at(-2300, -820, 1950), radius: 205 },
] as const;
/** The rock that the stream carries through the hottest part of the disc, and its course. */
const FERRY = { from: at(1250, 60, 750), to: at(-2050, -430, 1150), radius: 215, seconds: 80 };
const FERRY_WAY = Vector3.Distance(FERRY.from, FERRY.to);
const EXIT = at(-1700, -1620, 2750);

/** Course of the first ships that follow the lamps, past the last of them and out. */
const FLEET_COURSE = [at(-1250, -330, 1250), at(-1750, -800, 1750), EXIT] as const;
const FLEET_WAY = Vector3.Distance(FLEET_COURSE[0], EXIT);
/** Places in the formation: down the stream and above the course. */
const VANGUARD = [
  [0, 0],
  [130, 70],
  [-130, -60],
] as const;

const LAMP_RANGE = 170;
const LAMP_SECONDS = 9;
const LAMPS = 5;

/** Lights a lamp in the lee of a rock: stay close to it for a few seconds. */
function* plantLamp(m: Mission, place: Vector3): Script {
  let done = 0;
  const marker = m.mark(place, 'objective', t('Đặt đèn ở đây', 'Plant the lamp here'), 'fly');
  while (done < LAMP_SECONDS) {
    yield 0.1;
    if (m.distanceTo(place) < LAMP_RANGE) done += 0.1;
    else done = Math.max(0, done - 0.03);
  }
  m.unmark(marker);
  m.prop('prop_buoy', place, 6);
  m.world.events.emit('abilityUsed', {
    entityId: m.player.id,
    ability: 'lamp',
    position: place.clone(),
  });
}

/** 10-1: through the burning disc from lee to lee, and part of the way behind a moving rock. */
export const crossing: MissionDef = {
  id: ID,
  chapter: CHAPTER,
  kind: 'race',
  title: t('Vượt vành lửa', 'Through the burning disc'),
  briefing: t(
    'Muốn tới Null Crown phải xuyên qua đĩa bồi tụ. Dòng vật chất nóng sáng sẽ cuốn tàu đi và mài mòn khiên, trừ khi bạn nấp sau những khối đá lớn. Hãy thắp năm ngọn đèn ở những chỗ khuất ấy: cả hạm đội sẽ lần theo ánh sáng của bạn.',
    'The way to the Null Crown leads through the disc. Its stream of glowing matter drags ships along and grinds down their shields, except in the lee of large rocks. Light five lamps in those quiet places. The whole fleet will follow your lights.',
  ),
  goal: t('Thắp năm ngọn đèn và ra khỏi đĩa', 'Light five lamps and leave the disc'),
  threats: ['alien_drone', 'alien_interceptor', 'alien_blinker'],
  extras: ['prop_buoy', 'ship_freighter', 'ship_tanker'],
  bonus: t('Không để dòng vật chất làm sập khiên', 'Never lose your shield to the stream'),
  reward: 190,
  start: { position: START, yaw: 0 },
  stations: [
    {
      id: 'repair',
      service: 'repair',
      position: START.add(new Vector3(-560, 120, -250)),
      yaw: 0.5,
    },
  ],
  clearings: [
    { position: START, radius: 450 },
    ...ROCKS.map(({ position, radius }) => ({ position, radius: radius + 420 })),
    // Nothing may stand in the way of a rock that cannot steer.
    ...Array.from({ length: 12 }, (_, i) => ({
      position: Vector3.Lerp(FERRY.from, FERRY.to, i / 11),
      radius: 520,
    })),
    ...FLEET_COURSE.map((position) => ({ position, radius: 480 })),
  ],
  landmarks: ROCKS.map(({ position, radius }) => ({ position, radius })),
  terrain(world) {
    const speed = FERRY_WAY / FERRY.seconds;
    world.hazards.push(
      new AccretionStream(disc),
      new DriftingRock(world, {
        position: FERRY.from,
        radius: FERRY.radius,
        velocity: FERRY.to.subtract(FERRY.from).normalize().scaleInPlace(speed),
        wear: 1.4,
        leastRadius: 100,
      }),
    );
  },
  *script(m) {
    const { world, player } = m;
    const stream = world.hazards.find((hazard) => hazard instanceof AccretionStream);
    const ferry = world.hazards.find((hazard) => hazard instanceof DriftingRock);
    if (!(stream instanceof AccretionStream) || !(ferry instanceof DriftingRock)) return;
    m.bonusDone = true;
    world.events.on('shieldChanged', ({ entityId, isUp }) => {
      if (entityId === player.id && !isUp && stream.exposure > 0.3) m.bonusFailed = true;
    });
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    let lamps = 0;
    const share = (): number => lamps / LAMPS;

    m.goal(
      t('Vào chỗ khuất đầu tiên', 'Reach the first lee'),
      t('Phía sau khối đá lớn, dòng chảy tách ra', 'Behind the great rock the stream parts'),
      share,
    );
    m.say(
      'commander',
      t(
        'Chín mảnh khoá, và cửa mở ra... một vành lửa. Đừng bay thẳng. Đi từ bóng đá này sang bóng đá kia.',
        'Nine shards, and the door opens on a ring of fire. Do not fly straight. Go from rock to rock.',
      ),
      9,
    );
    const [first, second, third, last] = ROCKS;
    const scouts = m.drones(6, leeOf(disc, first).add(at(-600, 200, 700)));
    yield* plantLamp(m, leeOf(disc, first));
    lamps++;
    yield m.gone(scouts, 1);
    m.say(
      'scientist',
      t(
        'Đèn một đã sáng. Khối tiếp theo nằm ngược dòng: hướng mũi tàu cao hơn đích, và đừng dừng lại.',
        'Lamp one is lit. The next rock lies upstream: aim above it, and do not stop on the way.',
      ),
      8,
    );
    m.goal(
      t('Ngược dòng tới khối đá thứ hai', 'Upstream to the second rock'),
      t('Khiên hồi lại khi bạn ở chỗ khuất', 'Your shield recovers while you are in a lee'),
      share,
    );
    const swarm = [
      ...m.drones(6, leeOf(disc, second).add(at(150, 260, 300))),
      ...m.interceptors(1, leeOf(disc, second).add(at(-300, 100, 500))),
    ];
    yield* plantLamp(m, leeOf(disc, second));
    lamps++;
    yield m.gone(swarm, 1);

    stream.lanes = { every: m.difficulty === 'easy' ? 9 : 7, count: 1 };
    m.say(
      'engineer',
      t(
        'Những vệt đỏ là các luồng trắng nóng. Chúng không xuyên nổi đá, nhưng sẽ xuyên qua bạn.',
        'The red lines are threads of white heat. They will not pass a rock. They will pass you.',
      ),
      8,
    );
    m.goal(
      t('Sâu hơn, tới khối đá thứ ba', 'Deeper, to the third rock'),
      t('Tránh các luồng trắng nóng', 'Keep out of the threads of white heat'),
      share,
    );
    const jumpers = m.squad(2, () => new Blinker(), leeOf(disc, third).add(at(-200, 150, 350)));
    yield* plantLamp(m, leeOf(disc, third));
    lamps++;
    yield m.gone(jumpers);

    // The turn: between here and the far side no rock stands still any more.
    m.say(
      'scout',
      t(
        'Từ đây không còn khối nào đứng yên! Nhưng có một khối đang trôi xuyên đĩa. Bám vào sau nó!',
        'Nothing holds still beyond this point! But one rock is drifting right through. Get behind it!',
      ),
      8,
    );
    m.goal(
      t('Bắt kịp khối đá đang trôi', 'Catch the drifting rock'),
      t('Nấp sau nó và trôi cùng nó', 'Hide behind it and drift along'),
      share,
    );
    const berth = leeOf(disc, ferry.obstacle);
    const follow = m.mark(berth, 'objective', t('Bám theo khối đá', 'Stay behind the rock'), 'fly');
    const ride = (isDone: () => boolean) => (): boolean => {
      berth.copyFrom(leeOf(disc, ferry.obstacle));
      return isDone();
    };
    yield ride(() => m.distanceTo(berth) < 260);
    ferry.isMoving = true;
    stream.lanes = { every: m.difficulty === 'easy' ? 8 : 6, count: 2 };
    const gone = (): number => Vector3.Distance(ferry.obstacle.position, FERRY.from) / FERRY_WAY;
    m.goal(
      t('Trôi xuyên tâm đĩa', 'Ride through the heart of the disc'),
      t('Khối đá mòn dần: chỗ khuất ngày một hẹp', 'The rock wears away, and its lee grows narrow'),
      () => (lamps + gone()) / LAMPS,
    );
    yield ride(() => gone() > 0.12);
    m.interceptors(2, berth.add(at(-900, 260, 200)));
    yield ride(() => gone() > 0.42);
    m.say(
      'alien',
      t(
        'Ngươi tới rồi. Ta chỉ vừa nhắm mắt một lần... mà ngươi đã phá mất chín đứa của ta.',
        'There you are. I closed my eyes once... and you had broken nine of mine.',
      ),
      8,
    );
    m.drones(6, berth.add(at(-700, -300, -300)));
    yield ride(() => gone() > 0.85);
    m.unmark(follow);
    m.prop('prop_buoy', berth, 6);
    lamps++;
    stream.lanes = { every: m.difficulty === 'easy' ? 9 : 7, count: 1 };
    m.say(
      'scout',
      t(
        'Khối đá sắp tan! Đèn bốn đã thả. Sang khối cuối, nhanh!',
        'The rock is falling apart! Lamp four is out. Over to the last one, quick!',
      ),
      6,
    );
    m.goal(
      t('Tới khối đá cuối cùng', 'On to the last rock'),
      t('Một ngọn đèn nữa', 'One more lamp'),
      share,
    );
    const guards = m.squad(2, () => new Blinker(), leeOf(disc, last).add(at(-250, 200, 500)));
    yield* plantLamp(m, leeOf(disc, last));
    lamps++;
    yield m.gone(guards, 1);

    // What the lamps were for: the first ships of the fleet come out of the glow behind them.
    const ships = VANGUARD.map(([aside, above], i) => {
      const ship = new Freighter({
        kind: i === 0 ? 'ship_tanker' : 'ship_freighter',
        speed: 74,
        toughness: 2.6,
      });
      const shift = at(aside, above, i * -90);
      ship.teleport(FLEET_COURSE[0].add(shift));
      ship.sailTo(...FLEET_COURSE.slice(1).map((place) => place.add(shift)));
      return world.spawn(ship);
    });
    for (const ship of ships) m.mark(ship, 'ally');
    const lead = ships[0];
    m.goal(
      t('Đưa đoàn tiên phong ra ngoài', 'Bring the vanguard out'),
      t('Xuống dưới, ra vùng trời trong', 'Down, into the clear sky'),
      () => (lead ? 1 - Vector3.Distance(lead.position, EXIT) / FLEET_WAY : 1),
    );
    m.say(
      'trader',
      t(
        'Tàu Halcyon đây! Bọn tôi thấy đèn của bạn rồi. Đẹp như đèn cầu cảng ấy!',
        'Halcyon here! We can see your lamps. Prettiest harbour lights I ever followed!',
      ),
      7,
    );
    const hunters = [
      ...m.interceptors(2, at(-2600, -700, 2700), lead),
      ...m.drones(6, at(-900, -1500, 2300), ships[1]),
    ];
    const way = m.mark(EXIT, 'objective', t('Lối ra', 'Way out'));
    yield () => ships.every((ship) => ship.hasArrived || !ship.isAlive) && m.gone(hunters, 1)();
    m.unmark(way);
    stream.lanes = null;
    m.concludeGoals();
    m.say(
      'commander',
      t(
        'Năm ngọn đèn, và chiếc nào cũng thấy. Toàn hạm đội: bám theo ánh sáng đó mà đi.',
        'Five lamps, and every ship can see them. All of you: follow those lights.',
      ),
      7,
    );
    yield 6;
  },
};
