import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Text } from '@/contracts/text';
import { Ace } from '@/gameplay/enemies/Ace';
import type { AceBrief } from '@/gameplay/enemies/Ace';
import { GravityField } from '@/gameplay/hazards/GravityField';
import type { WellPlan } from '@/gameplay/hazards/GravityField';
import type { MissionDef, MissionMarker } from '@/gameplay/Mission';

import { CHAPTER, t } from './common';

const START = new Vector3(0, 0, -1900);

/** Three wells around the middle of the arena: never far from one, never between two. */
const WELLS: readonly WellPlan[] = [
  { position: new Vector3(-620, 40, 60), core: 38, reach: 620, strength: 66, slowest: 0.26 },
  { position: new Vector3(640, -90, 260), core: 38, reach: 620, strength: 66, slowest: 0.26 },
  { position: new Vector3(20, 130, 980), core: 46, reach: 720, strength: 72, slowest: 0.22 },
];

interface Rival {
  name: string;
  brief: AceBrief;
  /** What the radio says about the trick of this one. */
  hint: Text;
}

/** Her four fingers. Each has learnt one more ability of the player than the one before. */
const RIVALS: readonly Rival[] = [
  {
    name: 'Penumbra',
    brief: { tricks: ['decoy'], toughness: 1.75 },
    hint: t(
      'Penumbra thả mồi nhử mỗi khi né. Chiếc thật là chiếc còn đổi hướng.',
      'Penumbra drops decoys whenever it dodges. The real one is the one that still turns.',
    ),
  },
  {
    name: 'Antumbra',
    brief: { tricks: ['shieldBurst'], toughness: 1.6 },
    hint: t(
      'Antumbra nạp lại khiên ngay khi khiên sập. Bạn phải phá khiên nó hai lần.',
      'Antumbra refills its shield the moment it breaks. You will have to break it twice.',
    ),
  },
  {
    name: 'Umbra',
    brief: { tricks: ['emp'], toughness: 1.6 },
    hint: t(
      'Umbra có EMP. Thấy quả cầu đỏ quanh nó thì tránh xa, không là mất khiên.',
      'Umbra carries an EMP. When the red ball grows around it, get out or lose your shield.',
    ),
  },
  {
    name: 'Corona',
    brief: { tricks: ['overdrive', 'escorts'], toughness: 1.8 },
    hint: t(
      'Corona là kẻ cầm đầu. Nó gọi drone và đẩy súng quá giới hạn.',
      'Corona leads them. It calls drones and runs its guns past their limit.',
    ),
  },
];

