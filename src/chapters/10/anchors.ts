import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Ace } from '@/gameplay/enemies/Ace';
import { Blinker } from '@/gameplay/enemies/Blinker';
import { CrownAnchor } from '@/gameplay/enemies/CrownAnchor';
import { GravityField } from '@/gameplay/hazards/GravityField';
import type { Mission, MissionDef, MissionMarker } from '@/gameplay/Mission';
import type { Script } from '@/gameplay/Script';

import { CHAPTER, discOf, t } from './common';

const ID = '10-4';
const { toHole } = discOf(ID, 1300, 620);
const START = new Vector3(0, 0, -2200);
const FIRST = new Vector3(-250, 60, -450);
const SECOND = new Vector3(1150, -140, 650);
const THIRD = new Vector3(-450, 260, 1500);
/** Loose wells between the anchors: stepping stones for whoever wants to be fast. */
const STONES = [
  { position: new Vector3(520, 0, 60), core: 26, reach: 520, strength: 60, slowest: 0.45 },
  { position: new Vector3(420, 140, 1250), core: 26, reach: 520, strength: 60, slowest: 0.45 },
] as const;
/** Damage each clamp takes. */
const TOUGHNESS = { easy: 360, normal: 430, hard: 490 } as const;
/** Metres beside the core where the marker leads past: clear of the ring, deep in the well. */
const PASS_DISTANCE = 215;
/** Way of the last anchor to the line it must not cross, in metres, and its time for that. */
const FALL_WAY = 3300;
const FALL_SECONDS = { easy: 200, normal: 175, hard: 150 } as const;

/**
 * Leads the pilot through one anchor: past its well while the clamps are shut, and guns on the
 * clamps while they strain. Ends when nothing is left of it.
 */
function* breakAnchor(m: Mission, anchor: CrownAnchor): Script {
  const { player } = m;
  const flag = m.mark(anchor, 'elite', t('Neo trọng lực', 'Gravity anchor'));
  const pass = new Vector3();
  const guide: { way: MissionMarker | null } = { way: null };
  let side = 1;
  yield () => {
    if (!anchor.isAlive || anchor.isCollapsing) return true;
    if (anchor.isStrained) {
      if (guide.way) m.unmark(guide.way);
      guide.way = null;
      flag.order = 'shoot';
      return false;
    }
    delete flag.order;
    // A point beside the ring: close enough to be flung, on the side the ship is on.
    const toAnchor = anchor.position.subtract(player.position);
    const across = Vector3.Cross(Vector3.UpReadOnly, toAnchor);
    if (!guide.way) side = Vector3.Dot(across, player.velocity) < 0 ? -1 : 1;
    if (across.lengthSquared() < 1) across.set(1, 0, 0);
    if (m.distanceTo(anchor.position) > 260 || !guide.way) {
      across.normalize().scaleToRef(side * PASS_DISTANCE, pass);
      pass.addInPlace(anchor.position).addInPlace(toAnchor.normalize().scaleInPlace(110));
    }
    guide.way ??= m.mark(pass, 'objective', t('Lướt qua đây', 'Skim past here'), 'fly');
    return false;
  };
  if (guide.way) m.unmark(guide.way);
  m.unmark(flag);
  if (!anchor.isAlive) return;
  // It falls in on itself: straight away from it.
  const out = player.position.subtract(anchor.position);
  if (out.lengthSquared() < 1) out.set(0, 0, -1);
  const refuge = out.normalize().scale(900).addInPlace(anchor.position);
  const exit = m.mark(refuge, 'objective', t('Ra xa!', 'Get away!'), 'fly');
  yield () => !anchor.isAlive;
  m.unmark(exit);
}

