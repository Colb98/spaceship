import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { AbandonedStation, Collector, SentryGun, Turbine } from '@/gameplay/Derelict';
import { Bomber } from '@/gameplay/enemies/Bomber';
import { Leech } from '@/gameplay/enemies/Leech';
import type { Landmark, MissionDef, MissionJob, MissionMarker } from '@/gameplay/Mission';
import { directionToSun } from '@/gameplay/shade';

import { startPulsar } from './pulsar';
import { t } from './text';

const START = new Vector3(0, 60, -2100);
const KESTREL = new Vector3(0, 0, 0);
const FUEL = new Vector3(-1050, 60, -1750);
const COLLECTORS = [
  new Vector3(-820, 240, 420),
  new Vector3(-1080, 20, 820),
  new Vector3(-700, -90, 1220),
];
const TURBINE = new Vector3(980, 90, 560);
const TURBINE_AXIS = new Vector3(0.35, 0.05, 1).normalize();
const GUNS = [new Vector3(190, 150, -120), new Vector3(-200, -150, -60)];
const HULKS: readonly Landmark[] = [
  { position: new Vector3(-560, 90, 760), radius: 115, surface: 'metal' },
  { position: new Vector3(560, -40, 700), radius: 120, surface: 'metal' },
  { position: new Vector3(420, 120, -620), radius: 110, surface: 'metal' },
  { position: new Vector3(-450, -60, -700), radius: 120, surface: 'metal' },
];
/** Seconds until the main reactor runs. */
const WARM_UP = 66;

