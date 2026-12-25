import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Riftweaver } from '@/gameplay/enemies/Riftweaver';
import type { MissionDef, MissionMarker } from '@/gameplay/Mission';

import { t } from './common';

const LEGS = [1, 2, 3, 4, 5, 6].map((n) => `leg_${String(n)}`);

/** 8-5: the Riftweaver. */
export const weaver: MissionDef = {
  id: '8-5',
  chapter: 8,
  kind: 'boss',
  title: t('Riftweaver, kẻ dệt cổng', 'The Riftweaver'),
  briefing: t(
    'Nó không bao giờ quay lưng lại, vì khung dệt nằm trên lưng nó. Tơ của nó chui vào một cổng sau lưng nó và ra ở sau lưng bạn. Cổng đó còn mở thêm vài giây: hãy bắn ngược trở lại.',
    'It never shows its back, for that is where its loom sits. Its threads enter a portal behind it and come out behind you. That portal stays open for a few seconds: shoot back through it.',
  ),
  goal: t(
    'Bắn vào cổng tơ để đạn trúng khung dệt sau lưng nó',
    'Shoot into its thread portals to hit the loom on its back',
  ),
  threats: ['boss_riftweaver', 'alien_blinker'],
  bonus: t('Bẻ gãy cả sáu chân', 'Break all six legs'),
  reward: 770,
  start: { position: new Vector3(0, 60, -2300), yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: new Vector3(-1300, -80, -2600), yaw: 0.5 },
    { id: 'fuel', service: 'fuel', position: new Vector3(1300, 100, -2600), yaw: -0.5 },
  ],
  clearings: [
    { position: new Vector3(0, 60, -2300), radius: 420 },
    { position: Vector3.Zero(), radius: 2000 },
  ],
  *script(m) {
    const { world } = m;
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    m.mark(m.station('fuel'), 'station', t('Trạm nhiên liệu', 'Fuel station'));
    const boss = new Riftweaver();
    m.enter(boss, new Vector3(0, 0, 200));
    boss.velocity.setAll(0);
    boss.home.copyFrom(boss.position);
    m.mark(boss, 'boss', t('Riftweaver', 'Riftweaver'));
    m.goal(
      t('Bắn vào khung dệt', 'Hit the loom'),
      t(
        'Bắn ngược vào cổng mà sợi tơ vừa bay ra',
        'Shoot back into the portal its thread came from',
      ),
      () => 1 - boss.parts.conditionOf('loom'),
    );
    m.say(
      'scientist',
      t(
        'Phía trước nó toàn giáp. Khi sợi tơ bay ra sau lưng bạn, né đi, rồi quay lại bắn vào chính cổng đó!',
        'Its front is all armour. When a thread comes out behind you, dodge, then turn and fire into that very portal!',
      ),
      10,
    );
    let marker: MissionMarker | null = null;
    /** Marks the newest portal that leads to the loom, once the thread has burnt out. */
    const watch = (isDone: () => boolean) => (): boolean => {
      m.bonusDone ||= boss.parts.countBroken(LEGS) === LEGS.length;
      const open = boss.threads.filter(({ portal }) => portal.isOpen(world.time));
      const target = open.at(-1)?.at ?? null;
      if (marker && marker.target !== target) {
        m.unmark(marker);
        marker = null;
      }
      if (target && !marker) {
        marker = m.mark(target, 'objective', t('Bắn vào đây', 'Shoot in here'), 'shoot');
      }
      return isDone() || !boss.isAlive;
    };
    yield watch(() => boss.phase >= 2);
    if (boss.isAlive) {
      m.say(
        'engineer',
        t(
          'Quả cầu đỏ quanh bạn là nó muốn đổi chỗ! Thoát ra, hoặc để nó đổi rồi bắn vào lưng nó. Nhưng đừng ở lại lâu.',
          'That red ball around you means it wants to trade places! Get out, or let it and shoot its back. Just do not stay long.',
        ),
        9,
      );
    }
    yield watch(() => boss.phase >= 3);
    if (boss.isAlive) {
      m.say('alien', t('Mọi con đường đều dẫn về ta.', 'All roads lead back to me.'), 4);
      m.goal(
        t('Bứt đứt khung dệt', 'Tear the loom apart'),
        t(
          'Hai sợi tơ cùng lúc: cổng nào cũng dẫn về lưng nó',
          'Two threads at once: both lead to its back',
        ),
        () => 1 - boss.parts.conditionOf('loom'),
      );
    }
    yield watch(() => false);
    m.concludeGoals();
    m.say(
      'commander',
      t(
        'Lưới của nó tan rồi. Mảnh khoá thứ tám đã nằm trong tay ta.',
        'Its web has come undone. The eighth key shard is ours.',
      ),
      8,
    );
    yield 7;
  },
};
