import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { DISHES, Jammer, JammerImage } from '@/gameplay/enemies/Jammer';
import { Phantom } from '@/gameplay/enemies/Phantom';
import type { Mission, MissionDef } from '@/gameplay/Mission';
import type { Script } from '@/gameplay/Script';
import { Visibility } from '@/gameplay/Visibility';

import { t } from './text';

const FIRST = new Vector3(-1000, 80, -450);
const SECOND = new Vector3(1050, -160, 750);
/** The last one hides among its own images. */
const LAST = [
  new Vector3(-1300, 220, 2100),
  new Vector3(0, -120, 2750),
  new Vector3(1300, 160, 2200),
];

/** Fight against one jammer, from the edge of its blind zone to its last dish. */
function* silence(m: Mission, jammer: Jammer): Script {
  m.goal(
    t('Phá ba chảo phát', 'Destroy the three dishes'),
    t(
      'Chảo tròn viền vàng ở đầu ba cánh tay. Mỗi chảo rơi, vùng nhiễu hẹp lại',
      'Round, marked in gold, at the ends of its arms. Each one less shrinks the blind zone',
    ),
    () => jammer.parts.countBroken(DISHES) / DISHES.length,
  );
  yield () => jammer.isCoreOpen || !jammer.isAlive;
  if (!jammer.isAlive) return;
  m.goal(
    t('Bắn vào lõi', 'Hit the core'),
    t('Quả cầu vàng treo dưới chân cột', 'The golden ball that hangs below the mast'),
    () => 1 - jammer.parts.conditionOf('core'),
  );
  yield () => !jammer.isAlive;
}