/** 10-4: three anchors that only open to a ship that steals speed from them. */
export const anchors: MissionDef = {
  id: ID,
  chapter: CHAPTER,
  kind: 'sabotage',
  title: t('Ba cái neo của vương miện', 'The anchors of the crown'),
  briefing: t(
    'Ba neo trọng lực bám vào rìa hố đen, mỗi cái giữ một giếng ở giữa. Các ngàm của chúng đóng kín, chỉ gồng lên và hở ra khi có tàu lướt sát giếng để lấy đà. Bay sát lõi, văng ra, quay lại và bắn. Khi neo sập, dùng chính tốc độ đó mà thoát.',
    'Three gravity anchors cling to the edge of the black hole, each around a well of its own. Their clamps are shut tight. They only strain and open when a ship skims the well and steals its speed. Fly close to the core, let it fling you, turn and shoot. When an anchor caves in, that same speed gets you out.',
  ),
  goal: t('Phá ba neo trọng lực', 'Destroy the three gravity anchors'),
  threats: ['alien_crown_anchor', 'alien_interceptor', 'alien_drone', 'alien_ace', 'alien_blinker'],
  bonus: t('Lấy đà từ giếng mười lần', 'Steal speed from a well ten times'),
  reward: 490,
  start: { position: START, yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: new Vector3(-900, 100, -2450), yaw: 0.4 },
    { id: 'fuel', service: 'fuel', position: new Vector3(900, 40, -2450), yaw: -0.4 },
  ],
  clearings: [
    { position: START, radius: 450 },
    { position: new Vector3(200, 60, 400), radius: 1800 },
    ...Array.from({ length: 6 }, (_, i) => ({
      position: THIRD.add(toHole.scale((i + 1) * 620)),
      radius: 620,
    })),
  ],
  terrain(world) {
    const field = GravityField.of(world);
    for (const stone of STONES) field.open(stone);
  },
  *script(m) {
    const { world } = m;
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    m.mark(m.station('fuel'), 'station', t('Trạm nhiên liệu', 'Fuel station'));
    const field = GravityField.of(world);
    const toughness = TOUGHNESS[m.difficulty];
    const crown = [FIRST, SECOND, THIRD].map((at, i) =>
      new CrownAnchor({ toughness: toughness * (0.85 + i * 0.05), pulseEvery: 19 - i }).settle(
        world,
        at,
      ),
    );
    const [first, second, third] = crown;
    if (!first || !second || !third) return;
    // Those that are not next keep quiet, or the arena would be all red.
    second.isAsleep = true;
    third.isAsleep = true;
    m.watch(() => {
      m.bonusDone ||= field.passes >= 10;
    });
    const progress = (): number => crown.reduce((sum, anchor) => sum + anchor.progress, 0) / 3;

    m.goal(
      t('Phá neo thứ nhất', 'Break the first anchor'),
      t('Lướt sát lõi: các ngàm sẽ gồng và hở ra', 'Skim the core: the clamps strain and open'),
      progress,
    );
    yield 1;
    m.say(
      'engineer',
      t(
        'Bắn từ xa vô ích, ngàm đóng chặt lắm. Lao sát qua lõi! Nó phải gồng lên, còn bạn được cả tốc độ lẫn nhiên liệu.',
        'Shooting from afar is useless, those clamps are shut. Dive past the core! It has to strain, and you get speed and fuel for free.',
      ),
      9,
    );
    m.drones(6, FIRST.add(new Vector3(400, 200, 300)));
    yield* breakAnchor(m, first);
    m.say(
      'scientist',
      t(
        'Một cái đã sập. Lạ thật... hố đen không hề mạnh lên. Vậy mấy cái neo này đang giữ thứ gì?',
        'One is gone. Strange... the hole did not get any stronger. Then what are these anchors holding?',
      ),
      8,
    );
    yield 2;

    second.isAsleep = false;
    m.goal(
      t('Phá neo thứ hai', 'Break the second anchor'),
      t('Dùng giếng nhỏ giữa đường để tăng tốc', 'Use the small well on the way to gain speed'),
      progress,
    );
    m.interceptors(2, SECOND.add(new Vector3(-200, 300, 500)));
    m.squad(1, () => new Blinker(), SECOND.add(new Vector3(300, -100, 400)));
    yield* breakAnchor(m, second);
    m.say(
      'alien',
      t(
        'Dừng tay. Ngươi không biết mình đang cắt cái gì đâu.',
        'Stop. You do not know what you are cutting.',
      ),
      6,
    );
    yield 3;

    // The turn: one anchor cannot hold it alone. It tears loose, and everything goes with it.
    third.isAsleep = false;
    toHole.scaleToRef(16, field.drift);
    const seconds = FALL_SECONDS[m.difficulty];
    toHole.scaleToRef(FALL_WAY / seconds, third.drift);
    const from = third.position.clone();
    const fallen = (): number => Vector3.Distance(third.position, from) / FALL_WAY;
    m.deadline = world.time + seconds;
    m.loseWhen(
      () => third.isAlive && !third.isCollapsing && fallen() >= 1,
      t('Neo cuối đã rơi qua chân trời', 'The last anchor fell beyond the horizon'),
    );
    m.goal(
      t('Đuổi theo neo cuối cùng', 'Chase the last anchor'),
      t('Phá nó trước khi nó rơi qua chân trời', 'Break it before it falls beyond the horizon'),
      progress,
    );
    m.say(
      'scout',
      t(
        'Neo cuối bung ra rồi! Nó đang rơi về phía hố đen, và kéo theo mọi thứ. Đuổi theo!',
        'The last one tore loose! It falls towards the hole and drags everything along. After it!',
      ),
      7,
    );
    m.squad(
      1,
      () => new Ace({ tricks: ['shieldBurst'], toughness: 0.8 }),
      THIRD.add(new Vector3(300, 300, 200)),
    );
    yield* breakAnchor(m, third);
    m.deadline = null;
    field.drift.setAll(0);
    m.concludeGoals();
    yield 1;
    m.say(
      'scientist',
      t(
        'Giờ tôi hiểu rồi. Neo không kéo hạm đội xuống. Chúng giữ cho MỤ TA khỏi rơi. Suốt chừng ấy năm.',
        'Now I see it. The anchors did not pull our fleet down. They kept HER from falling. All these years.',
      ),
      8,
    );
    yield 7;
    m.say(
      'alien',
      t('Vậy thì... tất cả chúng ta cùng rơi.', 'Then... we shall all fall together.'),
      6,
    );
    yield 5;
  },
};
