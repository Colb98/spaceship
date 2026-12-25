import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';
import { Bastion, BLAST_RADIUS, REACTOR_IDS } from '@/gameplay/enemies/Bastion';
import type { MissionDef } from '@/gameplay/Mission';

import { t } from './common';

/** 9-5: the Bastion. */
export const bastion: MissionDef = {
  id: '9-5',
  chapter: 9,
  kind: 'boss',
  title: t('Bastion, pháo đài', 'The Bastion'),
  briefing: t(
    'Chín trăm mét pháo đài, một rừng tháp pháo và một khẩu đại pháo. Nhưng dọc thân nó có một con hào mà không khẩu nào hạ nòng tới được, và ba lò phản ứng nằm dưới đáy hào. Phá từng lò một. Lò cuối nổ thì cả pháo đài nổ theo: thoát ra ngay.',
    'Nine hundred metres of fortress, a forest of gun towers and one great cannon. But a trench runs along it that no gun can reach, and three reactors lie at its bottom. Destroy them one by one. When the last one goes, everything goes: get out at once.',
  ),
  goal: t(
    'Phá ba lò phản ứng trong hào, rồi thoát ra',
    'Destroy three reactors in the trench, then escape',
  ),
  threats: ['boss_bastion', 'alien_turret', 'alien_drone', 'alien_interceptor'],
  bonus: t('Phá hỏng đại pháo', 'Destroy the great cannon'),
  reward: 835,
  start: { position: new Vector3(0, 60, -2500), yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: new Vector3(-1300, -80, -2700), yaw: 0.5 },
    { id: 'fuel', service: 'fuel', position: new Vector3(1300, 100, -2700), yaw: -0.5 },
  ],
  clearings: [
    { position: new Vector3(0, 60, -2500), radius: 420 },
    { position: Vector3.Zero(), radius: 2000 },
  ],
  *script(m) {
    const { world, player } = m;
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    m.mark(m.station('fuel'), 'station', t('Trạm nhiên liệu', 'Fuel station'));
    const boss = new Bastion();
    // It keeps its place and its attitude: the trench opens towards the player.
    boss.teleport(new Vector3(0, -50, 0));
    world.spawn(boss);
    boss.arm(world);
    const banner = m.mark(boss, 'boss', t('Bastion', 'Bastion'));
    banner.order = 'shoot';
    const lost = (): number => boss.parts.countBroken(REACTOR_IDS);
    m.goal(
      t('Phá lò phản ứng thứ nhất', 'Destroy the first reactor'),
      t(
        'Bay vào con hào: ở đó pháo không bắn tới',
        'Fly into the trench: no gun reaches down there',
      ),
      () => lost() / 3,
    );
    m.say(
      'commander',
      t(
        'Đại pháo nạp sáu giây. Chui xuống hào, hoặc bắn vào thấu kính khi nó đang nạp thì nó nổ ngược.',
        'The great cannon loads for six seconds. Dive into the trench, or shoot its lens while it loads, and it backfires.',
      ),
      10,
    );
    const watch = (isDone: () => boolean) => (): boolean => {
      m.bonusDone ||= boss.parts.stateOf('cannon') === PartState.Broken;
      return isDone() || !boss.isAlive;
    };
    yield watch(() => lost() >= 1);
    m.goal(
      t('Phá lò phản ứng thứ hai', 'Destroy the second reactor'),
      t('Tường laser luôn có một khe hở', 'Every laser wall has a gap'),
      () => lost() / 3,
    );
    m.say(
      'engineer',
      t(
        'Lò một tắt. Chúng dựng tường laser dày hơn đấy, tìm khe hở mà lách qua!',
        'Reactor one is out. More laser walls now: look for the gap and slip through!',
      ),
      7,
    );
    yield watch(() => lost() >= 2);
    m.goal(
      t('Phá lò phản ứng cuối cùng', 'Destroy the last reactor'),
      t(
        'Nửa con hào sẽ cháy: nép sang nửa kia',
        'Half of the trench will burn: move to the other half',
      ),
      () => lost() / 3,
    );
    m.say(
      'scientist',
      t(
        'Còn một. Khi nó vỡ, bạn chỉ có chừng hai mươi giây. Nhớ sẵn đường ra.',
        'One left. Once it breaks you have some twenty seconds. Know your way out before that.',
      ),
      8,
    );
    yield watch(() => boss.isCollapsing);

    if (boss.isAlive) {
      delete banner.order;
      m.deadline = boss.blowsAt;
      m.goal(
        t('Thoát ra!', 'Get out!'),
        t(
          `Ra xa hơn ${String(BLAST_RADIUS)} mét`,
          `Get more than ${String(BLAST_RADIUS)} metres away`,
        ),
        () => Math.min(1, Vector3.Distance(player.position, boss.toWorld(MIDDLE)) / BLAST_RADIUS),
      );
      m.say(
        'commander',
        t('Nó sắp nổ! Tăng tốc, ra khỏi đó ngay!', 'It is going up! Boost, get out of there now!'),
        6,
      );
      // Along the trench to the nearer end, then on into the open.
      const isAhead = boss.toLocal(player.position).z > -40;
      const way = boss.toWorld(new Vector3(0, 55, (isAhead ? 1 : -1) * 2600));
      m.mark(way, 'objective', t('Lối ra', 'Way out'), 'fly');
      yield () => {
        m.deadline = boss.isAlive ? boss.blowsAt : null;
        return !boss.isAlive;
      };
    }
    m.concludeGoals();
    m.say(
      'commander',
      t(
        'Vành đai không còn nữa. Mảnh khoá thứ chín. Giờ chỉ còn Null Crown.',
        'The ring is gone. The ninth key shard. Now only the Null Crown is left.',
      ),
      8,
    );
    yield 7;
  },
};

const MIDDLE = new Vector3(0, 50, 0);
