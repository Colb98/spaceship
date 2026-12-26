import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Text } from '@/contracts/text';
import { LightningRod, RodRing } from '@/gameplay/enemies/LightningRod';
import { createRiderPair } from '@/gameplay/enemies/StormRider';
import type { RiderBrief, StormRider } from '@/gameplay/enemies/StormRider';
import { GasCollector } from '@/gameplay/GasCollector';
import { Storm } from '@/gameplay/hazards/Storm';
import type { ArcPlan, CloudPlan } from '@/gameplay/hazards/Storm';
import type { Mission, MissionDef } from '@/gameplay/Mission';
import type { Script } from '@/gameplay/Script';
import { StormGate } from '@/gameplay/StormGate';

import { TWINS } from './boss';

const t = (vi: string, en: string): Text => ({ vi, en });
const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** Brings a pair of Stormcallers in, one on each side of a place. */
function riders(m: Mission, place: Vector3, brief?: RiderBrief): [StormRider, StormRider] {
  const pair = createRiderPair(brief);
  for (const [index, ship] of pair.entries()) {
    m.enter(ship, place.add(at(index === 0 ? 130 : -130, 0, 0)));
  }
  return pair;
}

function addStorm(m: Mission, storm: Storm): Storm {
  m.world.hazards.push(storm);
  return storm;
}

/** Legs of the course, from relay to relay. */
const LEGS: readonly (readonly Vector3[])[] = [
  [
    at(0, 0, -1900),
    at(-420, 120, -1000),
    at(-1050, -60, -200),
    at(-900, 160, 700),
    at(-1500, 60, 1500),
  ],
  [
    at(-1500, 60, 1500),
    at(-2300, -120, 1000),
    at(-2900, 100, 150),
    at(-2550, 300, -800),
    at(-1700, 120, -1350),
    at(-1000, -150, -2100),
  ],
  [
    at(-1000, -150, -2100),
    at(0, -60, -2800),
    at(900, 140, -2450),
    at(1500, -80, -1650),
    at(1350, 160, -800),
    at(650, 40, -250),
  ],
  [
    at(650, 40, -250),
    at(250, 260, 600),
    at(-300, 120, 1300),
    at(300, -60, 1850),
    at(1150, 120, 1400),
    at(1500, 40, 500),
  ],
];
const GATE_SPACING = 520;

interface GatePlace {
  position: Vector3;
  direction: Vector3;
}

/** Gates along a smooth curve through the points of a leg, at even distances. */
function gatesAlong(points: readonly Vector3[]): GatePlace[] {
  const line: Vector3[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const [b, c] = [points[i], points[i + 1]];
    if (!b || !c) continue;
    const [a, d] = [points[i - 1] ?? b, points[i + 2] ?? c];
    for (let k = 0; k < 20; k++) line.push(Vector3.CatmullRom(a, b, c, d, k / 20));
  }
  const gates: GatePlace[] = [];
  let walked = 0;
  for (let i = 1; i < line.length; i++) {
    const [from, to] = [line[i - 1], line[i]];
    if (!from || !to) continue;
    walked += Vector3.Distance(from, to);
    if (walked < GATE_SPACING * (gates.length + 0.6)) continue;
    gates.push({ position: to, direction: to.subtract(from).normalize() });
  }
  return gates;
}

const COURSE = LEGS.map(gatesAlong);
const RELAYS = LEGS.map((leg) => leg[leg.length - 1] ?? Vector3.Zero());
const RELAY_RANGE = 140;
const RELAY_SECONDS = 6;

/** A thunderhead beside every second gate of a leg. It strikes the gate, which is of metal. */
function courseClouds(leg: number): CloudPlan[] {
  return (COURSE[leg] ?? []).flatMap(({ position, direction }, index) => {
    if (index % 2 === 0) return [];
    const side = Vector3.Cross(Vector3.UpReadOnly, direction).normalize();
    const reach = index % 4 === 1 ? 330 : -330;
    return [
      {
        at: position.add(side.scale(reach)).add(at(0, 120, 0)),
        radius: 130,
        charge: (index * 0.37) % 0.8,
        gain: 0.17 + leg * 0.02,
      },
    ];
  });
}

