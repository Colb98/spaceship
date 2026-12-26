import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { FireWave } from '@/gameplay/hazards/FireWave';
import { lookRotationToRef } from '@/gameplay/mathUtils';
import type { Mission, MissionDef, MissionMarker } from '@/gameplay/Mission';
import type { Prop } from '@/gameplay/Prop';
import type { Script } from '@/gameplay/Script';
import { directionToSun } from '@/gameplay/shade';

import { AWAY_FROM_SUN, rubble, shadeOver } from './places';
import { startStorms } from './storms';
import { t } from './text';

const START = new Vector3(0, 0, -2300);
/** Relays on the way towards the sun. */
const RELAYS = [
  new Vector3(-650, 80, -1000),
  new Vector3(750, 260, 300),
  new Vector3(-900, 120, 1900),
];
const ERUPTION = RELAYS[2] ?? START;
const PODS = 7;
/** Pods needed to win, and how close the ship has to come to pick one up. */
const PODS_NEEDED = 4;
const PICK_UP_RANGE = 85;
/** Across the direction of flight, level. */
const ACROSS = Vector3.Cross(Vector3.Up(), AWAY_FROM_SUN).normalize();

/** Places on the flight away from the sun, zigzag, so that the straight line saves no one. */
const POD_PLACES = Array.from({ length: PODS }, (_, i) =>
  ERUPTION.add(AWAY_FROM_SUN.scale(650 + i * 740))
    .add(ACROSS.scale(i % 2 === 0 ? 720 : -720))
    .add(new Vector3(0, [90, -60, 160, -140, 60, 120, -80][i] ?? 0, 0)),
);
const SHELTER = ERUPTION.add(AWAY_FROM_SUN.scale(6550));
const ANVIL = shadeOver(SHELTER, 390, 130);
/** Cover for the first, smaller flare. */
const FLARE_ROCK = shadeOver(new Vector3(350, 160, 700), 170);
/** Metres between the front and the ship when it breaks loose, and its speeds. */
const HEAD_START = 1200;
const WAVE_SPEED = 114;
const LAST_WAVE_SPEED = 125;
const POD_FUEL = 14;

/** A foretaste: one short wave of heat, to be sat out behind the rock next to the relay. */
function* flare(m: Mission): Script {
  const storm = startStorms(m, { first: 0, calm: 1e6, warning: 13, burn: 6 });
  m.goal(
    t('Nấp khỏi đợt loé đầu tiên', 'Take cover from the first flare'),
    t('Vào bóng của khối đá gần đó', 'Get into the shadow of the rock nearby'),
  );
  yield () => storm.wave === 1 && storm.phase === 'calm';
  storm.isActive = false;
  m.say(
    'engineer',
    t(
      'Đó mới chỉ là cái hắt hơi. Đọc nốt trạm cuối rồi rút!',
      'That was just a sneeze. Read the last relay and get out!',
    ),
  );
}

