import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Text } from '@/contracts/text';
import { PRISM_IDS, PrismWarden } from '@/gameplay/enemies/PrismWarden';
import type { MissionDef, MissionMarker } from '@/gameplay/Mission';

import { addCrystals } from './terrain';

const t = (vi: string, en: string): Text => ({ vi, en });

/** 5-5: the Prism Warden. */
export const WARDEN: MissionDef = {
  id: '5-5',
  chapter: 5,
  kind: 'boss',
  title: t('Prism Warden', 'The Prism Warden'),
  briefing: t(
    'Kẻ canh giữ Prism Expanse giấu trái tim trong lớp vỏ không gì xuyên thủng. Nó bắn vòng qua các gương bay quanh mình. Phá gương đúng lúc vệt đỏ gấp trên đó, tia sáng sẽ dội ngược về tim nó.',
    'The guardian of Prism Expanse hides its heart in a shell that nothing gets through. It shoots over the mirrors in its orbit. Break a mirror while the red line bends on it, and the beam goes back into its heart.',
  ),
  goal: t(
    'Phá gương để tim nó lộ ra, rồi bắn vào tim',
    'Break its mirrors to open the heart, then shoot the heart',
  ),
  threats: ['boss_prism_warden', 'prism_warden_mirror'],
  bonus: t('Phá cả bốn lăng kính quanh thân nó', 'Destroy all four prisms around its waist'),
  reward: 580,
  start: { position: new Vector3(0, 60, -2200), yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: new Vector3(-1200, -60, -2500), yaw: 0.45 },
    { id: 'fuel', service: 'fuel', position: new Vector3(1200, 90, -2500), yaw: -0.45 },
  ],
  clearings: [
    { position: new Vector3(0, 60, -2200), radius: 450 },
    { position: Vector3.Zero(), radius: 1900 },
  ],
  terrain(world) {
    // Few and far apart: enough for a beam to come back, never enough to lose the overview.
    addCrystals(world, '5-5/arena', [
      [-1250, 160, 420, 150],
      [1180, -140, 640, 160],
      [260, 300, 1380, 150],
      [-820, -260, -1000, 130],
      [980, 240, -880, 140],
      [-300, -420, 1150, 120],
      [1500, 60, -220, 120],
      [-1450, -40, -420, 130],
    ]);
  },
  *script(m) {
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    m.mark(m.station('fuel'), 'station', t('Trạm nhiên liệu', 'Fuel station'));
    const warden = new PrismWarden();
    m.enter(warden, new Vector3(0, 0, 250));
    warden.velocity.setAll(0);
    warden.rotation.set(0, 0, 0, 1);
    const name = t('Prism Warden', 'Prism Warden');
    let marker: MissionMarker | null = m.mark(warden, 'boss', name);

    /** Waits, and hides the marker while finding the real one is the task. */
    const until = (isDone: () => boolean) => (): boolean => {
      m.bonusDone ||= warden.parts.countBroken(PRISM_IDS) === PRISM_IDS.length;
      if (warden.isSplit && marker) {
        m.unmark(marker);
        marker = null;
      } else if (!warden.isSplit && !marker && warden.isAlive) {
        marker = m.mark(warden, 'boss', name);
      }
      return isDone() || !warden.isAlive;
    };

    m.goal(
      t('Làm nó mù', 'Blind it'),
      t(
        'Phá gương, nhất là gương đang sáng dưới vệt đỏ',
        'Break its mirrors, best of all the one that glows under a red line',
      ),
      () => 1 - warden.parts.conditionOf('core'),
    );
    m.say(
      'scientist',
      t(
        'Vệt đỏ gấp ở gương nào, bắn vỡ gương đó. Tia sáng sẽ quay về chỗ nó.',
        'Wherever the red line bends, break that mirror. The beam will go back where it came from.',
      ),
      9,
    );
    yield until(() => warden.isOpen);
    if (warden.isAlive) {
      m.say(
        'commander',
        t('Tim nó lộ rồi! Bắn vào giữa!', 'Its heart is open! Hit the middle!'),
        5,
      );
    }
    yield until(() => warden.isSplit);
    if (warden.isAlive) {
      m.goal(
        t('Tìm bản thật', 'Find the real one'),
        t(
          'Bản sao không có bóng đổ và quay ngược chiều',
          'Images cast no shadow and turn the wrong way round',
        ),
        () => 1 - warden.parts.conditionOf('core'),
      );
      m.say(
        'scientist',
        t(
          'Chỉ một cái là thật! Tìm cái có bóng đổ. Ảnh trong gương luôn quay ngược chiều.',
          'Only one is real! Look for a shadow. And a mirror image always turns the other way.',
        ),
        9,
      );
    }
    yield until(() => warden.phase >= 3);
    if (warden.isAlive) {
      m.goal(
        t('Kết liễu nó', 'Finish it'),
        t(
          'Lồng sáng: chờ vòng ngoài loé xong, thoát qua khe hở',
          'Cage of light: wait for the outer ring to flash, then leave through a gap',
        ),
        () => 1 - warden.parts.conditionOf('core'),
      );
      m.say(
        'alien',
        t(
          'Ngươi nhìn vào ta... và thấy chính mình vỡ ra.',
          'Look at me... and see yourself break.',
        ),
      );
    }
    yield until(() => false);
    m.say(
      'commander',
      t(
        'Prism Warden đã vỡ tan. Mảnh khoá thứ năm là của ta.',
        'The Prism Warden is shattered. The fifth key shard is ours.',
      ),
      8,
    );
    yield 7;
  },
};
