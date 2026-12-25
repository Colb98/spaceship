import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Minelayer } from '@/gameplay/enemies/Minelayer';
import { SporeNest } from '@/gameplay/enemies/SporeNest';
import type { NestPlan } from '@/gameplay/enemies/SporeNest';
import type { Mission, MissionDef } from '@/gameplay/Mission';
import type { Script } from '@/gameplay/Script';

import { t } from './text';

const START = new Vector3(0, 0, -2300);
const FIRST = new Vector3(-150, 40, -650);
const SECOND = new Vector3(900, -80, 800);
const LOOSE = new Vector3(-1500, 220, 1350);
const DOCK = new Vector3(-1050, 60, -1650);
/** Metres between the drifting nest and the station at which it takes root there. */
const ROOTS_WITHIN = 260;
/** Nests that open for the first time through a chain of at least this many mines. */
const CHAIN_GOAL = 3;

function enter(m: Mission, place: Vector3, plan: NestPlan): SporeNest {
  const { world } = m;
  const nest = world.spawn(new SporeNest(world, place, plan));
  nest.rememberState();
  nest.populate(world);
  m.mark(nest, 'elite', t('Ổ bào tử', 'Spore nest'));
  return nest;
}

/** One nest, with the goal line that follows its cloud. */
function* clear(m: Mission, nest: SporeNest): Script {
  const progress = (): number => 1 - nest.parts.conditionOf('heart');
  const isDead = (): boolean => !nest.isAlive;
  while (!isDead()) {
    m.goal(
      t('Thổi bay đám bào tử', 'Blow the spores away'),
      t(
        'Bắn một quả mìn, cả vòng sẽ nổ dây chuyền',
        'Shoot one mine and the ring goes off in a chain',
      ),
      progress,
    );
    yield () => nest.isOpen || isDead();
    if (isDead()) return;
    m.goal(
      t('Tim ổ đang hở!', 'The heart lies open!'),
      t('Bắn trước khi bào tử mọc lại', 'Shoot it before the spores grow back'),
      progress,
    );
    yield () => !nest.isOpen || isDead();
  }
}

