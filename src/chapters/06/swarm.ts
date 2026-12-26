import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Ring } from '@/gameplay/Derelict';
import { HeatTrace, ReactorWreck, SwarmLeech } from '@/gameplay/HeatTrace';
import type { Landmark, Mission, MissionDef, MissionMarker } from '@/gameplay/Mission';
import type { Script } from '@/gameplay/Script';

import { startPulsar } from './pulsar';
import { t } from './text';

const START = new Vector3(0, 40, -2400);
/** Dead tankers with a cell of fuel each. */
const TANKERS = [
  new Vector3(-420, 40, -1050),
  new Vector3(650, 120, 150),
  new Vector3(-550, -60, 1250),
] as const;
const REACTORS = [
  new Vector3(60, 160, -800),
  new Vector3(1250, 40, 420),
  new Vector3(-50, 120, 700),
  new Vector3(-1150, 60, 1650),
  new Vector3(500, -40, 2150),
];
const GATE = new Vector3(250, 60, 3400);
const SPARE = [new Vector3(900, 160, 2700), new Vector3(-500, -80, 2850)];
const HULKS: readonly Landmark[] = [
  ...TANKERS.map((place, i) => ({
    position: place.add(new Vector3(i === 1 ? 190 : -190, 30, 60)),
    radius: 105,
    surface: 'metal' as const,
  })),
  { position: new Vector3(150, 60, 1500), radius: 125, surface: 'metal' },
  { position: new Vector3(-200, 0, 2300), radius: 120, surface: 'metal' },
  { position: GATE.add(new Vector3(-330, 90, 120)), radius: 130, surface: 'metal' },
];
/** Fuel on board at the start, in a cell, and needed for the jump. */
const START_FUEL = 34;
const CELL_FUEL = 24;
const JUMP_FUEL = 60;
const PICK_UP_RANGE = 88;
const GATE_RANGE = 120;
/** Fuel per second that the gate itself gives to a ship that is short of it. */
const TRICKLE = 1.4;
const CHARGE_SECONDS = 18;
/** Metres within which a reactor is worth shooting as bait. */
const BAIT_RANGE = 1300;

function sleepers(m: Mission, bed: Vector3, count: number): SwarmLeech[] {
  return Array.from({ length: count }, (_, i) =>
    m.world.spawn(new SwarmLeech(bed, i + Math.round(bed.x)).settle()),
  );
}

/** Flies to a cell of fuel and takes it on board. */
function* fetchCell(m: Mission, place: Vector3): Script {
  const { flight } = m.player;
  const cell = m.prop('prop_fuel_cell', place, 7);
  const marker = m.mark(
    cell,
    'objective',
    t('Bình nhiên liệu: bay sát để lấy', 'Fuel cell: fly close'),
  );
  yield () => m.distanceTo(place) < PICK_UP_RANGE;
  m.unmark(marker);
  flight.fuel = Math.min(flight.stats.fuelCapacity, flight.fuel + CELL_FUEL);
  m.world.events.emit('pickupCollected', {
    pickupId: cell.id,
    kind: 'repairKit',
    amount: 0,
    position: place.clone(),
  });
  m.world.vanish(cell);
}

