import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Phantom } from '@/gameplay/enemies/Phantom';
import { Watcher } from '@/gameplay/enemies/Watcher';
import type { Entity } from '@/gameplay/Entity';
import type { Mission, MissionDef, MissionMarker } from '@/gameplay/Mission';
import type { Script } from '@/gameplay/Script';
import { Visibility } from '@/gameplay/Visibility';

import { t } from './text';

const PROBES = [
  new Vector3(420, 80, -900),
  new Vector3(-980, 260, 350),
  new Vector3(720, -160, 1650),
  new Vector3(-620, 120, 3250),
];
const BANKS = [
  { position: new Vector3(-250, 140, -300), radius: 300 },
  { position: new Vector3(720, -160, 1650), radius: 340 },
  { position: new Vector3(100, -20, 2500), radius: 300 },
];
/** Seconds near the third probe until its log is copied, and how near. */
const COPY_SECONDS = 28;
const COPY_RANGE = 360;
const LOST_SECONDS = 45;

/** Marks something only while the radar knows where it is, and waits until the ship is there. */
function* seek(m: Mission, target: Entity, label: MissionMarker['label']): Script {
  const trail: { marker: MissionMarker | null } = { marker: null };
  // Whoever has lost the trail for that long gets help from the scout.
  const helpAt = m.world.time + LOST_SECONDS;
  yield () => {
    const isKnown = m.world.time > helpAt || (m.world.visibility?.canSee(target) ?? true);
    if (isKnown) trail.marker ??= m.mark(target, 'objective', label);
    else if (trail.marker) {
      m.unmark(trail.marker);
      trail.marker = null;
    }
    return m.distanceTo(target.position) < 160;
  };
  if (trail.marker) m.unmark(trail.marker);
}

/** The log is long: stay close and unseen while a watcher goes round the probe. */
function* copyLog(m: Mission, probe: Entity): Script {
  const place = m.mark(probe, 'objective', t('Giữ khoảng cách gần', 'Stay close'));
  let copied = 0;
  m.goal(
    t('Chép nhật ký', 'Copy the log'),
    t('Ở gần tàu thăm dò, trong đám sương', 'Stay near the probe, inside the bank'),
    () => copied / COPY_SECONDS,
  );
  m.say(
    'scientist',
    t(
      'Chiếc này còn sống! Cho tôi nửa phút để chép. Đừng gây tiếng động, đèn rọi đang vòng lại.',
      'This one is alive! Give me half a minute to copy it. Keep quiet, the searchlight is coming round.',
    ),
    8,
  );
  while (copied < COPY_SECONDS) {
    yield 0.25;
    if (m.distanceTo(probe.position) < COPY_RANGE) copied += 0.25;
  }
  m.unmark(place);
  m.goal(
    t('Tìm tàu thăm dò', 'Find the probes'),
    t('{nextTarget} phát xung radar', '{nextTarget} sends a radar pulse'),
  );
}