/** 7-1: a race through the gates of a course, between the strikes. */
const race: MissionDef = {
  id: '7-1',
  chapter: 7,
  kind: 'race',
  title: t('Đua giữa bão sét', 'Race the storm'),
  briefing: t(
    'Mặt trận bão sắp nuốt trạm khí. Mang bốn bộ kích hoạt tới bốn trạm tiếp sóng, bay qua từng cổng theo thứ tự. Sét đánh vào vật kim loại lớn nhất ở gần, và ở đây đó là các cổng.',
    'The storm front is about to swallow the gas works. Carry four igniters to four relays, through every gate in order. Lightning goes for the largest metal object nearby, and out here that is the gates.',
  ),
  goal: t('Qua mọi cổng trước khi hết giờ', 'Fly every gate before the time runs out'),
  threats: ['alien_stormcaller'],
  bonus: t('Về đích khi còn trên 25 giây', 'Finish with more than 25 seconds left'),
  reward: 310,
  start: { position: at(0, 0, -2600), yaw: 0 },
  stations: [{ id: 'fuel', service: 'fuel', position: at(700, 60, -3300), yaw: 0.2 }],
  clearings: [
    { position: at(0, 0, -2600), radius: 450 },
    ...COURSE.flat().map(({ position }) => ({ position, radius: 210 })),
    ...RELAYS.map((position) => ({ position, radius: 260 })),
  ],
  *script(m) {
    const { world, player } = m;
    const grace = m.difficulty === 'easy' ? 1.35 : 1;
    let limit = world.time + 38 * grace;
    m.deadline = limit;
    m.loseWhen(() => world.time > limit, t('Bão đã đuổi kịp bạn', 'The storm caught up with you'));
    const total = COURSE.flat().length;
    let passed = 0;
    const storm = addStorm(m, new Storm({ clouds: courseClouds(0) }));
    m.say(
      'commander',
      t(
        'Qua từng cổng, theo thứ tự. Thấy vệt đỏ vào cổng thì chờ nó đánh xong, hoặc lao qua trước.',
        'Every gate, in order. If a red line points at one, wait for the strike or beat it.',
      ),
      8,
    );
    const outline = t(
      'Cổng cho thời gian, trạm tiếp sóng cho nhiên liệu',
      'Gates give time, relays give fuel',
    );
    for (const [leg, places] of COURSE.entries()) {
      m.goal(
        t(`Chặng ${String(leg + 1)} trên 4`, `Leg ${String(leg + 1)} of 4`),
        outline,
        () => passed / total,
      );
      if (leg > 0) {
        const fresh = new Storm({ clouds: courseClouds(leg) });
        storm.clouds.splice(0, storm.clouds.length, ...fresh.clouds);
      }
      if (leg === 2) {
        m.say(
          'scout',
          t(
            'Stormcaller bám đuôi! Kệ chúng, giữ tốc độ. Đừng bay vào giữa hai chiếc.',
            'Stormcallers on your tail! Leave them, keep your speed. Never fly between the two.',
          ),
          7,
        );
        riders(m, m.around(-700, 0, 120));
      }
      if (leg === 3) {
        storm.gusts = { calm: [3, 6], push: 200 };
        m.say(
          'engineer',
          t(
            'Gió giật tới rồi! Các cổng đang lắc. Bù lái ngang bằng A và D.',
            'Here come the gusts! The gates are swinging. Hold against it with A and D.',
          ),
          7,
        );
      }
      const gates = places.map(({ position, direction }) => {
        const gate = new StormGate(position, direction);
        if (leg === 3) gate.sway = 60;
        return world.spawn(gate);
      });
      for (const gate of gates) {
        const marker = m.mark(gate, 'objective', t('Cổng', 'Gate'));
        yield () => gate.isPassed;
        m.unmark(marker);
        passed++;
        limit += 5.6 * grace;
        m.deadline = limit;
      }
      const place = RELAYS[leg] ?? Vector3.Zero();
      const relay = m.prop('prop_relay', place, 24, 0.1);
      const marker = m.mark(
        relay,
        'objective',
        t('Trạm tiếp sóng: ở lại gần', 'Relay: stay close'),
      );
      let docked = 0;
      while (docked < RELAY_SECONDS) {
        yield 0.1;
        if (m.distanceTo(place) < RELAY_RANGE) docked += 0.1;
      }
      m.unmark(marker);
      limit += 9 * grace;
      m.deadline = limit;
      const { flight } = player;
      flight.fuel = Math.min(flight.stats.fuelCapacity, flight.fuel + 45);
      if (leg < COURSE.length - 1) {
        m.say(
          'engineer',
          t('Trạm này sáng rồi. Đi tiếp!', 'That relay is lit. On to the next!'),
          4,
        );
        for (const gate of gates) world.vanish(gate);
      }
    }
    m.bonusDone = limit - world.time > 25;
    m.deadline = null;
    storm.isActive = false;
    m.say(
      'trader',
      t(
        'Cả bốn trạm đã sáng, khí lại chảy. Chưa ai bay đường đó mà còn nguyên cánh!',
        'All four relays lit, and the gas flows. Nobody ever flew that course and kept both wings!',
      ),
    );
    yield 3;
  },
};