/** 4-1: nests that are only open for as long as their own mines keep the spores away. */
export const nests: MissionDef = {
  id: '4-1',
  chapter: 4,
  kind: 'assault',
  title: t('Dọn ổ mìn bào tử', 'Clear the spore nests'),
  briefing: t(
    'Ba ổ bào tử đang nuôi mìn trong Verdant Maw. Đám mây quanh ổ ăn mòn kính buồng lái trước tiên, và chừng nào nó còn dày thì ổ còn khép kín. Bắn một quả mìn từ xa: cả vòng sẽ nổ dây chuyền và thổi bay đám mây.',
    'Three nests breed mines in the Verdant Maw. The cloud around a nest eats your canopy first, and while it is thick the nest stays shut. Shoot one mine from a distance: the ring goes off in a chain and blows the cloud away.',
  ),
  goal: t('Phá ba ổ bào tử', 'Destroy three spore nests'),
  threats: ['alien_spore_nest', 'alien_mine', 'alien_minelayer', 'alien_drone'],
  bonus: t('Không để kính buồng lái hư nặng', 'Keep the canopy from critical damage'),
  reward: 250,
  start: { position: START, yaw: 0 },
  stations: [{ id: 'repair', service: 'repair', position: DOCK, yaw: 0.5 }],
  clearings: [
    { position: START, radius: 420 },
    ...[FIRST, SECOND, LOOSE].map((position) => ({ position, radius: 330 })),
    // The way of the drifting nest.
    ...[0.2, 0.4, 0.6, 0.8].map((share) => ({
      position: Vector3.Lerp(LOOSE, DOCK, share),
      radius: 230,
    })),
  ],
  *script(m) {
    const { world, player } = m;
    m.bonusDone = true;
    world.events.on('partChanged', ({ entityId, part, state }) => {
      if (entityId === player.id && part === 'canopy' && state >= 2) m.bonusFailed = true;
    });
    const chain = { links: 0 };
    world.events.on('explosion', ({ entityId }) => {
      if (world.entity(entityId)?.kind === 'alien_mine') chain.links++;
    });

    const first = enter(m, FIRST, { toughness: 900 });
    yield 1;
    m.say(
      'scientist',
      t(
        'Đừng bay vào màu xanh. Bào tử ăn kính trước, rồi tới mọi thứ khác. Bắn mìn từ xa, chúng sẽ tự thổi bay đám mây.',
        'Stay out of the green. The spores eat glass first, then everything else. Shoot the mines from afar and they will blow the cloud away for you.',
      ),
      9,
    );
    const lesson = clear(m, first);
    m.drones(4, FIRST.add(new Vector3(350, 200, 500)));
    yield lesson;
    m.say(
      'scout',
      chain.links >= CHAIN_GOAL
        ? t(
            'Một phát súng, cả vòng nổ tung. Tôi muốn xem lại đoạn đó.',
            'One shot and the whole ring went up. I would pay to see that again.',
          )
        : t('Một ổ đã xong. Còn hai.', 'One nest down. Two to go.'),
    );
    yield 4;

    const second = enter(m, SECOND, { toughness: 1150, breeding: 2.6 });
    const layers = m.squad(
      m.difficulty === 'easy' ? 1 : 2,
      () => new Minelayer(),
      SECOND.add(new Vector3(-300, 260, 700)),
    );
    m.say(
      'scout',
      t(
        'Ổ thứ hai có tàu rải mìn canh giữ. Chúng thả mìn sau đuôi, đừng bám thẳng phía sau!',
        'Minelayers guard the second one. They drop mines behind them, so do not sit on their tail!',
      ),
      7,
    );
    yield clear(m, second);
    yield 2;

    // The turn: the last one does not wait to be found.
    const last = enter(m, LOOSE, {
      toughness: 1350,
      drift: m.difficulty === 'easy' ? 17 : 21,
      goal: DOCK,
      mines: 14,
      breeding: 2.4,
    });
    const way = Vector3.Distance(LOOSE, DOCK) - ROOTS_WITHIN;
    const left = (): number => Vector3.Distance(last.position, DOCK) - ROOTS_WITHIN;
    m.loseWhen(
      () => last.isAlive && left() <= 0,
      t('Ổ bào tử đã bén rễ vào trạm', 'The nest took root in the station'),
    );
    m.say(
      'commander',
      t(
        'Ổ cuối đã bứt rễ và đang trôi thẳng về trạm sửa chữa! Chặn nó lại trước khi nó bám vào!',
        'The last nest tore itself loose and is drifting straight at the repair station! Stop it before it takes hold!',
      ),
      8,
    );
    m.watch(() => {
      if (last.isAlive) m.deadline = world.time + left() / Math.max(last.velocity.length(), 8);
      else m.deadline = null;
    });
    m.drones(5, LOOSE.add(new Vector3(200, 250, -300)));
    let isHalfway = false;
    m.watch(() => {
      if (isHalfway || !last.isAlive || left() > way * 0.45) return;
      isHalfway = true;
      m.say(
        'engineer',
        t(
          'Nó gần quá rồi! Tôi thấy nó qua cửa sổ!',
          'That is too close! I can see it from my window!',
        ),
      );
    });
    yield clear(m, last);
    m.deadline = null;
    yield m.gone(layers);
    m.say(
      'scientist',
      t(
        'Cả ba ổ đã im. Nhưng vài bào tử đã dính vào vỏ trạm rồi. Tôi cần mẫu mô sống, càng sớm càng tốt.',
        'All three are quiet. But some spores already stick to the hull of the station. I need living tissue, and soon.',
      ),
      7,
    );
    yield 5;
  },
};
