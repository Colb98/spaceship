import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Mycelion } from '@/gameplay/enemies/Mycelion';
import type { MissionDef, MissionMarker } from '@/gameplay/Mission';

import { t } from './text';

const START = new Vector3(0, 80, -2300);
const HOME = new Vector3(0, 0, 200);
const REPAIR = new Vector3(-1150, 60, -1950);
const FUEL = new Vector3(1150, 40, -1950);

/** 4-5: a giant that has to be fought from the outside and from within. */
export const boss: MissionDef = {
  id: '4-5',
  chapter: 4,
  kind: 'boss',
  title: t('Mycelion', 'Mycelion'),
  briefing: t(
    'Một sinh vật rộng nửa cây số, rễ cắm vào hư không. Các nang trên da nuôi tim nó và điều khiển xúc tu, và chúng mọc lại. Phá hết các nang trước khi nang đầu tiên hồi phục, miệng nó sẽ há ra. Bay vào và bắn tim.',
    'An organism half a kilometre wide, rooted in nothing. The nodes on its skin feed the heart and move the tentacles, and they grow back. Destroy all of them before the first one recovers and its maw falls open. Fly in and hit the heart.',
  ),
  goal: t('Phá các nang, rồi vào trong bắn tim', 'Destroy the nodes, then hit the heart inside'),
  threats: ['boss_mycelion', 'alien_drone', 'alien_mine'],
  bonus: t('Không bị nuốt lần nào ngoài ý muốn', 'Never be swallowed against your will'),
  reward: 500,
  start: { position: START, yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: REPAIR, yaw: 0.4 },
    { id: 'fuel', service: 'fuel', position: FUEL, yaw: -0.4 },
  ],
  clearings: [
    { position: START, radius: 450 },
    { position: HOME, radius: 1250 },
  ],
  terrain(world) {
    // Grown before anything is drawn: its body is a place as much as an enemy.
    world.spawn(new Mycelion(world, HOME)).rememberState();
  },
  *script(m) {
    const { world, player } = m;
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    m.mark(m.station('fuel'), 'station', t('Trạm nhiên liệu', 'Fuel station'));
    const giant = world.entities.find((entity) => entity instanceof Mycelion);
    if (!(giant instanceof Mycelion)) throw new Error('Mycelion did not take root');
    m.mark(giant, 'boss', t('Mycelion', 'Mycelion'));
    const isDown = (): boolean => !giant.isAlive;
    m.bonusDone = true;
    m.watch(() => {
      if (giant.swallowed > 0) m.bonusFailed = true;
    });

    let maw: MissionMarker | null = null;
    let known = '';
    const heart = (): number => 1 - giant.parts.conditionOf('heart');
    // The goal line follows the mood of the giant.
    m.watch(() => {
      const isInside = giant.stomach.isPlayerInside && giant.mood !== 'spitting';
      const state = isInside ? 'inside' : giant.isGaping ? 'gaping' : 'nodes';
      if (state === known || isDown()) return;
      known = state;
      if (maw) m.unmark(maw);
      maw = null;
      if (state === 'inside') {
        m.goal(
          t('Bắn vào tim!', 'Shoot the heart!'),
          t('Tránh tia axit, nó sẽ sớm nhổ bạn ra', 'Dodge the acid, it will spit you out soon'),
          heart,
        );
      } else if (state === 'gaping') {
        maw = m.mark(giant.throat, 'objective', t('Miệng đang há', 'Open maw'));
        m.goal(
          t('Miệng nó há ra rồi, bay vào!', 'The maw hangs open, fly in!'),
          t('Nó chỉ há được vài giây', 'It stays open for a few seconds only'),
          heart,
        );
      } else {
        m.goal(
          t('Phá hết các nang trên da', 'Destroy all nodes on its skin'),
          t('Bắn cả mầm non để chúng không mọc lại', 'Hit the sprouts too, or they grow back'),
          () => 1 - giant.nodesLeft / (giant.phase === 1 ? 4 : 6),
        );
      }
    });

    m.say(
      'scientist',
      t(
        'Đó là Mycelion. Tim nó nằm trong dạ dày, còn các nang trên da thì nuôi tim. Đốt nang, và đừng để chúng kịp mọc lại.',
        'That is Mycelion. The heart hangs in its stomach, and the nodes on its skin feed it. Burn the nodes, and give them no time to grow back.',
      ),
      9,
    );
    yield () => giant.tentacles.some(({ strike }) => strike !== null) || isDown();
    m.say(
      'scout',
      t(
        'Xúc tu! Hành lang đỏ là nơi nó quất xuống. Nang chết thì xúc tu của nó cũng rũ.',
        'Tentacles! The red corridor is where it strikes. When a node dies, its arm goes limp.',
      ),
      7,
    );
    yield () => giant.isGaping || giant.stomach.isPlayerInside || isDown();
    if (!isDown()) {
      m.say(
        'commander',
        giant.isGaping
          ? t(
              'Cơ hàm nó rũ rồi! Bay thẳng vào miệng nó đi, tôi không đùa đâu!',
              'Its jaw just gave way! Fly right into its mouth, and no, I am not joking!',
            )
          : t(
              'Nó nuốt chửng bạn rồi! Bình tĩnh: tim nó ở ngay trước mặt!',
              'It swallowed you whole! Stay calm: the heart is right in front of you!',
            ),
        7,
      );
    }
    yield () => giant.phase >= 2 || isDown();
    if (!isDown()) {
      m.say(
        'scientist',
        t(
          'Hai nang nữa vừa thức dậy, và nó thả mìn vào mây. Coi chừng nó hít vào: nón đỏ là bị hút!',
          'Two more nodes woke up, and it hides mines in its clouds. Mind its breath: the red cone drags you in!',
        ),
        8,
      );
    }
    yield () => giant.phase >= 3 || isDown();
    if (!isDown()) {
      m.say(
        'alien',
        t(
          'Ta... là khu vườn. Các ngươi... chỉ là phân bón.',
          'We... are the garden. You... are only what feeds it.',
        ),
        7,
      );
    }
    yield isDown;
    m.concludeGoals();
    m.say(
      'scientist',
      t(
        'Tim ngừng đập rồi! Hơi thở cuối sẽ đẩy bạn ra ngoài, bám chắc!',
        'The heart has stopped! Its last breath will carry you out, hold on!',
      ),
      5,
    );
    yield () => !giant.stomach.isPlayerInside || !player.isAlive;
    yield 2;
    m.say(
      'commander',
      t(
        'Mycelion đã chết. Mảnh khoá thứ tư là của ta. Và làm ơn rửa con tàu đó đi.',
        'Mycelion is dead. The fourth key shard is ours. And please, wash that ship.',
      ),
      8,
    );
    yield 6;
  },
};