const COLLECTORS = [at(-800, 0, 250), at(750, 70, 150), at(-30, -90, 1250)] as const;
const FILL_SECONDS = 215;

/** 7-2: keep the lightning off three gas collectors until their tanks are full. */
const collectors: MissionDef = {
  id: '7-2',
  chapter: 7,
  kind: 'defend',
  title: t('Bảo vệ giàn thu khí', 'Hold the gas collectors'),
  briefing: t(
    'Ba giàn thu khí cần vài phút để đầy bồn. Stormcaller nạp điện cho đám mây phía trên để sét đánh xuống giàn. Hạ chúng, hoặc bay xuyên qua mây để hút hết điện vào khiên của bạn. Rồi né, vì tia sét sẽ tìm bạn.',
    'Three gas collectors need a few minutes to fill their tanks. Stormcallers charge the clouds above so that lightning strikes them. Shoot the callers, or fly through a cloud and drink its charge into your shield. Then dodge, for the bolt will come for you.',
  ),
  goal: t(
    'Giữ ít nhất hai giàn tới khi đầy bồn',
    'Keep at least two collectors until the tanks fill',
  ),
  threats: ['alien_stormcaller', 'alien_drone', 'alien_interceptor'],
  bonus: t('Giữ được cả ba giàn', 'Keep all three collectors'),
  reward: 330,
  start: { position: at(0, 120, -1500), yaw: 0 },
  stations: [{ id: 'repair', service: 'repair', position: at(0, -60, -2300), yaw: 0 }],
  clearings: [
    { position: at(0, 120, -1500), radius: 450 },
    ...COLLECTORS.map((position) => ({ position, radius: 750 })),
  ],
  *script(m) {
    const { world } = m;
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    const towers = COLLECTORS.map((place, index) => {
      const tower = world.spawn(new GasCollector(place, index * 2.1));
      const number = String(index + 1);
      m.mark(tower, 'ally', t(`Giàn ${number}`, `Collector ${number}`));
      return tower;
    });
    const storm = addStorm(
      m,
      new Storm({
        clouds: COLLECTORS.map((place) => ({
          at: place.add(at(0, 330, 0)),
          radius: 165,
          gain: 0.006,
        })),
      }),
    );
    const standing = (): number => towers.filter(({ isAlive }) => isAlive).length;
    m.loseWhen(() => standing() < 2, t('Đã mất hai giàn thu khí', 'Two collectors were lost'));
    let fill = 0;
    m.goal(
      t('Chờ đầy bồn', 'Until the tanks are full'),
      t('Bay vào đám mây đang sáng để hút điện của nó', 'Fly into a glowing cloud to drain it'),
      () => fill,
    );
    m.say(
      'trader',
      t(
        'Khí đang chảy! Nếu mây trên đầu bọn tôi sáng rực, làm ơn bay vào hút bớt điện!',
        'The gas is flowing! If the cloud above us starts to glow, please fly in and drink it!',
      ),
      9,
    );
    /** Lets the tanks fill, and waits for a share of it. */
    const filled = (share: number): Script =>
      (function* (): Script {
        while (fill < share) {
          yield 0.2;
          fill += ((0.2 / FILL_SECONDS) * standing()) / 3;
        }
      })();
    const caller = (index: number, toughness = 1.4): StormRider[] => {
      const cloud = storm.clouds[index];
      return cloud ? riders(m, cloud.position.add(at(0, 420, 900)), { cloud, toughness }) : [];
    };

    yield* filled(0.03);
    caller(0);
    m.say(
      'scout',
      t(
        'Hai chiếc đang nạp điện cho mây trên giàn 1!',
        'Two of them are charging the cloud over 1!',
      ),
    );
    yield* filled(0.18);
    m.drones(6, at(1900, 200, 700), towers[1]);
    yield* filled(0.32);
    caller(2);
    m.say('scout', t('Giờ tới giàn 3! Phía xa.', 'Collector 3 now! The far one.'));
    yield* filled(0.46);
    m.interceptors(m.difficulty === 'easy' ? 2 : 3, at(-1700, 300, 900), towers[0]);

    // The turn: the front arrives, and the weather itself turns on the collectors.
    yield* filled(0.55);
    storm.gusts = { calm: [6, 10], push: 170 };
    for (const cloud of storm.clouds) cloud.gain = 0.024;
    m.say(
      'commander',
      t(
        'Mặt trận bão tới rồi. Mây tự nạp điện! Bay vòng, hút từng đám một.',
        'The front is here. The clouds charge by themselves! Make rounds, drain one after the other.',
      ),
      8,
    );
    yield* filled(0.68);
    caller(1);
    yield* filled(0.8);
    caller(0, 1.2);
    m.drones(6, at(300, 500, 2300), towers[2]);
    if (m.difficulty !== 'easy') m.interceptors(2, at(-600, -300, 2300), towers[1]);
    m.say('trader', t('Gần đầy rồi! Cố thêm chút nữa!', 'Nearly full! Just a little longer!'));
    yield* filled(1);
    storm.gusts = null;
    for (const cloud of storm.clouds) cloud.gain = 0;
    m.bonusDone = standing() === 3;
    m.say(
      'trader',
      t(
        'Bồn đầy! Bọn tôi rút lên đây. Nợ bạn lần nữa.',
        'Tanks full! We are pulling out. We owe you again.',
      ),
    );
    yield 3.5;
  },
};