/** 6-3: a swarm that smells heat, and a tank that has to be full at the end. */
export const swarm: MissionDef = {
  id: '6-3',
  chapter: 6,
  kind: 'recon',
  title: t('Thoát bầy Leech', 'Out of the swarm'),
  briefing: t(
    'Bạn gần cạn nhiên liệu giữa một bầy Leech đang ngủ. Chúng không thấy gì, chỉ ngửi thấy hơi nóng: bay chậm và đừng bắn thì chúng ngủ yên. Lấy nhiên liệu từ các tàu chở dầu chết. Nếu chúng thức, bắn một lò phản ứng cũ: ngọn lửa đó nóng hơn bạn nhiều.',
    'You are almost out of fuel in the middle of a sleeping swarm of Leeches. They see nothing, they smell heat: fly slowly, hold your fire, and they sleep on. Take fuel from the dead tankers. If they wake, shoot an old reactor: that fire is much hotter than you are.',
  ),
  goal: t('Gom đủ nhiên liệu rồi nhảy khỏi đây', 'Collect enough fuel and jump out'),
  threats: ['alien_leech'],
  extras: ['prop_fuel_cell', 'prop_reactor', 'prop_jump_gate'],
  bonus: t('Nhảy với bình nhiên liệu trên 80%', 'Jump with more than 80% fuel'),
  reward: 330,
  start: { position: START, yaw: 0 },
  stations: [],
  clearings: [
    { position: START, radius: 420 },
    ...TANKERS.map((position) => ({ position, radius: 330 })),
    ...REACTORS.map((position) => ({ position, radius: 130 })),
    ...SPARE.map((position) => ({ position, radius: 130 })),
    ...HULKS.map(({ position, radius }) => ({ position, radius: radius + 60 })),
    { position: GATE, radius: 300 },
  ],
  landmarks: HULKS,
  *script(m) {
    const { world, player } = m;
    const { flight } = player;
    flight.fuel = START_FUEL;
    const trace = new HeatTrace();
    world.hazards.push(trace);
    const beam = startPulsar(m, { first: 40, period: 24 });
    const reactors = REACTORS.map((place) => {
      const reactor = world.spawn(new ReactorWreck(place));
      reactor.rememberState();
      return reactor;
    });
    const crowd = m.difficulty === 'easy' ? 0.7 : 1;
    const nest = (place: Vector3, count: number): SwarmLeech[] =>
      sleepers(m, place, Math.round(count * crowd));
    nest(new Vector3(-180, 60, -1350), 5);
    nest(TANKERS[0].add(new Vector3(150, 40, 150)), 4);
    // Quiet for as long as they sleep: the autopilot keeps to it like a careful pilot.
    m.holdsFire = true;
    m.watch(() => {
      m.holdsFire = trace.hunters === 0;
    });
    const fuel = (): number => Math.min(1, flight.fuel / JUMP_FUEL);

    m.goal(
      t('Lấy bình nhiên liệu đầu tiên', 'Take the first fuel cell'),
      t('Ga thấp, đừng bắn: chúng đang ngủ', 'Low throttle, guns quiet: they are asleep'),
      fuel,
    );
    yield 0.5;
    m.say(
      'scout',
      t(
        'Chúng ở khắp nơi, và đang ngủ. Giảm ga, đừng bắn, đừng tăng tốc. Tàu nguội thì chúng tưởng bạn là xác tàu.',
        'They are everywhere, and asleep. Throttle down, no guns, no boost. A cold ship is just another wreck to them.',
      ),
      9,
    );
    // Awake they follow heat: the nearest cold reactor is what to shoot now.
    let bait: MissionMarker | null = null;
    m.watch(() => {
      let nearest: ReactorWreck | null = null;
      for (const reactor of reactors) {
        if (!reactor.isAlive || reactor.isBurning || trace.hunters < 2) continue;
        const gap = m.distanceTo(reactor.position);
        if (gap > BAIT_RANGE || (nearest && gap >= m.distanceTo(nearest.position))) continue;
        nearest = reactor;
      }
      if ((bait?.target ?? null) === nearest) return;
      if (bait) m.unmark(bait);
      bait = nearest && m.pointOut(nearest, t('Bắn để nhử chúng', 'Shoot it: they go for fire'));
    });
    let hasWoken = false;
    m.watch(() => {
      if (hasWoken || trace.hunters < 2) return;
      hasWoken = true;
      m.say(
        'engineer',
        t(
          'Chúng thức rồi! Bắn cái lò phản ứng cũ kia, chúng sẽ bỏ bạn mà lao vào ngọn lửa. Rồi tránh xa nó ra!',
          'They are awake! Shoot one of those old reactors: they will drop you and rush to the fire. Then keep well away from it!',
        ),
        8,
      );
    });
    yield fetchCell(m, TANKERS[0]);

    nest(TANKERS[1].add(new Vector3(-150, 0, -140)), 6);
    nest(new Vector3(150, 40, -350), 4);
    m.goal(
      t('Lấy bình thứ hai', 'Take the second cell'),
      t('Lò phản ứng cũ là mồi nhử và là bom', 'Old reactors are bait, and bombs'),
      fuel,
    );
    m.say(
      'scientist',
      t(
        'Tia sao neutron đốt cả Leech. Bầy nào ở ngoài sáng khi tia quét qua sẽ không còn là bầy nữa.',
        'The beam burns Leeches too. A swarm in the open when it comes round will not be a swarm for long.',
      ),
      7,
    );
    yield fetchCell(m, TANKERS[1]);

    nest(new Vector3(100, 0, 800), 5);
    m.goal(
      t('Lấy bình cuối cùng', 'Take the last cell'),
      t('Con tàu này im ắng quá...', 'That wreck is far too quiet...'),
      fuel,
    );
    yield fetchCell(m, TANKERS[2]);

    // The turn: the last tanker is the hive.
    const hive = TANKERS[2];
    const brood = Array.from({ length: Math.round(13 * crowd) }, (_, i) => {
      const leech = new SwarmLeech(player.position, i);
      const angle = i * 2.4;
      leech.teleport(
        hive.add(new Vector3(Math.cos(angle) * 90 - 190, 40 + (i % 4) * 22, Math.sin(angle) * 90)),
      );
      leech.isHunting = true;
      return world.spawn(leech);
    });
    world.events.emit('blast', { position: hive.clone(), radius: 90, damage: 'corrosive' });
    m.mark(GATE, 'objective', t('Cổng nhảy: ở lại gần', 'Jump gate: stay close'));
    const axis = GATE.subtract(TANKERS[2]).normalize();
    world.spawn(new Ring('prop_jump_gate', GATE, axis, 75, 6)).rememberState();
    m.goal(
      t('CHẠY! Tới cổng nhảy', 'RUN! To the jump gate'),
      t(
        'Cổng cần 60 đơn vị nhiên liệu, đừng đốt hết',
        'The gate needs 60 fuel, do not burn it all',
      ),
      fuel,
    );
    m.say(
      'scout',
      t(
        'Đó không phải tàu chở dầu, đó là TỔ của chúng! Chạy đi! Cả bầy thức dậy rồi!',
        'That was no tanker, that is their HIVE! Run! The whole swarm is awake!',
      ),
      7,
    );
    // Spare cells for whoever arrives with an empty tank.
    const spare = SPARE.map((place) => {
      const cell = m.prop('prop_fuel_cell', place, 7);
      m.mark(cell, 'station', t('Bình dự trữ', 'Spare cell'));
      return cell;
    });
    m.watch(() => {
      for (const cell of spare) {
        if (!cell.isAlive || m.distanceTo(cell.position) > PICK_UP_RANGE) continue;
        flight.fuel = Math.min(flight.stats.fuelCapacity, flight.fuel + CELL_FUEL);
        world.vanish(cell);
      }
    });
    yield () => m.distanceTo(GATE) < 1100;
    nest(GATE.add(new Vector3(300, -60, -300)), 6);

    let charge = 0;
    let isShort = false;
    while (charge < CHARGE_SECONDS) {
      yield 0.1;
      if (m.distanceTo(GATE) > GATE_RANGE) {
        charge = Math.max(0, charge - 0.05);
        continue;
      }
      const isEnough = flight.fuel >= JUMP_FUEL || charge > 0;
      if (isEnough) {
        if (charge === 0) {
          m.goal(
            t('Cổng đang nạp, giữ vị trí', 'The gate is charging, hold on'),
            t('Lăn để giũ Leech ra', 'Roll to shake them off'),
            () => charge / CHARGE_SECONDS,
          );
        }
        charge += 0.1;
        continue;
      }
      // Nobody is stranded here: the old collectors of the gate still give a little.
      flight.fuel += TRICKLE * 0.1;
      if (!isShort) {
        isShort = true;
        m.say(
          'engineer',
          t(
            'Chưa đủ nhiên liệu để nhảy! Tôi rót thêm từ cổng, nhưng chậm lắm. Có hai bình dự trữ gần đó, tôi đánh dấu rồi.',
            'Not enough fuel for the jump! I can feed you from the gate, but slowly. There are two spare cells nearby, I marked them.',
          ),
          7,
        );
      }
    }
    m.bonusDone = flight.fuel > flight.stats.fuelCapacity * 0.8;
    m.concludeGoals();
    beam.isActive = false;
    for (const leech of [...world.entities]) {
      if (leech instanceof SwarmLeech) world.destroy(leech);
    }
    world.events.emit('blast', { position: GATE.clone(), radius: 260, damage: 'electric' });
    m.say(
      'commander',
      t(
        `Nhảy thành công. ${String(brood.length)} con bám theo, và cổng đã giũ sạch từng con một.`,
        `Jump confirmed. ${String(brood.length)} of them came after you, and the gate shook off every single one.`,
      ),
      7,
    );
    yield 5;
  },
};