/** 2-1: the radar pulse, searchlights in the fog, and a signal that lies. */
export const signals: MissionDef = {
  id: '2-1',
  chapter: 2,
  kind: 'recon',
  title: t('Tiếng vọng trong sương', 'Echoes in the fog'),
  briefing: t(
    'Bốn tàu thăm dò của ta mất tín hiệu trong màn sương Cryo Veil. Dùng xung radar để tìm từng chiếc. Tàu gác địch soi đèn đi tuần: nấp trong đám sương dày, đừng bắn, đừng tăng tốc, và chúng sẽ không thấy bạn.',
    'Four of our probes went silent in the fog of Cryo Veil. Find each one with your radar pulse. Enemy watchers patrol with searchlights: stay inside the dense banks, hold your fire, do not boost, and they will not see you.',
  ),
  goal: t(
    'Dò tín hiệu và đọc nhật ký của bốn tàu thăm dò',
    'Track the signals and read the logs of four probes',
  ),
  threats: ['alien_watcher', 'alien_drone', 'alien_interceptor', 'alien_phantom'],
  bonus: t('Không để tàu gác nào báo động', 'Let no watcher raise the alarm'),
  reward: 140,
  start: { position: new Vector3(0, 0, -2200), yaw: 0 },
  stations: [{ id: 'fuel', service: 'fuel', position: new Vector3(-650, 60, -2600), yaw: 0.3 }],
  clearings: [
    { position: new Vector3(0, 0, -2200), radius: 420 },
    ...PROBES.map((position) => ({ position, radius: 150 })),
  ],
  *script(m) {
    const { world } = m;
    const visibility = new Visibility(world);
    world.visibility = visibility;
    visibility.banks.push(...BANKS);
    m.bonusDone = true;
    const probes = PROBES.map((at, i) => m.prop('prop_buoy', at, 6, 0.3 + i * 0.15));

    // Two watchers cross the way between the probes, back and forth.
    const rounds = [
      [new Vector3(700, 120, -200), new Vector3(-1100, 160, -150)],
      [new Vector3(-300, -100, 2100), new Vector3(1500, -180, 1300)],
    ];
    const watchers = rounds.map((round) => {
      const watcher = m.enter(new Watcher(round), round[0] ?? Vector3.Zero());
      watcher.onAlarm = (seenAt) => {
        m.bonusFailed = true;
        m.say(
          'scout',
          t(
            'Tàu gác báo động rồi! Tiêm kích đang tới.',
            'The watcher raised the alarm! Fighters inbound.',
          ),
        );
        m.interceptors(2, seenAt.add(new Vector3(500, 150, 900)));
      };
      return watcher;
    });

    yield 1;
    m.say(
      'commander',
      t(
        'Sương ở đây che hết mọi thứ ngoài 900 mét. Bấm {nextTarget} để phát xung radar và lắng nghe tiếng vọng.',
        'The fog hides everything beyond 900 metres. Press {nextTarget} to send a radar pulse, then follow the echo.',
      ),
      9,
    );
    let found = 0;
    m.goal(
      t('Tìm tàu thăm dò', 'Find the probes'),
      t('{nextTarget} phát xung radar', '{nextTarget} sends a radar pulse'),
      () => found / probes.length,
    );
    for (const [index, probe] of probes.entries()) {
      yield seek(m, probe, t(`Tín hiệu ${String(index + 1)}`, `Signal ${String(index + 1)}`));
      found++;
      if (index === 0) {
        m.say(
          'scientist',
          t(
            'Nhật ký toàn tiếng ồn. Có thứ gì đó đang át sóng của ta. Và nó vừa nghe thấy bạn.',
            'The log is nothing but noise. Something is drowning us out. And it has just heard you.',
          ),
          7,
        );
        yield m.gone(m.drones(6, m.around(800, 300, 60)));
        m.say(
          'scout',
          t(
            'Có đèn rọi phía trước. Vào giữa đám sương, tắt súng, đợi nó đi qua.',
            'Searchlight ahead. Get into the bank, guns cold, and let it pass.',
          ),
          7,
        );
        const bank = m.mark(
          BANKS[0]?.position ?? Vector3.Zero(),
          'objective',
          t('Sương dày', 'Dense fog'),
        );
        yield 6;
        m.unmark(bank);
      } else if (index === 1) {
        m.say(
          'engineer',
          t(
            'Chiếc này bị cắt đôi, gọn như dao mổ. Drone không làm được vậy.',
            'This one was cut in half, clean as a scalpel. No drone does that.',
          ),
        );
      } else if (index === 2) {
        yield copyLog(m, probe);
        m.say(
          'scientist',
          t(
            'Lạ thật. Tín hiệu cuối phát đúng mã của ta, nhưng tàu số bốn hỏng từ hôm qua rồi.',
            'Strange. The last signal uses our own code, but probe four died yesterday.',
          ),
          7,
        );
        m.drones(6, m.around(900, -200, 80));
      }
    }

    // The fourth signal is bait.
    m.say(
      'scout',
      t(
        'Đó là mồi nhử! Chúng tàng hình quanh bạn!',
        'It is bait! They are cloaked, all around you!',
      ),
    );
    const hunters = m.squad(2, () => new Phantom(), m.around(-650, 0, 120));
    m.goal(
      t('Sống sót qua ổ phục kích', 'Survive the ambush'),
      t(
        'Phantom hiện hình khi ra đòn. Xung radar cũng xé lớp tàng hình',
        'Phantoms show when they strike. A radar pulse tears their cloak',
      ),
      m.share(hunters),
    );
    yield m.gone(hunters);
    if (watchers.every((watcher) => !watcher.isAlive)) yield 1;
    m.say(
      'scientist',
      t(
        'Có hướng rồi: nguồn nhiễu nằm sâu trong bãi băng. Về thôi, lần sau ta sẽ dập tắt nó.',
        'We have a bearing: the noise comes from deep inside the ice. Come home. Next time we shut it up.',
      ),
      7,
    );
    yield 4;
  },
};
