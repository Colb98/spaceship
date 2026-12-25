import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Text } from '@/contracts/text';
import { Eclipse } from '@/gameplay/enemies/Eclipse';
import { EclipseHulk } from '@/gameplay/enemies/EclipseHulk';
import { Freighter } from '@/gameplay/Freighter';
import { GravityField } from '@/gameplay/hazards/GravityField';
import type { Mission, MissionDef, MissionMarker, Speaker } from '@/gameplay/Mission';
import type { Script } from '@/gameplay/Script';
import { sendWingman, Wingman } from '@/gameplay/Wingman';

import { CHAPTER, discOf, t } from './common';

const ID = '10-5';
const { toHole } = discOf(ID, 1300, 620);
const START = new Vector3(0, 60, -2350);
const HOME = new Vector3(0, 0, 420);
/** Rocks around the arena: cover from everything but the main gun, which burns them away. */
const COVER = [
  { position: new Vector3(-760, 60, -560), radius: 125 },
  { position: new Vector3(830, -120, -420), radius: 135 },
  { position: new Vector3(-1120, -90, 520), radius: 150 },
  { position: new Vector3(1180, 170, 640), radius: 140 },
  { position: new Vector3(60, 380, -760), radius: 105 },
  { position: new Vector3(-120, -430, -520), radius: 115 },
  { position: new Vector3(-700, 260, 1450), radius: 130 },
  { position: new Vector3(760, -240, 1500), radius: 130 },
] as const;

/** Whoever was there remembers the old machine, and the way it was beaten. */
const REMEMBERED: Readonly<Record<string, { speaker: Speaker; text: Text }>> = {
  boss_broodmother: {
    speaker: 'commander',
    text: t(
      'Đó là dàn laser của Broodmother! Mụ nhớ tất cả chúng. Lách giữa các tia!',
      'That is the fan of the Broodmother! She remembers them all. Slip between the beams!',
    ),
  },
  boss_leviathan: {
    speaker: 'scout',
    text: t(
      'Leviathan?! Nó vẫn lao thẳng như xưa. Đứng trước khối đá rồi né!',
      'The Leviathan?! Still charging in a straight line. Stand before a rock and dodge!',
    ),
  },
  boss_forge_titan: {
    speaker: 'engineer',
    text: t(
      'Búa từ trường của Forge Titan! Nó hút bạn vào quả cầu đỏ. Tăng tốc ra xa!',
      'The hammer of the Forge Titan! It pulls you into the red ball. Boost away from it!',
    ),
  },
  boss_mycelion: {
    speaker: 'scientist',
    text: t(
      'Xúc tu của Mycelion. Chúng quất chéo nhau, rồi quất theo bạn. Đừng bay thẳng!',
      'The arms of the Mycelion. They cross, and then they follow you. Do not fly straight!',
    ),
  },
  boss_prism_warden: {
    speaker: 'scientist',
    text: t(
      'Lồng tia của Prism Warden! Chờ vòng ngoài loé lên, rồi chui qua khe hở.',
      'The cage of the Prism Warden! Wait for the outer ring to flash, then out through a gap.',
    ),
  },
  boss_revenant: {
    speaker: 'scout',
    text: t(
      'Cú lao cắt của Revenant. Nó khoá hướng trước khi lao: lúc đó hãy né!',
      'The slash of the Revenant. He locks his course before he comes: dodge right then!',
    ),
  },
  boss_tempest_gale: {
    speaker: 'engineer',
    text: t(
      'Cặp Tempest và tia sét của chúng! Tia quét từ trên xuống: chui qua phía trên nó.',
      'The Tempest Twins and their arc! It sweeps down on you: pass above it.',
    ),
  },
  boss_riftweaver: {
    speaker: 'scientist',
    text: t(
      'Sợi tơ của Riftweaver, từ sau lưng! Né đi, rồi bắn ngược vào cổng: nó dẫn thẳng tới tim mụ!',
      'A thread of the Riftweaver, from behind! Dodge, then shoot back into the portal: it leads to her heart!',
    ),
  },
  boss_bastion: {
    speaker: 'commander',
    text: t(
      'Tường laser của Bastion. Bức nào cũng có khe hở, như trong con hào hôm ấy.',
      'The walls of the Bastion. There is a gap in each, just like in the trench.',
    ),
  },
};

