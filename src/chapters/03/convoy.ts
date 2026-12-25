import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Bomber } from '@/gameplay/enemies/Bomber';
import { Convoy, Freighter } from '@/gameplay/Freighter';
import type { SolarStorm } from '@/gameplay/hazards/SolarStorm';
import type { Mission, MissionDef } from '@/gameplay/Mission';
import type { Script } from '@/gameplay/Script';

import { rubble, shadeOver } from './places';
import { startStorms } from './storms';
import { t } from './text';

const START = new Vector3(0, 0, -1700);
/** Where the ships wait for the storms to pass, and the way out. */
const FIRST = new Vector3(-350, 40, -450);
const SECOND = new Vector3(480, 0, 950);
const REFUGE = new Vector3(1350, 120, 1750);
const THIRD = new Vector3(420, -40, 2950);
const EXIT = new Vector3(-700, 80, 4000);
const SECOND_ROCK = shadeOver(SECOND, 200);
const COURSE = [START, FIRST, SECOND, REFUGE, THIRD, EXIT];

/** Free lanes for the freighters, which do not dodge. */
const LANES = COURSE.slice(1).flatMap((end, i) => {
  const from = COURSE[i] ?? START;
  return Array.from({ length: 8 }, (_, k) => ({
    position: Vector3.Lerp(from, end, k / 7),
    radius: 190,
  }));
});
const ROCKS = [
  shadeOver(FIRST, 230),
  SECOND_ROCK,
  shadeOver(REFUGE, 260),
  shadeOver(THIRD, 210),
  { position: new Vector3(-900, -200, 1500), radius: 150 },
  { position: new Vector3(1500, 250, 200), radius: 130 },
];

/** Waits in the shadow until the wave that is due has burnt out. */
function* sitOut(m: Mission, storm: SolarStorm, wave: number): Script {
  m.goal(
    t('Nấp cùng đoàn tàu', 'Take cover with the convoy'),
    t(
      'Đoàn tàu chờ bão tan trong bóng đá',
      'The ships wait for the storm in the shadow of the rock',
    ),
  );
  yield () => storm.wave > wave || (storm.wave === wave && storm.phase === 'calm');
}