/** 10-2: four duels with pilots who know everything the player knows. */
export const aces: MissionDef = {
  id: '10-2',
  chapter: CHAPTER,
  kind: 'assault',
  title: t('Đấu đội Ace', 'Four of a kind'),
  briefing: t(
    'Bốn phi công Ace canh cửa Null Crown. Chúng né đạn, phá khoá tên lửa và có kỹ năng như bạn. Nhưng gần giếng hấp dẫn, thời gian trôi chậm với mọi thứ trừ bạn: ở đó chúng không kịp né. Hãy dụ chúng bay ngang qua giếng.',
    'Four Aces guard the gate of the Null Crown. They roll out of the way, break missile locks and have your own abilities. But next to a gravity well time runs slowly for everything except you, and their reflexes with it. Lead them past a well.',
  ),
  goal: t('Đánh bại bốn phi công Ace', 'Defeat the four Aces'),
  threats: ['alien_ace', 'alien_drone'],
  bonus: t('Hạ hai Ace trong vùng thời gian chậm', 'Bring down two Aces in slow time'),
  reward: 410,
  start: { position: START, yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: new Vector3(-950, 120, -2300), yaw: 0.5 },
    { id: 'fuel', service: 'fuel', position: new Vector3(950, 60, -2300), yaw: -0.5 },
  ],
  clearings: [
    { position: START, radius: 450 },
    { position: new Vector3(0, 0, 350), radius: 1350 },
  ],
  terrain(world) {
    const field = GravityField.of(world);
    for (const plan of WELLS) field.open(plan);
  },
  *script(m) {
    const { world, player } = m;
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    m.mark(m.station('fuel'), 'station', t('Trạm nhiên liệu', 'Fuel station'));
    const squad = RIVALS.map(({ brief }, i) => {
      const ace = new Ace(brief);
      ace.isWatching = true;
      ace.isUntouchable = true;
      ace.priority = -Infinity;
      return m.enter(ace, new Vector3((i - 1.5) * 260, 260, 900));
    });
    let slowKills = 0;
    world.events.on('explosion', ({ entityId }) => {
      const ace = squad.find(({ id }) => id === entityId);
      if (!ace || world.paceAt(ace.position) > 0.72) return;
      slowKills++;
      m.bonusDone ||= slowKills >= 2;
    });
    const down = (): number => squad.filter(({ isAlive }) => !isAlive).length;
    const markers = new Map<Ace, MissionMarker>();
    /** Sends one of them into the duel. */
    const challenge = (index: number): Ace | null => {
      const [ace, rival] = [squad[index], RIVALS[index]];
      if (!ace || !rival) return null;
      ace.isWatching = false;
      ace.isUntouchable = false;
      ace.priority = 200;
      markers.set(ace, m.mark(ace, 'elite', t(rival.name, rival.name)));
      return ace;
    };
    const wounds = (...fighters: (Ace | null)[]): (() => number) => {
      return () =>
        1 -
        fighters.reduce((sum, ace) => {
          return sum + (ace?.isAlive ? ace.parts.conditionOf('hull') : 0);
        }, 0) /
          Math.max(1, fighters.length);
    };

    yield 1;
    m.say(
      'alien',
      t(
        'Bốn đứa này bay như ngươi. Ta dạy chúng bằng cách nhìn ngươi. Từng đứa một... cho công bằng.',
        'These four fly as you do. I taught them by watching you. One at a time... to be fair.',
      ),
      8,
    );
    m.goal(
      t('Vào đấu trường', 'Enter the arena'),
      t('Ba giếng hấp dẫn, bốn đối thủ', 'Three gravity wells, four rivals'),
      () => down() / squad.length,
    );
    const middle = new Vector3(0, 40, -250);
    const entry = m.mark(middle, 'objective', t('Đấu trường', 'The arena'), 'fly');
    yield () => m.distanceTo(middle) < 420;
    m.unmark(entry);

    for (const index of [0, 1]) {
      const rival = RIVALS[index];
      const ace = challenge(index);
      if (!ace || !rival) continue;
      m.goal(
        t(`Đấu với ${rival.name}`, `Duel with ${rival.name}`),
        t(
          'Gần giếng, thời gian chậm lại: nó không kịp né',
          'Next to a well time runs slowly: it cannot dodge there',
        ),
        wounds(ace),
      );
      m.say('scout', rival.hint, 7);
      yield m.gone([ace]);
      if (index === 0) {
        m.say(
          'scientist',
          t(
            'Bạn thấy chưa? Sát giếng, đạn của nó gần như đứng yên. Với bạn thì không. Tận dụng đi!',
            'Did you see? Close to the well its shots all but stood still. You did not. Use that!',
          ),
          7,
        );
      }
      yield 3.5;
    }

    // The turn: the other two have seen enough, and rules were only meant for the losers.
    m.say('alien', t('Lịch sự thế đủ rồi.', 'That is enough courtesy.'), 4);
    yield 2.5;
    const last = [challenge(2), challenge(3)];
    m.goal(
      t('Umbra và Corona cùng lúc', 'Umbra and Corona at once'),
      t(
        'Tách chúng ra, dụ từng chiếc vào giếng',
        'Split them up, lead one after the other to a well',
      ),
      wounds(...last),
    );
    m.say(
      'commander',
      t(
        'Hai chiếc cùng lao vào! Chúng phá luật rồi. Vậy thì ta cũng khỏi giữ kẽ.',
        'Both of them, together! So much for the rules. Then you need none either.',
      ),
      6,
    );
    yield 7;
    for (const index of [2, 3]) {
      const rival = RIVALS[index];
      if (!squad[index]?.isAlive || !rival) continue;
      m.say('scout', rival.hint, 7);
      yield 8;
    }
    yield m.gone(squad, 1);
    const survivor = squad.find(({ isAlive }) => isAlive);
    if (survivor && player.isAlive) {
      const name = RIVALS[squad.indexOf(survivor)]?.name ?? 'Ace';
      m.goal(
        t(`Hạ nốt ${name}`, `Finish ${name}`),
        t('Chiếc cuối cùng', 'The last one'),
        wounds(survivor),
      );
      m.say('scout', t(`Chỉ còn ${name}!`, `Only ${name} left!`), 4);
      yield m.gone(squad);
    }
    m.concludeGoals();
    yield 1.5;
    m.say(
      'alien',
      t(
        'Ngươi dùng giếng của ta... nhanh hơn cả ta. Chuyện đó... chưa từng xảy ra.',
        'You used my own wells... faster than I do. That is... new.',
      ),
      7,
    );
    yield 5.5;
  },
};