const CELLS = [at(-1500, 150, -300), at(100, -200, 1300), at(1700, 220, -100)] as const;
const EYE = at(150, 60, 150);

/** Clouds around a place, and lightning between them that fences it in. */
function cell(place: Vector3): CloudPlan[] {
  return [
    { at: place.add(at(-330, 180, -230)), radius: 140, charge: 0.3, gain: 0.02 },
    { at: place.add(at(350, 120, -150)), radius: 140, charge: 0.5, gain: 0.02 },
    { at: place.add(at(20, -190, 380)), radius: 140, charge: 0.1, gain: 0.02 },
  ];
}
const CELL_ARCS: ArcPlan[] = [0, 1, 2].flatMap((index) => [
  { between: [index * 3, index * 3 + 1], period: 7.5, offset: 3 + index } as const,
  { between: [index * 3 + 1, index * 3 + 2], period: 7.5, offset: 5.5 + index } as const,
]);

/** Drones around the second and the third pair. */
const SWARM = { easy: 4, normal: 5, hard: 8 } as const;

/** 7-3: hunt pairs of Stormcallers; whoever is left alone runs to the next pair. */
const hunt: MissionDef = {
  id: '7-3',
  chapter: 7,
  kind: 'assault',
  title: t('Săn Stormcaller', 'Hunt the Stormcallers'),
  briefing: t(
    'Ba cặp Stormcaller giữ ba ổ bão. Một cặp chỉ mạnh khi đủ đôi, nhưng chiếc sống sót sẽ chạy sang cặp kế tiếp và làm cho cặp đó mạnh hơn. Hạ cả hai gần như cùng lúc.',
    'Three pairs of Stormcallers hold three storm cells. A pair is only strong together, but a survivor runs to the next pair and makes that one stronger. Bring both down at almost the same time.',
  ),
  goal: t('Quét sạch ba ổ bão, rồi hạ kẻ cầm đầu', 'Clear three storm cells, then their leader'),
  threats: ['alien_stormcaller', 'alien_drone'],
  bonus: t('Không để chiếc nào chạy thoát sang cặp khác', 'Let none of them reach another pair'),
  reward: 350,
  start: { position: at(-300, 0, -2400), yaw: 0 },
  stations: [{ id: 'repair', service: 'repair', position: at(500, 60, -2700), yaw: -0.2 }],
  clearings: [
    { position: at(-300, 0, -2400), radius: 450 },
    ...CELLS.map((position) => ({ position, radius: 750 })),
    { position: EYE, radius: 700 },
  ],
  *script(m) {
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    addStorm(m, new Storm({ clouds: CELLS.flatMap(cell), arcs: CELL_ARCS }));
    const groups = CELLS.map((place) => riders(m, place, { toughness: 2.4 }));
    // They keep to their cells until somebody comes for them.
    for (const [index, pair] of groups.entries()) {
      const place = CELLS[index];
      for (const ship of pair) ship.guards = place ?? null;
    }
    const all = groups.flat();
    let escapes = 0;
    m.bonusDone = true;
    yield 1;
    m.say(
      'commander',
      t(
        'Đánh cân cả hai chiếc trong mỗi cặp. Chiếc lẻ đôi sẽ bỏ chạy sang cặp khác.',
        'Wear down both of a pair evenly. One that is left alone runs for the next pair.',
      ),
      8,
    );
    for (const [index, pair] of groups.entries()) {
      const place = CELLS[index] ?? EYE;
      const next = CELLS[index + 1] ?? EYE;
      const number = String(index + 1);
      const here = m.mark(place, 'objective', t(`Ổ bão ${number}`, `Storm cell ${number}`));
      m.goal(
        t(`Ổ bão ${number} trên 3`, `Storm cell ${number} of 3`),
        t('Hạ cả hai trước khi một chiếc chạy thoát', 'Get both before one runs away'),
        m.share(all),
      );
      yield () => m.distanceTo(place) < 900 || m.gone(pair)();
      m.unmark(here);
      for (const ship of all) if (ship.guards === place) ship.guards = null;
      // The first pair flies alone. Word gets around, and the others are ready.
      if (index > 0) m.drones(SWARM[m.difficulty], place.add(at(-300, 260, 420)));
      const present = all.filter((ship) => ship.isAlive && ship.guards === null);
      let hasWarned = false;
      yield () => {
        const alive = present.filter(({ isAlive }) => isAlive);
        const [last] = alive;
        if (alive.length === 1 && last && !last.isRunning && index < groups.length - 1) {
          last.refuge ??= next.clone();
          if (!hasWarned) {
            hasWarned = true;
            m.say(
              'scout',
              t(
                'Nó bỏ chạy! Chặn nó trước khi nhập bọn!',
                'It runs! Stop it before it joins the others!',
              ),
              5,
            );
          }
        }
        if (last?.hasJoined) {
          escapes++;
          return true;
        }
        return alive.length === 0;
      };
      if (index < groups.length - 1) yield 2;
    }
    yield m.gone(all);

    m.bonusFailed = escapes > 0;
    m.say(
      'alien',
      t(
        'Các ngươi dập được tia chớp... thử dập cơn bão xem.',
        'You put out sparks... now try the storm.',
      ),
      6,
    );
    yield 3;
    // The turn: the leader waited in the eye, and it does not come alone.
    const [leader, second] = riders(m, EYE.add(at(0, 260, 500)), { toughness: 5.5 });
    leader.scrap = 45;
    m.mark(leader, 'elite', t('Kẻ cầm đầu', 'Leader'));
    m.mark(second, 'elite', t('Kẻ cầm đầu', 'Leader'));
    addStorm(
      m,
      new Storm({
        clouds: cell(EYE).map((cloud) => ({ ...cloud, gain: 0.05 })),
        gusts: { calm: [6, 10], push: 170 },
      }),
    );
    m.drones(6, EYE.add(at(300, 200, 700)));
    if (m.difficulty === 'hard') m.drones(6, EYE.add(at(-600, -200, 500)));
    const chiefs = [leader, second];
    m.goal(
      t('Hạ cặp cầm đầu', 'Bring down the leaders'),
      t(
        'Hạ lẻ một chiếc, chiếc kia sẽ gọi thêm quân',
        'Kill only one, and the other calls for help',
      ),
      () => 1 - (leader.parts.conditionOf('hull') + second.parts.conditionOf('hull')) / 2,
    );
    yield () => chiefs.some(({ isAlive }) => !isAlive);
    if (!m.gone(chiefs)()) {
      m.say('scout', t('Còn một chiếc! Nó gọi thêm tới.', 'One left! It is calling for more.'));
      const [helper] = riders(m, m.around(1100, 400, 200));
      const survivor = chiefs.find(({ isAlive }) => isAlive);
      if (survivor) {
        survivor.partner = helper;
        survivor.hasJoined = true;
      }
    }
    yield m.gone(chiefs);
    m.say('commander', t('Trời yên rồi. Săn đẹp lắm.', 'The sky is quiet. Good hunting.'));
    yield 3;
  },
};