/** 3-4: into the sun, and back faster than its fire. */
export const wave: MissionDef = {
  id: '3-4',
  chapter: 3,
  kind: 'race',
  title: t('Chạy trước sóng lửa', 'Ahead of the fire'),
  briefing: t(
    'Mặt trời của Ember Forge sắp phun trào. Đọc số liệu ở ba trạm đo để biết còn bao lâu. Nếu nó nổ sớm, một bức tường lửa sẽ quét qua cả vùng: nhặt các khoang cứu hộ trên đường về và nấp sau khối đá Anvil.',
    'The sun of Ember Forge is about to erupt. Read three relays to learn how long we have. Should it go early, a wall of fire will sweep the area: pick up the escape pods on your way back and hide behind the rock called the Anvil.',
  ),
  goal: t(
    'Đọc ba trạm đo, cứu ít nhất bốn khoang, về tới Anvil',
    'Read three relays, save at least four pods, reach the Anvil',
  ),
  threats: ['alien_drone', 'alien_interceptor'],
  extras: ['prop_escape_pod', 'prop_relay'],
  bonus: t('Cứu cả bảy khoang cứu hộ', 'Save all seven escape pods'),
  reward: 290,
  start: { position: START, yaw: 0 },
  stations: [{ id: 'fuel', service: 'fuel', position: new Vector3(-750, 90, -2500), yaw: 0.4 }],
  clearings: [
    { position: START, radius: 420 },
    ...RELAYS.map((position) => ({ position, radius: 200 })),
    ...POD_PLACES.map((position) => ({ position, radius: 160 })),
  ],
  landmarks: [
    ANVIL,
    FLARE_ROCK,
    ...rubble('wave', ERUPTION.add(AWAY_FROM_SUN.scale(2900)), 2600, 130, [
      ANVIL,
      FLARE_ROCK,
      { position: START, radius: 320 },
      { position: new Vector3(-750, 90, -2500), radius: 420 },
      ...RELAYS.map((position) => ({ position, radius: 160 })),
      ...POD_PLACES.map((position) => ({ position, radius: 150 })),
    ]),
  ],
  *script(m) {
    const { world, player } = m;
    yield 1;
    m.say(
      'scientist',
      t(
        'Ba trạm đo nằm trên đường tới mặt trời. Bay sát từng trạm để tôi đọc số liệu.',
        'Three relays lie on the way to the sun. Fly close to each and I will read its data.',
      ),
      7,
    );
    let read = 0;
    m.goal(
      t('Đọc số liệu các trạm đo', 'Read the relays'),
      t('Bay sát trạm đo', 'Fly close to the relays'),
      () => read / RELAYS.length,
    );
    for (const [i, place] of RELAYS.entries()) {
      // The shield of a relay faces the sun.
      const relay = m.prop('prop_relay', place, 12, 0.25);
      lookRotationToRef(directionToSun(world), Vector3.UpReadOnly, relay.rotation);
      const name = t(`Trạm đo ${String(i + 1)}`, `Relay ${String(i + 1)}`);
      const marker = m.mark(place, 'objective', name);
      if (i === 1) m.drones(6, place.add(new Vector3(500, 160, 500)));
      yield () => m.distanceTo(place) < 160;
      m.unmark(marker);
      read++;
      if (i === 0) {
        m.say(
          'scientist',
          t(
            'Nhiệt độ lõi đang nhảy vọt. Tôi không thích con số này.',
            'The core temperature is jumping. I do not like this number.',
          ),
        );
        yield m.gone(m.interceptors(2, m.around(1000, 250, 100)));
      } else if (i === 1) {
        yield flare(m);
      }
    }

    m.goal(
      t('Giữ vị trí bên trạm cuối', 'Hold at the last relay'),
      t('Cần vài giây để đọc hết số liệu', 'Reading the numbers takes a few seconds'),
    );
    const last = m.mark(ERUPTION, 'objective', t('Trạm đo 3', 'Relay 3'));
    m.say(
      'scientist',
      t(
        'Khoan đi vội, đây là con số quan trọng nhất. Bốn... năm phút nữa. Không, đợi đã...',
        'Do not leave yet, this is the number that matters. Four... five minutes. No, wait...',
      ),
      8,
    );
    yield 11;
    m.unmark(last);

    // The turn: it goes early.
    const sun = directionToSun(world);
    const wave = new FireWave(world, ERUPTION.add(sun.scale(HEAD_START)), WAVE_SPEED, 12_000);
    world.hazards.push(wave);
    m.say(
      'commander',
      t(
        'NÓ NỔ RỒI! Quay đầu, chạy đi! Nhặt các khoang cứu hộ trên đường, mỗi khoang có nhiên liệu cho bạn.',
        'IT BLEW! Turn around and run! Pick up the escape pods on the way, each one has fuel for you.',
      ),
      8,
    );
    const pods = POD_PLACES.map((place) => {
      const pod = m.prop('prop_escape_pod', place, 7);
      return { pod, marker: m.mark(pod, 'objective', t('Khoang cứu hộ', 'Escape pod')) };
    });
    let saved = 0;
    let lost = 0;
    const settle = (pod: Prop, marker: MissionMarker, isSaved: boolean): void => {
      m.unmark(marker);
      if (isSaved) {
        saved++;
        const { flight } = player;
        flight.fuel = Math.min(flight.stats.fuelCapacity, flight.fuel + POD_FUEL);
        world.events.emit('pickupCollected', {
          pickupId: pod.id,
          kind: 'repairKit',
          amount: 0,
          position: pod.position.clone(),
        });
        pod.isAlive = false;
      } else {
        lost++;
        world.destroy(pod);
      }
    };
    m.watch(() => {
      for (let i = pods.length - 1; i >= 0; i--) {
        const entry = pods[i];
        if (!entry) continue;
        const isSaved = m.distanceTo(entry.pod.position) < PICK_UP_RANGE;
        if (!isSaved && wave.leadOf(entry.pod.position) > 0) continue;
        pods.splice(i, 1);
        settle(entry.pod, entry.marker, isSaved);
      }
    });
    m.loseWhen(
      () => lost > PODS - PODS_NEEDED,
      t('Quá nhiều khoang cứu hộ đã bị lửa nuốt', 'The fire took too many escape pods'),
    );
    m.goal(
      t('Cứu các khoang cứu hộ', 'Save the escape pods'),
      t('Lửa ở ngay sau bạn', 'The fire is right behind you'),
      () => saved / PODS,
    );
    yield () => pods.length <= 4;
    m.drones(5, m.around(900, 0, 120));
    m.say(
      'scout',
      t(
        'Drone chắn đường! Đừng dừng lại đánh nhau, cứ chạy!',
        'Drones in the way! Do not stop to fight, keep running!',
      ),
    );
    yield () => pods.length === 0;
    m.bonusDone = saved === PODS;

    wave.speed = LAST_WAVE_SPEED;
    const refuge = m.mark(SHELTER, 'objective', t('Bóng của Anvil', 'Shadow of the Anvil'));
    refuge.shadow = { radius: ANVIL.radius * 0.9, axis: AWAY_FROM_SUN };
    m.goal(
      t('Nấp sau khối đá Anvil', 'Hide behind the Anvil'),
      t('Dừng lại trong bóng của nó', 'Stop inside its shadow'),
      () => 1 - Math.min(1, m.distanceTo(SHELTER) / 1600),
    );
    m.say(
      'commander',
      t(
        'Đủ rồi! Vào sau khối Anvil, ngay bây giờ!',
        'That is all of them! Get behind the Anvil, now!',
      ),
    );
    yield () => wave.leadOf(player.position) < -wave.depth * 0.6;
    m.say(
      'scientist',
      t(
        'Lửa đã đi qua. Bạn còn sống, còn tôi thì cần một ly nước.',
        'The fire has passed. You are alive, and I need a glass of water.',
      ),
    );
    yield () => wave.leadOf(player.position) < -wave.depth;
    yield 2;
  },
};
