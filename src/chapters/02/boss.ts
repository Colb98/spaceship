import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { JOINTS, Leviathan } from '@/gameplay/enemies/Leviathan';
import type { Landmark, MissionDef } from '@/gameplay/Mission';
import { Visibility } from '@/gameplay/Visibility';

import { t } from './text';

/** Blocks around the arena, large enough to stop the serpent. Each one breaks in the crash. */
const BLOCKS: readonly Landmark[] = [
  { position: new Vector3(-420, 60, -520), radius: 100 },
  { position: new Vector3(470, -90, -420), radius: 110 },
  { position: new Vector3(-690, -70, 160), radius: 125 },
  { position: new Vector3(700, 120, 240), radius: 115 },
  { position: new Vector3(-330, 190, 620), radius: 105 },
  { position: new Vector3(360, -170, 700), radius: 120 },
  { position: new Vector3(30, 300, 60), radius: 95 },
  { position: new Vector3(-60, -330, 130), radius: 118 },
  { position: new Vector3(-980, 150, 820), radius: 135 },
  { position: new Vector3(1010, -60, 900), radius: 140 },
  { position: new Vector3(-760, 230, -640), radius: 122 },
  { position: new Vector3(880, 210, -520), radius: 112 },
].map((block) => ({ ...block, surface: 'ice' as const }));

/** 2-5: the serpent in the ice. */
export const boss: MissionDef = {
  id: '2-5',
  chapter: 2,
  kind: 'boss',
  title: t('Leviathan', 'Leviathan'),
  briefing: t(
    'Một con rắn máy dài sáu trăm mét ngủ trong bãi băng, và máy gây nhiễu im tiếng đã đánh thức nó. Bắn các khớp phát sáng: mỗi khớp vỡ, nó mất hai đốt và bơi nhanh hơn. Đứng trước một khối băng lớn, để nó lao vào, rồi né.',
    'A machine serpent six hundred metres long slept in the ice until the jammers fell silent. Shoot its glowing joints: each one costs it two links and makes it faster. Stand in front of a large block of ice, let it charge, and dodge.',
  ),
  goal: t(
    'Phá sáu khớp sáng, rồi bắn lõi trong họng nó',
    'Break six glowing joints, then hit the core in its maw',
  ),
  threats: ['boss_leviathan'],
  extras: ['boss_leviathan_body', 'boss_leviathan_tail', 'ice_chunk'],
  bonus: t('Dụ nó đâm vào băng sáu lần', 'Make it crash into the ice six times'),
  reward: 380,
  start: { position: new Vector3(0, 0, -2100), yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: new Vector3(-900, 60, -2200), yaw: 0.4 },
    { id: 'fuel', service: 'fuel', position: new Vector3(900, -40, -2200), yaw: -0.4 },
  ],
  clearings: [
    { position: new Vector3(0, 0, -2100), radius: 420 },
    { position: Vector3.Zero(), radius: 480 },
    ...BLOCKS.map(({ position, radius }) => ({ position, radius: radius + 60 })),
  ],
  landmarks: BLOCKS,
  *script(m) {
    const { world } = m;
    world.visibility = new Visibility(world, 1100);
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    m.mark(m.station('fuel'), 'station', t('Trạm nhiên liệu', 'Fuel station'));
    const serpent = new Leviathan();
    m.enter(serpent, new Vector3(200, 40, 300));
    m.mark(serpent, 'boss', t('Leviathan', 'Leviathan'));
    m.watch(() => {
      m.bonusDone ||= serpent.crashes >= 6;
    });
    m.goal(
      t('Phá các khớp sáng', 'Break the glowing joints'),
      t(
        'Khớp viền vàng dọc thân. Chúng mở toang khi nó choáng hoặc cuộn mình',
        'Marked in gold along its body. They open wide while it is stunned or coiled',
      ),
      () => serpent.parts.countBroken(JOINTS) / JOINTS.length,
    );
    m.say(
      'scientist',
      t(
        'Nó dò mồi bằng chính thứ tiếng ồn của mấy cái máy kia. Các khớp phát sáng là chỗ yếu duy nhất!',
        'It hunts with the same noise the jammers made. The glowing joints are its only weak spots!',
      ),
      8,
    );
    const isDown = (): boolean => !serpent.isAlive;
    yield () => serpent.crashes > 0 || serpent.phase >= 2 || isDown();
    if (serpent.crashes > 0 && !isDown()) {
      m.say(
        'commander',
        t(
          'Nó đâm vào băng rồi, choáng váng! Bắn vào các khớp!',
          'It hit the ice and lies stunned! Shoot the joints!',
        ),
      );
    } else if (!isDown()) {
      m.say(
        'engineer',
        t(
          'Nó lao thẳng một đường và không kịp rẽ. Đứng trước khối băng lớn rồi né ở giây cuối.',
          'It charges in a straight line and cannot turn. Stand in front of a big block and dodge late.',
        ),
        7,
      );
    }
    yield () => serpent.phase >= 2 || isDown();
    if (!isDown()) {
      m.say(
        'scout',
        t(
          'Nó đang cuộn quanh bạn! Thoát ra phía trên hoặc phía dưới vòng, hoặc bắn vỡ một khớp!',
          'It is coiling around you! Leave through the open side of the ring, or break a joint!',
        ),
        7,
      );
    }
    yield () => serpent.phase >= 3 || isDown();
    if (!isDown()) {
      m.goal(
        t('Bắn lõi trong họng', 'Hit the core in its maw'),
        t('Họng mở khi nó phun lạnh hoặc choáng', 'The maw opens when it breathes or lies stunned'),
        () => 1 - serpent.parts.conditionOf('core'),
      );
      m.say('alien', t('Ngắn hơn... nhanh hơn... đói hơn.', 'Shorter... faster... hungrier.'), 5);
    }
    yield isDown;
    m.say(
      'commander',
      t(
        'Leviathan đã chìm vào băng. Mảnh khoá thứ hai là của ta. Màn sương đang tan.',
        'The Leviathan sleeps under the ice for good. The second key shard is ours, and the fog is lifting.',
      ),
      8,
    );
    yield 7;
  },
};
