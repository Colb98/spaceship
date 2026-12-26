import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Minelayer } from '@/gameplay/enemies/Minelayer';
import { Grazer, SAMPLE_SHARE } from '@/gameplay/Grazer';
import type { MissionDef } from '@/gameplay/Mission';

import { t } from './text';

const START = new Vector3(0, 60, -2100);
/** Middle of the wide circle in which the creature grazes. */
const MEADOW = new Vector3(0, 0, 0);
const CIRCLE = 1140;
const DOCK = new Vector3(800, 80, -2500);

/** 4-2: samples of a living thing that must neither be hit nor die. */
export const samples: MissionDef = {
  id: '4-2',
  chapter: 4,
  kind: 'recon',
  title: t('Lấy mẫu mô sống', 'A sample of the living'),
  briefing: t(
    'Tiến sĩ Whitmore cần mô thần kinh của một con Grazer, một sinh vật hiền lành dài hơn ba trăm mét. Đầu dò chỉ đọc được khi bạn bay sát theo đốm sáng chạy dọc thân nó, từ đuôi lên đầu. Đừng bắn trúng nó, và tránh ra khi nó rùng mình.',
    'Dr Whitmore needs nerve tissue of a Grazer, a gentle creature more than three hundred metres long. The probe only reads while you fly close along with the spot of light that runs through its body, from the tail to the head. Do not hit it, and back off when it shudders.',
  ),
  goal: t('Lấy năm mẫu mà không giết sinh vật', 'Take five samples without killing a donor'),
  threats: ['alien_drone', 'alien_interceptor', 'alien_minelayer', 'alien_mine'],
  extras: ['grazer'],
  bonus: t('Không bắn trúng Grazer phát nào', 'Never hit the Grazer with your guns'),
  reward: 270,
  start: { position: START, yaw: 0 },
  stations: [{ id: 'repair', service: 'repair', position: DOCK, yaw: -0.3 }],
  clearings: [
    { position: START, radius: 420 },
    { position: MEADOW, radius: 800 },
    ...Array.from({ length: 16 }, (_, i) => {
      const angle = (i / 16) * 2 * Math.PI;
      const place = new Vector3(Math.sin(angle), 0, Math.cos(angle)).scale(CIRCLE);
      return { position: MEADOW.add(place), radius: 330 };
    }),
  ],
  *script(m) {
    const { world, player } = m;
    // It swims around the meadow, and starts at the near end of it.
    const mother = world.spawn(new Grazer(MEADOW.add(new Vector3(0, 0, -CIRCLE)), -Math.PI / 2));
    mother.rememberState();
    m.mark(mother, 'ally', t('Grazer', 'Grazer'));
    m.loseWhen(() => !mother.isAlive, t('Grazer đã chết', 'The Grazer is dead'));
    m.bonusDone = true;
    m.watch(() => {
      if (mother.strays > 0) m.bonusFailed = true;
    });
    yield 1;
    m.say(
      'scientist',
      t(
        'Nó hiền lắm. Thấy đốm sáng ở đuôi không? Bay sát vào, rồi theo nó dọc thân lên tới đầu.',
        'It is quite harmless. See the light at its tail? Get close, then follow it along the body up to the head.',
      ),
      9,
    );
    const point = m.mark(
      mother.pulse.place,
      'objective',
      t('Điểm đọc: bay cùng nó', 'Reading point: stay with it'),
    );
    const show = (donor: Grazer, number: number): void => {
      m.goal(
        t(
          `Mẫu ${String(number)} trên 5: bay theo đốm sáng`,
          `Sample ${String(number)} of 5: fly along with the light`,
        ),
        t('Giữ tàu ở điểm đọc, ngang tốc độ của nó', 'Hold the reading point and match its speed'),
        () => Math.min(1, donor.pulse.read / SAMPLE_SHARE),
      );
    };
    show(mother, 1);
    yield () => mother.samples >= 1;

    show(mother, 2);
    m.say(
      'scientist',
      t(
        'Mẫu đầu tiên, tuyệt đẹp. Nó bắt đầu thấy ngứa rồi: khi thân nó đỏ lên thì tránh ra.',
        'The first one, beautiful. It is getting ticklish now: when the body turns red, back off.',
      ),
      8,
    );
    mother.unrest = 17;
    yield 7;
    m.drones(5, mother.position.add(new Vector3(0, 350, 1000)));
    m.say(
      'scout',
      t(
        'Drone! Chúng bu theo mùi. Kéo chúng ra xa rồi hãy bắn, đừng để đạn lạc vào nó.',
        'Drones! They smell the wound. Draw them away before you shoot, no stray shots into the big one.',
      ),
      7,
    );
    yield () => mother.samples >= 2;

    show(mother, 3);
    mother.breath = 14;
    m.say(
      'engineer',
      t(
        'Nó thở ra bào tử từ lưng! Đợi mây trôi qua, hoặc dụ nó tan ra bằng luồng phụt của bạn.',
        'It breathes spores out of its back! Let the cloud drift off, or burn a way through with your exhaust.',
      ),
      7,
    );
    m.interceptors(m.difficulty === 'easy' ? 1 : 2, mother.position.add(new Vector3(0, 400, 1300)));
    m.drones(5, mother.position.add(new Vector3(700, 300, 900)));
    yield () => mother.isSampled;

    // The turn: they would rather poison the young than let anyone learn from it.
    mother.breath = 0;
    mother.unrest = 0;
    m.unmark(point);
    const calf = new Grazer(player.position.scale(0.55).add(new Vector3(0, 90, 0)), 0.6, {
      scale: 0.5,
      speed: 58,
      circle: 620,
      run: 21,
      samples: 2,
      toughness: m.difficulty === 'easy' ? 950 : 740,
    });
    world.spawn(calf).rememberState();
    m.mark(calf, 'ally', t('Grazer con', 'Young Grazer'));
    m.loseWhen(() => !calf.isAlive, t('Grazer con đã chết', 'The young Grazer is dead'));
    m.watch(() => {
      if (calf.strays > 0) m.bonusFailed = true;
    });
    const poisoners = m.squad(
      2,
      () => {
        const ship = new Minelayer();
        // Rather the hand that poisons than every single mine.
        ship.priority = 500;
        return ship;
      },
      calf.position.add(calf.velocity.scale(11)).add(new Vector3(0, 220, 500)),
      calf,
    );
    m.goal(
      t('Cứu Grazer con', 'Save the young Grazer'),
      t('Hạ tàu rải mìn, bắn mìn trên đường nó bơi', 'Down the Minelayers, shoot the mines ahead'),
      m.share(poisoners),
    );
    m.say(
      'scientist',
      t(
        'Con của nó! Chúng thà đầu độc con non còn hơn để ta hiểu loài này. Hạ tàu rải mìn ngay!',
        'Its young! They would rather poison it than let us learn. Bring those Minelayers down!',
      ),
      9,
    );
    yield m.gone(poisoners);
    calf.unrest = 12;
    m.mark(
      calf.pulse.place,
      'objective',
      t('Điểm đọc: bay cùng nó', 'Reading point: stay with it'),
    );
    show(calf, 4);
    m.say(
      'scientist',
      t(
        'Nó còn thở. Hai mẫu cuối, nhẹ tay thôi: con non bơi nhanh và hay giật mình.',
        'Still breathing. The last two, gently now: the young swim fast and startle easily.',
      ),
      7,
    );
    m.drones(4, calf.position.add(new Vector3(300, 300, 900)));
    yield () => calf.samples >= 1;
    show(calf, 5);
    yield () => calf.isSampled;
    m.concludeGoals();
    calf.unrest = 0;
    m.say(
      'scientist',
      t(
        'Năm mẫu, và cả hai mẹ con đều khoẻ. Chúng đang hát đấy, bạn có nghe không?',
        'Five samples, and both patients are well. They are singing, can you hear it?',
      ),
      7,
    );
    yield 5.5;
  },
};