const RODS = [at(-650, 0, -250), at(-520, 90, 850), at(640, -60, 980), at(760, 60, -150)] as const;

/** 7-4: destroy the towers that hand the lightning around, each in the moment it lies open. */
const rods: MissionDef = {
  id: '7-4',
  chapter: 7,
  kind: 'sabotage',
  title: t('Phá tháp dẫn sét', 'Break the lightning rods'),
  briefing: t(
    'Bốn tháp chuyền sét cho nhau để rèn thứ gì đó trong bão. Vòng cổ của tháp kín mít, chỉ mở vài giây ngay sau khi tia sét rời khỏi nó. Đi theo tia sét quanh vòng.',
    'Four towers hand lightning around to forge something in the storm. Their collars are sealed, and open for a few seconds right after the lightning has left. Follow it around the ring.',
  ),
  goal: t('Phá cả bốn tháp dẫn sét', 'Destroy all four lightning rods'),
  threats: ['alien_lightning_rod', 'alien_stormcaller', 'alien_drone', 'alien_interceptor'],
  bonus: t('Xong trong vòng năm phút', 'Finish within five minutes'),
  reward: 380,
  start: { position: at(0, 40, -2000), yaw: 0 },
  stations: [{ id: 'repair', service: 'repair', position: at(-500, -40, -2500), yaw: 0.2 }],
  clearings: [
    { position: at(0, 40, -2000), radius: 450 },
    { position: at(50, 20, 350), radius: 1500 },
  ],
  *script(m) {
    const { world } = m;
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    const started = world.time;
    const towers = RODS.map((place) => {
      const rod = new LightningRod();
      m.enter(rod, place);
      rod.rotation.set(0, 0, 0, 1);
      m.mark(rod, 'elite', t('Tháp dẫn sét', 'Lightning rod'));
      return rod;
    });
    const ring = new RodRing(towers);
    world.hazards.push(ring);
    const storm = addStorm(m, new Storm({ clouds: [] }));
    m.goal(
      t('Phá các tháp', 'Destroy the towers'),
      t('Vòng cổ mở ra ngay sau khi sét rời tháp', 'Collars open right after the lightning leaves'),
      m.share(towers),
    );
    yield 1;
    m.say(
      'engineer',
      t(
        'Nhìn đường đỏ giữa hai tháp: nó đánh xong, tháp phía sau sẽ hở. Bám theo nó!',
        'Watch the red line between two towers: once it has struck, the one behind it lies open.',
      ),
      9,
    );
    m.drones(6, at(0, 260, 700));
    yield m.gone(towers, 3);
    m.say(
      'scout',
      t('Một tháp đổ! Chúng gọi Stormcaller tới giữ.', 'One down! They called in Stormcallers.'),
    );
    riders(m, at(200, 400, 1800), { toughness: 1.2 });
    yield m.gone(towers, 2);

    // The turn: two towers cannot hold all of it, so they vent, and the clouds join in.
    ring.isVenting = true;
    const extra = new Storm({
      clouds: [
        { at: at(0, 420, 350), radius: 160, gain: 0.07 },
        { at: at(-900, 300, 350), radius: 150, gain: 0.05, charge: 0.4 },
        { at: at(1050, 320, 420), radius: 150, gain: 0.05, charge: 0.2 },
      ],
      gusts: { calm: [7, 11], push: 160 },
    });
    storm.isActive = false;
    addStorm(m, extra);
    m.say(
      'engineer',
      t(
        'Hai tháp không giữ nổi ngần ấy điện! Chúng xả ra xung quanh trước khi mở. Đừng đứng sát.',
        'Two towers cannot hold that much! They vent it all around before they open. Keep back.',
      ),
      8,
    );
    m.interceptors(1, at(-1500, 300, 1300));
    yield m.gone(towers, 1);
    m.say(
      'commander',
      t('Tháp cuối cùng. Chờ nó xả rồi lao vào!', 'The last one. Let it vent, then go in!'),
    );
    m.drones(4, at(900, 300, 1600));
    yield m.gone(towers);
    extra.isActive = false;
    m.bonusDone = world.time - started < 300;
    m.say(
      'scientist',
      t(
        'Thứ chúng rèn trong bão... là một cặp. Và cả hai vừa thức dậy.',
        'What they were forging in the storm... is a pair. And both of them just woke up.',
      ),
    );
    yield 4;
  },
};

export const CHAPTER_7: readonly MissionDef[] = [race, collectors, hunt, rods, TWINS];