/** Ships of the fleet that cross the arena behind her guns and leave supplies for the pilot. */
function* supplyRun(m: Mission, names: readonly string[]): Script {
  const { world, player } = m;
  const side = player.position.x < 0 ? -1 : 1;
  const ships = names.map((name, i) => {
    const ship = new Freighter({
      kind: name === 'Halcyon' ? 'ship_tanker' : 'ship_freighter',
      speed: 150,
      toughness: 6,
    });
    const from = new Vector3(side * (1500 + i * 160), 260 + i * 70, -2300 - i * 180);
    ship.teleport(from);
    ship.sailTo(
      new Vector3(side * (900 + i * 130), 220 + i * 60, -950),
      new Vector3(side * (-900 - i * 130), 240 + i * 60, -1050),
      new Vector3(side * -1700, 260, -2600),
    );
    m.mark(ship, 'ally', t(name, name));
    return world.spawn(ship);
  });
  yield 7;
  for (let i = 0; i < 3; i++) {
    for (const ship of ships) {
      if (!ship.isAlive) continue;
      const kind = i === 1 ? 'ammo' : 'repairKit';
      world.pickups.drop(world, kind, kind === 'ammo' ? 6 : 1, ship.position, Vector3.Zero());
    }
    yield 3;
  }
}

/** 10-5: the end of the campaign. */
export const eclipse: MissionDef = {
  id: ID,
  chapter: CHAPTER,
  kind: 'boss',
  title: t('Eclipse', 'Eclipse'),
  briefing: t(
    'Giọng nói ấy có một thân xác: Eclipse, con tàu đã sinh ra mọi thứ ta từng đánh bại. Sáu máy phát trên vành đĩa giữ sáu múi khiên. Chúng chỉ hở khi pháo chính hút cạn ánh sáng của mụ, và khẩu pháo đó bắn xuyên mọi vật che. Hãy lấy đà từ chính các giếng mụ ném ra để chạy trước tia pháo.',
    'The voice has a body: Eclipse, the ship that gave birth to everything we ever fought. Six generators on her rim hold six segments of a shield. They lie bare only while the main gun drinks all her light, and that gun shoots through any cover. Steal speed from the wells she throws at you, and stay ahead of the beam.',
  ),
  goal: t(
    'Phá sáu máy phát khiên, rồi bắn vào tim Eclipse',
    'Break six shield generators, then hit the heart of Eclipse',
  ),
  threats: ['boss_eclipse', 'alien_drone', 'alien_interceptor'],
  extras: [
    'boss_eclipse_hulk',
    // What she remembers is shown as an echo of the old machine.
    'boss_leviathan',
    'boss_forge_titan',
    'boss_revenant',
    'boss_tempest_gale',
    'boss_tempest_surge',
    'player_vanguard',
    'player_gunship',
    'ship_freighter',
    'ship_tanker',
  ],
  bonus: t('Không để pháo chính bắn trúng', 'Never get hit by the main gun'),
  reward: 900,
  start: { position: START, yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: new Vector3(-1300, -80, -2500), yaw: 0.5 },
    { id: 'fuel', service: 'fuel', position: new Vector3(1300, 100, -2500), yaw: -0.5 },
  ],
  clearings: [
    { position: START, radius: 450 },
    { position: HOME, radius: 2000 },
  ],
  landmarks: COVER,
  terrain(world) {
    // Empty for now: she opens the wells herself.
    GravityField.of(world);
  },
  *script(m) {
    const { world, player } = m;
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    m.mark(m.station('fuel'), 'station', t('Trạm nhiên liệu', 'Fuel station'));
    const boss = world.spawn(new Eclipse().settle(HOME, player.position));
    boss.sleep();
    const banner = m.mark(boss, 'boss', t('Eclipse', 'Eclipse'));
    m.bonusDone = true;
    const wings: Wingman[] = [];
    let known: string | null = null;
    let thread: MissionMarker | null = null;
    const heard = new Set<string>();
    /** Radio lines about what she remembers, and the way through her thread while it is open. */
    m.watch(() => {
      if (boss.hits > 0) m.bonusFailed = true;
      if (boss.remembered !== known) {
        known = boss.remembered;
        const memory = known === null ? undefined : REMEMBERED[known];
        if (known !== null && memory && !heard.has(known)) {
          heard.add(known);
          m.say(memory.speaker, memory.text, 6);
        }
      }
      const isOpen = boss.thread?.portal.isOpen(world.time) === true;
      const mouth = isOpen && world.time > (boss.thread?.burntOutAt ?? 0) ? boss.thread?.at : null;
      if (thread && thread.target !== mouth) {
        m.unmark(thread);
        thread = null;
      }
      if (mouth && !thread) {
        thread = m.mark(mouth, 'objective', t('Bắn vào đây', 'Shoot in here'), 'shoot');
      }
    });
    const isUp = (): boolean => boss.isAlive;
    const orDown = (isDone: () => boolean) => (): boolean => isDone() || !boss.isAlive;

    m.goal(
      t('Đối mặt với giọng nói', 'Face the voice'),
      t('Eclipse đang chờ', 'Eclipse is waiting'),
    );
    yield 1.5;
    m.say(
      'alien',
      t(
        'Mười năm chiến tranh của các ngươi. Với ta... chỉ là một buổi chiều.',
        'Your war of ten years. To me it was... one afternoon.',
      ),
      6,
    );
    yield () => m.distanceTo(boss.position) < 1950;
    boss.wake();
    const progress = (): number =>
      1 - (boss.segmentsLeft * 0.11 + 0.34 * boss.parts.conditionOf('core'));
    m.goal(
      t('Phá ba máy phát đầu tiên', 'Break the first three generators'),
      t('Chúng hở ra khi quầng sáng của mụ tắt', 'They lie bare while her corona is dark'),
      progress,
    );
    m.say(
      'scientist',
      t(
        'Khi quầng sáng tắt là pháo chính đang nạp: nguy hiểm nhất, nhưng cũng là lúc máy phát trần trụi. Bay nhanh hơn tia quét!',
        'When her corona goes dark the main gun is loading: the worst moment, and the only one when the generators lie bare. Outrun the sweep!',
      ),
      10,
    );

    yield orDown(() => boss.phase >= 2);
    if (isUp()) {
      m.goal(
        t('Phá ba máy phát còn lại', 'Break the other three generators'),
        t('Bạn bè đang giữ chân mụ', 'Your friends keep her busy'),
        progress,
      );
      m.say(
        'alien',
        t('Một mình ngươi... mà ồn ào đến thế.', 'One of you alone... and so much noise.'),
        4,
      );
      yield orDown(waitFor(m, 4));
      m.say(
        'commander',
        t(
          'Ai bảo là một mình? Riley, đưa đội bay của cô vào! Mọi tàu còn bay được: theo tôi!',
          'Who said alone? Riley, take your wing in! Every ship that can still fly: with me!',
        ),
        7,
      );
      const kinds = ['player_vanguard', 'player_gunship', 'player_gunship'] as const;
      kinds.forEach((kind, i) => {
        const pilot = new Wingman(kind, i);
        pilot.order = { kind: 'attack', target: () => (boss.isAlive ? boss : null) };
        const at = START.add(new Vector3((i - 1) * 130, 130 + i * 25, -260));
        wings.push(sendWingman(world, pilot, at, HOME.subtract(at)));
        m.mark(pilot, 'ally', i === 0 ? t('Riley', 'Riley') : null);
      });
      yield orDown(waitFor(m, 14));
      if (isUp()) {
        m.say(
          'trader',
          t(
            'Ash và Birch đang tới, khoang đầy đồ sửa chữa! Bọn tôi nợ bạn cả bốn trăm mạng người.',
            'Ash and Birch coming through, holds full of spare parts! We owe you four hundred lives.',
          ),
          7,
        );
        yield* supplyRun(m, ['Ash', 'Birch']);
      }
    }

    yield orDown(() => boss.phase >= 3);
    if (isUp()) {
      m.goal(
        t('Bắn vào tim Eclipse', 'Hit the heart of Eclipse'),
        t(
          'Vòng sang bên sườn: tim nằm sau chiếc đĩa đen',
          'Fly round to her side: the heart lies behind the black disc',
        ),
        progress,
      );
      m.say(
        'alien',
        t(
          'Ta đã nhắm mắt để khỏi thấy mình cô độc. Rồi các ngươi... thắp đèn.',
          'I closed my eyes so as not to see that I am alone. And then you... lit lamps.',
        ),
        7,
      );
      yield orDown(waitFor(m, 9));
      if (isUp()) {
        m.say(
          'trader',
          t(
            'Halcyon đây, bồn đầy và không cái nào đang nổ! Đồ tiếp tế cho bạn, lần cuối nhé!',
            'Halcyon here, tanks full and none of them exploding! Supplies for you, one last time!',
          ),
          7,
        );
        yield* supplyRun(m, ['Halcyon', 'Cedar']);
      }
    }
    yield () => !boss.isAlive;
    m.unmark(banner);
    yield* ending(m, boss, wings);
  },
};