/** 6-4: three jobs in any order, and a light that everybody sees. */
export const station: MissionDef = {
  id: '6-4',
  chapter: 6,
  kind: 'sabotage',
  title: t('Khởi động trạm bỏ hoang', 'Wake the Kestrel'),
  briefing: t(
    'Trạm Kestrel tắt điện từ trận chiến cuối. Có ba việc, làm theo thứ tự nào cũng được: bắn vỡ các mảnh xác kẹt trên ba tấm thu, rồi để tia sao neutron sạc cho trạm; tăng tốc hết cỡ bay xuyên vòng tua-bin để luồng khí quay nó; và bắn hết Leech bám trên hai khẩu pháo.',
    'Kestrel Station has been dark since the last battle. There are three jobs, in any order: shoot off the wreckage that jams the three collectors, and let the beam of the star charge them; fly through the turbine ring at full boost, so that your wake turns the wheel; and shoot the Leeches off the two guns.',
  ),
  goal: t('Cấp lại điện cho trạm Kestrel', 'Bring power back to Kestrel Station'),
  threats: ['alien_leech', 'alien_drone', 'alien_interceptor', 'alien_bomber'],
  extras: ['station_repair', 'prop_collector', 'prop_clamp', 'prop_turbine', 'prop_sentry'],
  bonus: t('Cả hai khẩu pháo còn nguyên tới cuối', 'Both guns survive to the end'),
  reward: 350,
  start: { position: START, yaw: 0 },
  stations: [{ id: 'fuel', service: 'fuel', position: FUEL, yaw: 0.6 }],
  clearings: [
    { position: START, radius: 420 },
    { position: KESTREL, radius: 520 },
    ...COLLECTORS.map((position) => ({ position, radius: 180 })),
    ...[-620, -300, 0, 300, 620].map((along) => ({
      position: TURBINE.add(TURBINE_AXIS.scale(along)),
      radius: 200,
    })),
    ...HULKS.map(({ position, radius }) => ({ position, radius: radius + 50 })),
  ],
  landmarks: HULKS,
  terrain(world) {
    const kestrel = new AbandonedStation(KESTREL, Quaternion.RotationAxis(Vector3.Up(), Math.PI));
    world.spawn(kestrel).rememberState();
  },
  *script(m) {
    const { world } = m;
    const kestrel = world.entities.find((entity) => entity instanceof AbandonedStation);
    if (!(kestrel instanceof AbandonedStation)) throw new Error('Kestrel is missing');
    m.mark(m.station('fuel'), 'station', t('Trạm nhiên liệu', 'Fuel station'));
    m.loseWhen(() => !kestrel.isAlive, t('Trạm Kestrel đã sụp đổ', 'Kestrel Station was lost'));
    const beam = startPulsar(m, { first: 24, period: 21 });
    const star = directionToSun(world);
    const collectors = COLLECTORS.map((place) => {
      const collector = world.spawn(new Collector(place, star, 0.51));
      collector.rememberState();
      for (const jam of collector.jam(world)) {
        m.markTarget(jam, t('Bắn mảnh kẹt', 'Shoot the wreckage'));
      }
      return { collector, marker: null as MissionMarker | null };
    });
    const turbine = world.spawn(new Turbine(TURBINE, TURBINE_AXIS));
    turbine.rememberState();
    const guns = GUNS.map((place) => {
      const gun = world.spawn(new SentryGun(place));
      gun.rememberState();
      const pests = Array.from({ length: m.difficulty === 'easy' ? 3 : 5 }, (_, i) => {
        const leech = new Leech();
        const angle = i * 1.9;
        leech.teleport(
          place.add(new Vector3(Math.cos(angle) * 34, 12 + i * 5, Math.sin(angle) * 34)),
        );
        // Asleep on the warm barrel until someone comes near.
        leech.stunned = 1e6;
        return world.spawn(leech);
      });
      return { gun, pests, marker: null as MissionMarker | null };
    });
    for (const entry of guns) {
      entry.marker = m.mark(
        entry.gun,
        'objective',
        t('Pháo: bắn Leech bám trên nó', 'Gun: shoot the Leeches off it'),
      );
    }
    let wheel: MissionMarker | null = m.mark(
      turbine,
      'objective',
      t('Tua-bin: tăng tốc bay xuyên qua', 'Turbine: boost right through'),
    );
    wheel.cue = 'through';
    for (const { pests } of guns) for (const leech of pests) m.pointOut(leech);
    let slowPasses = 0;
    m.watch(() => {
      for (const { gun, pests } of guns) {
        const isNear = m.distanceTo(gun.position) < 420;
        for (const leech of pests) {
          const wasHurt = leech.parts.conditionOf('hull') < 1;
          if (leech.stunned > 100 && (isNear || wasHurt)) leech.stunned = 0;
        }
      }
      if (turbine.slowPasses === slowPasses) return;
      slowPasses = turbine.slowPasses;
      m.say(
        'engineer',
        t(
          'Chậm quá, cánh quạt không nhúc nhích! Lùi ra xa, giữ {boost} rồi lao xuyên qua.',
          'Too slow, the wheel did not move! Back off, hold {boost} and rush right through.',
        ),
      );
    });

    const jobs = { collectors: false, turbine: false, guns: false };
    const show = (): void => {
      const charged = collectors.filter(({ collector }) => collector.isCharged).length;
      const cleared = collectors.filter(({ collector }) => collector.isFree).length;
      const free = guns.filter(({ gun }) => gun.isActive).length;
      const percent = Math.round(turbine.spin * 100);
      const light: MissionJob =
        cleared < 3
          ? {
              cue: 'shoot',
              text: t('Bắn mảnh kẹt trên tấm thu', 'Shoot the wreckage off the collectors'),
              count: `${String(cleared)}/3`,
              isDone: false,
            }
          : {
              cue: 'wait',
              text: t('Chờ tia sao sạc tấm thu', 'Let the beam charge the collectors'),
              count: `${String(charged)}/3`,
              isDone: charged === 3,
            };
      m.goal(
        t('Ba việc, thứ tự tuỳ bạn', 'Three jobs, in any order'),
        t('Làm sống lại trạm Kestrel', 'Bring Kestrel Station back to life'),
        () => kestrel.power / 3,
        [
          light,
          {
            cue: 'fly',
            text: t('Tăng tốc bay xuyên tua-bin', 'Boost through the turbine'),
            count: `${String(turbine.isRunning ? 100 : percent)}%`,
            isDone: turbine.isRunning,
          },
          {
            cue: 'shoot',
            text: t('Bắn Leech khỏi pháo', 'Shoot the Leeches off the guns'),
            count: `${String(free)}/2`,
            isDone: free === 2,
          },
        ],
      );
    };
    let shown = '';
    m.watch(() => {
      if (kestrel.power >= 3) return;
      for (const entry of collectors) {
        const { collector } = entry;
        // Shot free, it needs no more help: only the beam of the star.
        if (collector.isFree && !entry.marker && !collector.isCharged) {
          entry.marker = m.mark(collector, 'station');
        }
        if (!entry.marker) continue;
        const percent = `${String(Math.round(collector.charge * 100))}%`;
        entry.marker.label = t(`Chờ tia sao sạc: ${percent}`, `Waits for the beam: ${percent}`);
        if (collector.isCharged) m.unmark(entry.marker);
      }
      for (const entry of guns) {
        if (entry.gun.isActive || entry.pests.some(({ isAlive }) => isAlive)) continue;
        entry.gun.isActive = true;
        if (entry.marker) m.unmark(entry.marker);
        world.events.emit('blast', {
          position: entry.gun.position.clone(),
          radius: 30,
          damage: 'plasma',
        });
      }
      const state = [
        ...collectors.map(({ collector }) => collector.charge.toFixed(1)),
        ...collectors.map(({ collector }) => String(collector.isFree)),
        Math.round(turbine.spin * 100),
        ...guns.map(({ gun }) => String(gun.isActive)),
      ].join();
      if (state === shown) return;
      shown = state;
      show();
    });
    yield 1;
    m.say(
      'engineer',
      t(
        'Trạm ngoan ngoãn, chỉ là ngủ hơi lâu. Thứ gì có khung vàng thì bắn, vòng tua-bin thì bay xuyên qua. Bạn chọn làm gì trước.',
        'She is a good station, she just slept too long. Shoot whatever has gold brackets, and fly through the turbine ring. You choose what comes first.',
      ),
      8,
    );

    /** Whatever was finished: the next lights come on, and the noise draws visitors. */
    for (let done = 0; done < 3; done++) {
      yield () =>
        (!jobs.collectors && collectors.every(({ collector }) => collector.isCharged)) ||
        (!jobs.turbine && turbine.isRunning) ||
        (!jobs.guns && guns.every(({ gun }) => gun.isActive));
      if (!jobs.turbine && turbine.isRunning) {
        jobs.turbine = true;
        if (wheel) m.unmark(wheel);
        wheel = null;
        m.say(
          'engineer',
          t(
            'Tua-bin quay rồi! Nghe tiếng nó kìa... như một ông già ngái ngủ.',
            'The turbine is turning! Listen to her... like an old man before his coffee.',
          ),
        );
      } else if (!jobs.collectors && collectors.every(({ collector }) => collector.isCharged)) {
        jobs.collectors = true;
        m.say(
          'scientist',
          t(
            'Ngôi sao muốn giết ta giờ lại sạc pin cho ta. Tôi thích sự trớ trêu đó.',
            'The star that tries to kill us now charges our batteries. I do like the irony.',
          ),
        );
      } else {
        jobs.guns = true;
        m.say(
          'scout',
          t(
            'Hai khẩu pháo sống lại rồi, và chúng đang bắn cùng phe với ta!',
            'Both guns are back, and they are shooting on our side!',
          ),
        );
      }
      kestrel.addPower();
      world.events.emit('blast', { position: KESTREL.clone(), radius: 130, damage: 'plasma' });
      if (done === 0) m.drones(6, new Vector3(300, 300, 1500));
      else if (done === 1) {
        m.interceptors(m.difficulty === 'easy' ? 1 : 2, new Vector3(-600, 300, 1700));
      }
      yield 1;
    }

    // The turn: a lamp in a graveyard is seen from everywhere.
    const until = world.time + WARM_UP;
    m.deadline = until;
    m.mark(kestrel, 'station', t('Trạm Kestrel', 'Kestrel Station'));
    m.goal(
      t('Giữ trạm tới khi lò chính chạy', 'Hold the station until the reactor runs'),
      t('Bến sửa chữa đã mở', 'The repair dock is open'),
      () => 1 - (until - world.time) / WARM_UP,
    );
    m.say(
      'alien',
      t(
        'Ngươi vừa thắp một ngọn đèn trong nhà ta. Để ta tắt nó.',
        'You lit a lamp in my house. Let me put it out.',
      ),
      7,
    );
    m.squad(
      m.difficulty === 'easy' ? 1 : 2,
      () => new Bomber(),
      new Vector3(200, 300, 2300),
      kestrel,
    );
    m.drones(6, new Vector3(-900, 200, 1400));
    yield 24;
    m.interceptors(2, new Vector3(900, 260, 1500));
    m.squad(m.difficulty === 'easy' ? 2 : 4, () => new Leech(), new Vector3(-700, 200, 900));
    yield 20;
    m.squad(1, () => new Bomber(), new Vector3(-900, 200, 2000), kestrel);
    m.drones(6, new Vector3(1000, 100, 900));
    yield () => world.time >= until;

    m.bonusDone = guns.every(({ gun }) => gun.isAlive);
    m.concludeGoals();
    beam.isActive = false;
    for (const entity of [...world.entities]) {
      if (entity.faction === 'alien') world.destroy(entity);
    }
    world.events.emit('blast', { position: KESTREL.clone(), radius: 900, damage: 'electric' });
    m.say(
      'commander',
      t(
        'Kestrel sáng đèn sau một trăm năm. Và giờ thì hắn biết chính xác ta ở đâu. Tốt.',
        'Kestrel is lit, after a hundred years. And now he knows exactly where we are. Good.',
      ),
      8,
    );
    yield 6;
  },
};