/** 2-4: take out three jammers, the last of which shows itself three times. */
export const jammers: MissionDef = {
  id: '2-4',
  chapter: 2,
  kind: 'sabotage',
  title: t('Dập tắt tiếng ồn', 'Silence the noise'),
  briefing: t(
    'Ba máy gây nhiễu làm mù cả hệ sao. Trong vùng nhiễu, radar và xung dò đều vô dụng, bạn chỉ thấy những gì ở ngay trước mũi tàu. Phá các chảo phát, rồi bắn lõi. Rời quả cầu đỏ trước khi nó phóng xung EMP.',
    'Three jammers blind the whole system. Inside their noise radar and pulses are useless, and you see only what is right in front of you. Destroy the dishes, then the core. Leave the red sphere before it fires its EMP pulse.',
  ),
  goal: t('Phá ba máy gây nhiễu', 'Destroy the three jammers'),
  threats: ['alien_jammer', 'alien_drone', 'alien_phantom', 'alien_interceptor'],
  bonus: t('Không dính xung EMP nào', 'Never get caught by an EMP pulse'),
  reward: 210,
  start: { position: new Vector3(0, 0, -2300), yaw: 0 },
  stations: [{ id: 'repair', service: 'repair', position: new Vector3(250, 220, -950), yaw: 0.3 }],
  clearings: [
    { position: new Vector3(0, 0, -2300), radius: 420 },
    ...[FIRST, SECOND, ...LAST].map((position) => ({ position, radius: 330 })),
  ],
  *script(m) {
    const { world, player } = m;
    const visibility = new Visibility(world);
    world.visibility = visibility;
    m.bonusDone = true;
    m.watch(() => {
      m.bonusFailed ||= player.disrupted > 0;
    });

    const first = world.spawn(new Jammer(FIRST));
    m.drones(6, FIRST.add(new Vector3(260, 120, 200)));
    yield 1;
    m.say(
      'scientist',
      t(
        'Tôi đo được nguồn nhiễu đầu tiên. Càng gần nó, bạn càng mù. Cứ bay vào chỗ tối nhất.',
        'I have the first source of the noise. The closer you get, the less you see. Fly into the darkest part.',
      ),
      8,
    );
    m.goal(
      t('Tới nguồn nhiễu', 'Reach the source'),
      t('Radar tắt dần khi bạn tới gần', 'Your radar fades as you get closer'),
    );
    const source = m.mark(first, 'objective', t('Nguồn nhiễu', 'Noise source'));
    yield () => m.distanceTo(FIRST) < 650;
    source.label = t('Máy gây nhiễu', 'Jammer');
    source.kind = 'elite';
    m.say(
      'engineer',
      t(
        'Đừng bắn vào cột, toàn giáp dày. Nhắm vào ba chảo tròn viền vàng ở đầu cánh tay.',
        'Leave the mast alone, it is solid armour. Go for the three round dishes marked in gold, at the ends of its arms.',
      ),
    );
    yield silence(m, first);

    const second = world.spawn(new Jammer(SECOND));
    m.say(
      'scout',
      t(
        'Một cái đã im. Cái thứ hai có Phantom canh giữ.',
        'One is silent. The second has Phantoms on guard.',
      ),
    );
    m.mark(second, 'elite', t('Máy gây nhiễu', 'Jammer'));
    m.goal(
      t('Tới máy thứ hai', 'Reach the second jammer'),
      t('Coi chừng Phantom', 'Mind the Phantoms'),
    );
    yield () => m.distanceTo(SECOND) < 800;
    const guards = m.squad(2, () => new Phantom(), SECOND.add(new Vector3(300, 160, 500)));
    yield silence(m, second);
    m.goal(
      t('Hạ nốt Phantom', 'Finish the Phantoms'),
      t('Radar của bạn đã trở lại', 'Your radar is back'),
      m.share(guards),
    );
    yield m.gone(guards);
    m.goal(
      t('Lấy lại hơi', 'Catch your breath'),
      t('Cần thì về trạm sửa tàu: {interact}', 'Repair at the station if you need to: {interact}'),
    );
    yield 8;

    // The turn: three echoes, and only one of them is real.
    const real = world.rng.int(0, LAST.length - 1);
    let isKnown = false;
    const images = LAST.filter((_, index) => index !== real).map((place) => {
      const image = world.spawn(new JammerImage(place));
      image.onUnmasked = (byPulse) => {
        if (byPulse) return;
        m.say('alien', t('Nhầm rồi.', 'Wrong one.'), 3);
        m.drones(5, place.add(new Vector3(0, 80, 120)));
      };
      m.mark(image, 'objective', t('Nguồn nhiễu?', 'Noise source?'));
      return image;
    });
    const last = world.spawn(new Jammer(LAST[real] ?? FIRST));
    const guess = m.mark(last, 'objective', t('Nguồn nhiễu?', 'Noise source?'));
    m.goal(
      t('Tìm máy thật', 'Find the real one'),
      t(
        'Xung radar {nextTarget} xoá ảnh giả, nhưng chỉ khi bạn ở ngoài vùng nhiễu',
        'A pulse {nextTarget} wipes out the images, but only from outside the noise',
      ),
    );
    m.say(
      'scientist',
      t(
        'Ba tín hiệu cùng lúc? Nó đang nhân bản chính mình. Ảnh giả không chịu nổi xung radar.',
        'Three signals at once? It is copying itself. A false image cannot stand a radar pulse.',
      ),
      8,
    );
    yield () => {
      isKnown ||= images.every((image) => !image.isAlive) || m.distanceTo(last.position) < 650;
      return isKnown;
    };
    for (const image of images) image.isAlive = false;
    m.unmark(guess);
    m.mark(last, 'elite', t('Máy gây nhiễu', 'Jammer'));
    m.say(
      'scout',
      t(
        'Đây rồi, máy thật! Nó gọi tiêm kích tới cứu.',
        'That is the real one! And it is calling fighters.',
      ),
    );
    m.interceptors(2, last.position.add(new Vector3(0, 350, 900)));
    yield silence(m, last);
    m.say(
      'scientist',
      t(
        'Im lặng rồi... Khoan. Có thứ gì đó rất dài đang bơi trong bãi băng. Và nó vừa thức dậy.',
        'Silence... Wait. Something very long is swimming through the ice. And it just woke up.',
      ),
      8,
    );
    yield 6;
  },
};