/** 3-1: three freighters that run from shadow to shadow. */
export const convoy: MissionDef = {
  id: '3-1',
  chapter: 3,
  kind: 'escort',
  title: t('Từ bóng râm tới bóng râm', 'From shadow to shadow'),
  briefing: t(
    'Ba tàu hàng chở người tị nạn phải băng qua Ember Forge. Cứ mỗi đợt bão mặt trời, chúng nấp sau một khối đá lớn. Giữ động cơ của chúng nguyên vẹn: tàu nào chậm lại sẽ bị thiêu ngoài trời.',
    'Three freighters full of refugees have to cross Ember Forge. For each solar storm they hide behind a large rock. Keep their engines whole: a ship that falls behind burns in the open.',
  ),
  goal: t(
    'Hộ tống ba tàu hàng qua bão mặt trời',
    'Escort three freighters through the solar storms',
  ),
  threats: ['alien_drone', 'alien_interceptor', 'alien_bomber'],
  extras: ['ship_freighter'],
  bonus: t('Đưa cả ba tàu tới nơi', 'Bring all three ships through'),
  reward: 230,
  start: { position: new Vector3(150, 60, -2100), yaw: 0 },
  stations: [{ id: 'fuel', service: 'fuel', position: new Vector3(700, 80, -1500), yaw: 2.4 }],
  clearings: [
    { position: new Vector3(150, 60, -2100), radius: 420 },
    ...COURSE.map((position) => ({ position, radius: 300 })),
  ],
  landmarks: [
    ...ROCKS,
    ...rubble('convoy', new Vector3(300, 0, 900), 1700, 70, [
      ...ROCKS,
      ...LANES,
      { position: new Vector3(150, 60, -2100), radius: 300 },
      { position: new Vector3(700, 80, -1500), radius: 400 },
    ]),
  ],
  *script(m) {
    const { world } = m;
    const places = [new Vector3(-75, 0, 50), new Vector3(75, 25, 50), new Vector3(0, -25, -75)];
    const ships = places.map((place) => {
      const ship = new Freighter({ speed: 54, toughness: 1.65 });
      ship.teleport(START.add(place));
      return world.spawn(ship);
    });
    const fleet = new Convoy(ships, places);
    // One name for the whole group: three of them would cover each other.
    const center = START.clone();
    m.mark(center, 'objective', t('Đoàn tàu', 'Convoy'));
    for (const ship of ships) m.mark(ship, 'ally');
    m.watch(() => {
      fleet.centerToRef(center);
    });
    m.loseWhen(
      () => fleet.alive.length < 2,
      t('Đoàn tàu đã mất hai chiếc', 'The convoy lost two of its ships'),
    );
    const storm = startStorms(m, { first: 24, calm: 34, warning: 12, burn: 8 });
    const prey = (): Freighter | undefined => fleet.alive[world.rng.int(0, fleet.alive.length - 1)];

    yield 1;
    m.say(
      'commander',
      t(
        'Ba chiếc Ash, Birch và Cedar. Chúng không có súng, chỉ có bạn. Đi thôi.',
        'Ash, Birch and Cedar. They have no guns. They have you. Move out.',
      ),
      7,
    );
    m.goal(
      t('Hộ tống tới khối đá đầu tiên', 'Escort them to the first rock'),
      t('Đừng để địch bắn hỏng động cơ', 'Do not let anyone hit their engines'),
    );
    fleet.sailTo(FIRST);
    yield 6;
    m.drones(6, new Vector3(1000, 200, -700), prey());
    yield () => fleet.hasArrived;
    yield sitOut(m, storm, 1);

    m.goal(
      t('Tới khối đá thứ hai', 'On to the second rock'),
      t('Chặn địch trước khi chúng tới đoàn tàu', 'Stop them before they reach the ships'),
    );
    m.say(
      'trader',
      t(
        'Mũi tàu còn bốc khói, nhưng vẫn chạy tốt. Đi tiếp!',
        'Bow is smoking, but she runs. On we go!',
      ),
    );
    fleet.sailTo(SECOND);
    m.interceptors(2, new Vector3(-900, 250, 700), prey());
    m.drones(6, new Vector3(1300, 100, 600), prey());
    yield () => Vector3.Distance(fleet.centerToRef(center), SECOND) < 420;

    // The turn: the shadow they are heading for is blown to pieces.
    const rock = [...world.obstacles.near(SECOND_ROCK.position, 10)].find(
      ({ radius }) => radius === SECOND_ROCK.radius,
    );
    if (rock) world.damageObstacle(rock, Infinity);
    world.events.emit('blast', {
      position: SECOND_ROCK.position.clone(),
      radius: 420,
      damage: 'explosive',
    });
    // Far enough to be met on the way, and each with a ship of its own in its sights.
    const bombers = fleet.alive
      .slice(0, 2)
      .flatMap((ship, i) =>
        m.squad(1, () => new Bomber(), SECOND.add(new Vector3(i * 260 - 600, 260, 1500)), ship),
      );
    m.say(
      'scout',
      t(
        'Bomber vừa thổi bay chỗ nấp! Đổi hướng sang khối đá phía đông, nhanh!',
        'Bombers just blew up our cover! Change course to the rock in the east, quickly!',
      ),
      7,
    );
    m.goal(
      t('Chạy tới chỗ nấp mới', 'Run for the new shelter'),
      t(
        'Bão sắp tới, và Bomber bám theo đoàn tàu',
        'The storm is coming, and the Bombers are after the ships',
      ),
    );
    fleet.sailTo(REFUGE);
    storm.hasten(world);
    yield () => fleet.hasArrived;
    yield sitOut(m, storm, storm.wave);
    yield m.gone(bombers);

    m.goal(
      t('Tới khối đá cuối cùng', 'On to the last rock'),
      t('Tiêm kích đang tới từ phía trước', 'Fighters are coming in from ahead'),
    );
    fleet.sailTo(THIRD);
    m.interceptors(2, new Vector3(-500, 300, 2900), prey());
    yield () => fleet.hasArrived;
    yield sitOut(m, storm, storm.phase === 'calm' ? storm.wave + 1 : storm.wave);

    m.goal(
      t('Chặng cuối', 'The last leg'),
      t('Đưa đoàn tàu tới điểm nhảy', 'Bring the convoy to the jump point'),
      () => 1 - Math.min(1, Vector3.Distance(fleet.centerToRef(center), EXIT) / 1540),
    );
    m.mark(EXIT, 'objective', t('Điểm nhảy', 'Jump point'));
    fleet.sailTo(EXIT);
    m.interceptors(2, new Vector3(-1500, 200, 3300), prey());
    m.drones(8, new Vector3(300, -250, 4500), prey());
    yield () => fleet.hasArrived;
    m.bonusDone = fleet.alive.length === 3;
    m.say(
      'trader',
      t(
        'Bốn trăm người vừa thở phào cùng một lúc. Cảm ơn bạn.',
        'Four hundred people just breathed out at the same time. Thank you.',
      ),
    );
    yield 4;
  },
};