/** Her fall, and the last words on the radio. */
function* ending(m: Mission, boss: Eclipse, wings: readonly Wingman[]): Script {
  const { world, player } = m;
  m.concludeGoals();
  for (const well of GravityField.of(world).wells) well.close(2);
  const hulk = world.spawn(new EclipseHulk(boss, toHole));
  // Nobody shoots any more. The friends come close, one after the other.
  wings.forEach((pilot, i) => {
    const place = new Vector3((i - 1) * 70, 24 + i * 6, i === 1 ? 95 : 40);
    pilot.order = { kind: 'form', place: () => m.around(place.z, place.x, place.y) };
  });
  const lines: readonly (readonly [Speaker, Text, number])[] = [
    ['alien', t('Ngươi... tắt... ta rồi...', 'You... put... me out...'), 6],
    [
      'scout',
      t(
        'Nhìn kìa! Mụ đang rơi. Không ai đỡ mụ nữa. Trời ơi... mụ to thật.',
        'Look at her! She is falling. Nothing holds her now. Good grief... she is huge.',
      ),
      6,
    ],
    ['alien', t('Yên... tĩnh... quá. Ở... lại... với...', 'So... quiet. Stay... with...'), 8],
    [
      'scientist',
      t(
        'Càng xuống sâu, thời gian của mụ càng chậm. Từ cuối cùng ấy, ta sẽ còn nghe suốt một nghìn năm.',
        'The deeper she falls, the slower her time. We shall be hearing that last word for a thousand years.',
      ),
      9,
    ],
    ['engineer', t('Từ gì vậy?', 'What word is it?'), 3.5],
    [
      'scientist',
      t('Tôi sẽ nói cho anh biết khi mụ nói xong.', 'I will tell you when she has finished it.'),
      6,
    ],
    [
      'commander',
      t(
        'Mười hệ sao, và không còn giọng nói nào ra lệnh cho ta tắt đèn nữa. Chiến tranh kết thúc rồi.',
        'Ten systems, and no voice left that tells us to put out our lights. The war is over.',
      ),
      8,
    ],
    [
      'trader',
      t(
        'Chầu đầu tôi mời. Chầu hai cũng thế. Cả trạm Tern đang đợi bạn đấy!',
        'First round is on me. So is the second. All of Station Tern is waiting for you!',
      ),
      7,
    ],
    [
      'commander',
      t(
        'Về nhà thôi, phi công. Nhưng bầy đàn của mụ còn lang thang ngoài kia, không chủ. Bao giờ bạn thấy nhớ tiếng ồn... Mason có một danh sách.',
        'Come home, pilot. Her swarms still drift out there without a master, though. If you ever miss the noise... Mason keeps a list.',
      ),
      10,
    ],
  ];
  yield 2;
  // Nobody should miss this for looking the other way: she falls right in front of the hole.
  m.mark(hulk, 'objective', t('Eclipse', 'Eclipse'));
  yield 2;
  for (const [speaker, text, seconds] of lines) {
    m.say(speaker, text, seconds);
    yield seconds + 0.6;
    if (!player.isAlive) return;
  }
  hulk.isUntouchable = true;
  yield 1;
}

/** Condition that holds once so many seconds have passed. */
function waitFor(m: Mission, seconds: number): () => boolean {
  const until = m.world.time + seconds;
  return () => m.world.time >= until;
}
