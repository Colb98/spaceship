import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Revenant, ScrapHeap } from '@/gameplay/enemies/Revenant';
import type { Landmark, MissionDef, MissionMarker } from '@/gameplay/Mission';

import { startPulsar } from './pulsar';
import { t } from './text';

const START = new Vector3(0, 60, -2100);
const REPAIR = new Vector3(-1250, 60, -2100);
const FUEL = new Vector3(1250, 40, -2100);
/** Wrecks that he can wear, in a wide ring around the arena. */
const HEAPS = Array.from({ length: 10 }, (_, i) => {
  const angle = (i / 10) * 2 * Math.PI + 0.3;
  const reach = i % 2 === 0 ? 620 : 860;
  return new Vector3(
    Math.sin(angle) * reach,
    ((i * 137) % 5) * 70 - 140,
    Math.cos(angle) * reach + 200,
  );
});
const HULKS: readonly Landmark[] = [
  { position: new Vector3(-320, 60, 480), radius: 125, surface: 'metal' },
  { position: new Vector3(420, -80, 330), radius: 115, surface: 'metal' },
  { position: new Vector3(60, 170, -420), radius: 110, surface: 'metal' },
];

/** 6-5: a duel with someone who has died here many times. */
export const boss: MissionDef = {
  id: '6-5',
  chapter: 6,
  kind: 'boss',
  title: t('Revenant', 'The Revenant'),
  briefing: t(
    'Từng là Ronan Vale, phi công giỏi nhất của hạm đội cũ. Hắn né, thả mồi và dùng EMP như bạn. Bốn bộ phận che thân hắn: phá từng cái. Mất bộ phận nào, hắn bay tới một xác tàu để vá lại. Bắn vỡ xác đó trước khi hắn tới nơi.',
    'He was Ronan Vale once, the best pilot of the old fleet. He dodges, drops decoys and uses an EMP, just like you. Four parts shield his hull: take them one by one. Whenever he loses one he flies to a wreck to patch himself up. Shoot that wreck before he gets there.',
  ),
  goal: t('Hạ Revenant, bao nhiêu lần cũng được', 'Bring the Revenant down, as often as it takes'),
  threats: ['boss_revenant', 'alien_husk', 'revenant_decoy'],
  extras: ['prop_scrap_heap'],
  bonus: t('Không để hắn vá được quá hai lần', 'Let him patch himself up twice at most'),
  reward: 620,
  start: { position: START, yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: REPAIR, yaw: 0.4 },
    { id: 'fuel', service: 'fuel', position: FUEL, yaw: -0.4 },
  ],
  clearings: [
    { position: START, radius: 450 },
    { position: new Vector3(0, 0, 200), radius: 1050 },
  ],
  landmarks: HULKS,
  *script(m) {
    const { world } = m;
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    m.mark(m.station('fuel'), 'station', t('Trạm nhiên liệu', 'Fuel station'));
    const beam = startPulsar(m, { first: 45, period: 29 });
    const ace = new Revenant();
    HEAPS.forEach((place, i) => {
      const heap = world.spawn(new ScrapHeap(place, i * 1.9));
      heap.rememberState();
      ace.heaps.push(heap);
    });
    yield 1;
    m.say(
      'alien',
      t(
        'Ngươi bay giống họ. Giống ta, hồi còn sống lần đầu.',
        'You fly like they did. Like I did, the first time I was alive.',
      ),
      7,
    );
    yield 4;
    m.enter(ace, new Vector3(0, 160, 700));
    m.mark(ace, 'boss', t('Revenant', 'Revenant'));
    const isDown = (): boolean => !ace.isAlive;
    m.bonusDone = true;
    m.watch(() => {
      if (ace.mended > 2) m.bonusFailed = true;
    });

    // The wreck he runs to gets a marker for as long as it can still be shot.
    let marker: MissionMarker | null = null;
    let marked: ScrapHeap | null = null;
    let known = '';
    const broken = (): number => ace.parts.countBroken(['wing_l', 'wing_r', 'engine', 'claw']) / 4;
    m.watch(() => {
      const goal = ace.goal?.isAlive ? ace.goal : null;
      if (goal !== marked) {
        if (marker) m.unmark(marker);
        marker = goal && m.markTarget(goal, t('Bắn vỡ xác tàu này', 'Shoot this wreck'));
        marked = goal;
      }
      const state = ace.isGone ? 'gone' : goal ? 'scrap' : ace.mood === 'reel' ? 'reel' : 'duel';
      if (state === known || isDown()) return;
      known = state;
      if (state === 'gone') {
        m.goal(
          t('Hết rồi sao?', 'Is that it?'),
          t('Đừng rời mắt khỏi các xác tàu', 'Keep your eyes on the wrecks'),
        );
      } else if (state === 'scrap') {
        m.goal(
          t('Bắn vỡ xác tàu trước khi hắn vá xong!', 'Shoot the wreck before he is done!'),
          t('Hắn cần vài giây để lấy phụ tùng', 'He needs a few seconds to take what he wants'),
          broken,
        );
      } else if (state === 'reel') {
        m.goal(
          t('Hắn choáng rồi, dồn hết vào!', 'He is reeling, give it everything!'),
          t('Vài giây tới hắn không né được', 'He cannot dodge for a few seconds'),
          () => 1 - ace.parts.conditionOf('hull'),
        );
      } else {
        m.goal(
          t('Phá từng bộ phận của hắn', 'Take him apart, piece by piece'),
          t('Càng mất nhiều bộ phận, thân hắn càng hở', 'The more he loses, the softer his hull'),
          broken,
        );
      }
    });

    yield () => ace.goal !== null || isDown();
    if (!isDown()) {
      m.say(
        'engineer',
        t(
          'Hắn bay tới xác tàu để lấy phụ tùng! Bắn vỡ nó trước đi, tôi đánh dấu rồi!',
          'He is going for spare parts! Shoot that wreck before he gets there, I marked it!',
        ),
        7,
      );
    }
    yield () => ace.deaths >= 1 || isDown();
    yield 2.4;
    m.say(
      'scout',
      t(
        'Trúng rồi! Hắn nổ tung! ... Khoan. Radar vẫn còn hắn.',
        'Got him! He blew up! ... Wait. He is still on my radar.',
      ),
      4,
    );
    yield () => !ace.isGone || isDown();
    m.say(
      'alien',
      t(
        'Lần thứ mười chín. Hay hai mươi. Người ta quên đếm.',
        'That was nineteen. Or twenty. One loses count.',
      ),
      6,
    );
    yield 7;
    if (!isDown()) {
      m.say(
        'commander',
        t(
          'Hắn dựng những chiếc tàu chết dậy đánh thay hắn! Hạ hắn thì chúng cũng rơi.',
          'He makes the dead ships fly for him! When he falls, they fall.',
        ),
        7,
      );
    }
    yield () => ace.deaths >= 2 || isDown();
    yield () => !ace.isGone || isDown();
    m.say(
      'alien',
      t('Đủ rồi. Lần này... làm cho đàng hoàng nhé.', 'Enough. This time... do it properly.'),
      7,
    );
    yield isDown;
    beam.isActive = false;
    m.concludeGoals();
    yield 1.5;
    m.say(
      'alien',
      t(
        'À. Yên tĩnh thật. Ta đã quên... cảm giác...',
        'Ah. So quiet. I had forgotten... what it...',
      ),
      5,
    );
    yield 5;
    m.say(
      'commander',
      t(
        'Yên nghỉ nhé, Ronan. Mảnh khoá thứ sáu là của ta. Bà tôi nói đúng: anh ấy đã quay về.',
        'Rest now, Ronan. The sixth key shard is ours. My grandmother was right: he did come back.',
      ),
      8,
    );
    yield 7;
  },
};
