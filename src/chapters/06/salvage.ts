import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { BlackBox } from '@/gameplay/BlackBox';
import { Leech } from '@/gameplay/enemies/Leech';
import { Scavenger } from '@/gameplay/enemies/Scavenger';
import type { Landmark, MissionDef } from '@/gameplay/Mission';
import { Prop } from '@/gameplay/Prop';

import { startPulsar } from './pulsar';
import { t } from './text';

const START = new Vector3(100, 60, -2450);
/** The bridge of the flagship, where the box is. */
const SITE = new Vector3(250, 0, 2050);
const HOME = new Vector3(-250, 40, -1650);
const NEST = new Vector3(5000, 900, 1900);
/** Large wrecks along the way home: the only shelter for ship and load. */
const HULKS: readonly Landmark[] = [
  { position: new Vector3(-60, 130, 2430), radius: 165, surface: 'metal' },
  { position: new Vector3(-400, 90, 1330), radius: 135, surface: 'metal' },
  { position: new Vector3(280, -60, 620), radius: 125, surface: 'metal' },
  { position: new Vector3(-380, 70, -180), radius: 135, surface: 'metal' },
  { position: new Vector3(380, 40, -930), radius: 120, surface: 'metal' },
];
/** Metres from the dock within which the load counts as delivered. */
const DELIVERED = 240;

/** 6-2: a heavy load on a cable, and everyone wants it. */
export const salvage: MissionDef = {
  id: '6-2',
  chapter: 6,
  kind: 'rescue',
  title: t('Trục vớt hộp đen', 'The black box'),
  briefing: t(
    'Hộp đen của soái hạm Meridian ghi lại trận cuối của Ronan Vale. Bắn đứt ba chốt giữ, móc nó vào cáp và kéo về trạm. Kéo hàng thì tàu nặng và không tăng tốc được. Lăn một vòng là cáp nhả: hãy thả hộp để đánh, rồi quay lại móc.',
    'The black box of the flagship Meridian recorded the last fight of Ronan Vale. Shoot the three clamps, hook it to your cable and tow it home. Towing makes you slow, without boost. A roll lets go of the cable: drop the box to fight, then come back for it.',
  ),
  goal: t('Kéo hộp đen về trạm', 'Tow the black box to the station'),
  threats: ['alien_scavenger', 'alien_leech', 'alien_interceptor', 'alien_drone'],
  extras: ['prop_black_box', 'prop_clamp'],
  bonus: t('Không để kẻ nhặt xác cướp hộp lần nào', 'Never let a scavenger steal the box'),
  reward: 310,
  start: { position: START, yaw: 0 },
  stations: [{ id: 'home', service: 'repair', position: HOME, yaw: 0.1 }],
  clearings: [
    { position: START, radius: 420 },
    { position: SITE, radius: 380 },
    ...HULKS.map(({ position, radius }) => ({ position, radius: radius + 90 })),
    ...[0.15, 0.3, 0.45, 0.6, 0.75].map((share) => ({
      position: Vector3.Lerp(SITE, HOME, share),
      radius: 170,
    })),
  ],
  landmarks: HULKS,
  *script(m) {
    const { world, player } = m;
    const home = m.station('home');
    const beam = startPulsar(m, { first: 26, period: 23 });
    const box = world.spawn(new BlackBox(SITE, m.difficulty === 'easy' ? 460 : 340));
    box.rememberState();
    let isDelivered = false;
    m.loseWhen(
      () => !box.isAlive && !isDelivered,
      t('Hộp đen đã bị phá huỷ', 'The black box was destroyed'),
    );
    m.mark(home, 'station', t('Trạm sửa chữa', 'Repair station'));
    let marker = m.mark(box, 'objective', t('Hộp đen', 'Black box'));
    m.bonusDone = true;

    m.goal(
      t('Tới xác soái hạm Meridian', 'Reach the wreck of the Meridian'),
      t('Hộp đen nằm ở đài chỉ huy', 'The black box is on the bridge'),
    );
    yield 1;
    m.say(
      'commander',
      t(
        'Đường ra thì nhẹ, đường về thì nặng. Nhớ chỗ nào nấp được, lát nữa bạn sẽ cần.',
        'You go out light and come back heavy. Remember where the cover is. You will need it.',
      ),
      7,
    );
    m.drones(6, new Vector3(-200, 200, 200));
    m.interceptors(1, new Vector3(500, 300, 900));
    yield () => m.distanceTo(SITE) < 650;
    const clamps = [new Vector3(15, 9, 0), new Vector3(-15, 7, 4), new Vector3(1, -17, -3)].map(
      (place) => {
        const clamp = new Prop('prop_clamp', 7, { toughness: 150, damage: 0.2 });
        clamp.position.copyFrom(SITE).addInPlace(place);
        m.markTarget(world.spawn(clamp), t('Bắn chốt', 'Shoot the clamp'));
        return clamp;
      },
    );
    m.goal(
      t('Bắn đứt ba chốt giữ', 'Shoot the three clamps'),
      t('Đừng bắn trúng hộp', 'Mind the box itself'),
      m.share(clamps),
    );
    const thieves = [0, 1].map((i) => {
      const thief = new Scavenger(box, NEST.add(new Vector3(0, i * 260, 0)));
      return m.enter(thief, SITE.add(new Vector3(i === 0 ? 560 : -560, 180, 420)));
    });
    m.say(
      'scout',
      t(
        'Có kẻ nhặt xác lảng vảng quanh đó. Chúng không thèm đánh bạn, chúng chỉ muốn cái hộp.',
        'Scavengers around the wreck. They do not care about you, they only want the box.',
      ),
      7,
    );
    yield m.gone(clamps);
    box.isHeld = false;

    let steals = 0;
    let wasStolen = false;
    const isMine = (): boolean => box.isTowedBy(player);
    const carriedByThief = (): Scavenger | null =>
      box.carrier instanceof Scavenger ? box.carrier : null;
    let shown = '';
    const progress = (): number =>
      1 - Math.min(1, Vector3.Distance(box.position, HOME) / Vector3.Distance(SITE, HOME));
    m.watch(() => {
      const thief = carriedByThief();
      if (thief && !wasStolen) {
        steals++;
        m.bonusFailed = true;
        m.say(
          'scout',
          steals === 1
            ? t(
                'Nó giật mất hộp rồi! Bạn đang nhẹ, tăng tốc đuổi theo!',
                'It snatched the box! You are light now, boost after it!',
              )
            : t('Lại mất nữa! Đuổi theo!', 'Gone again! After it!'),
          6,
        );
      }
      wasStolen = thief !== null;
      const state = isMine() ? 'tow' : thief ? 'chase' : 'fetch';
      if (state === shown) return;
      shown = state;
      m.unmark(marker);
      if (state === 'tow') {
        // The station next to it already carries a name.
        marker = m.mark(home.dockPosition, 'objective');
        m.goal(
          t('Kéo hộp đen về trạm', 'Tow the box to the station'),
          t(
            'Nấp cùng hộp khi tia quét qua. Lăn để thả cáp',
            'Hide with it from the beam. Roll to let go',
          ),
          progress,
        );
      } else if (state === 'chase') {
        marker = m.mark(box, 'elite', t('Kẻ cướp', 'Thief'));
        m.goal(
          t('Đuổi theo kẻ cướp hộp', 'Chase the thief'),
          t('Bắn hạ nó thì hộp sẽ rơi ra', 'Shoot it down and it drops the box'),
        );
      } else {
        marker = m.mark(box, 'objective', t('Hộp đen: bay sát để móc', 'Black box: fly close'));
        m.goal(
          t('Móc hộp đen vào cáp', 'Hook the black box'),
          t('Bay sát hộp là cáp tự móc', 'Fly close and the cable catches it'),
        );
      }
    });
    m.loseWhen(
      () => thieves.some(({ hasEscaped }) => hasEscaped),
      t('Kẻ nhặt xác đã mang hộp đi mất', 'A scavenger got away with the box'),
    );
    yield isMine;
    m.say(
      'engineer',
      t(
        'Móc được rồi! Nó nặng bằng cả con tàu, nên quên nút tăng tốc đi.',
        'Got it! That thing weighs as much as you do, so forget about boosting.',
      ),
      6,
    );
    yield 5;
    const start = Vector3.Distance(SITE, HOME);
    const left = (): number => Vector3.Distance(box.position, HOME);
    yield () => left() < start * 0.76;
    m.interceptors(m.difficulty === 'easy' ? 1 : 2, m.around(900, 300, 200));
    m.say(
      'commander',
      t(
        'Tiêm kích phía trước. Thả hộp sau chỗ nấp rồi đánh, đừng kéo nó vào giữa làn đạn.',
        'Fighters ahead. Drop the box behind cover and fight, do not drag it through the fire.',
      ),
      7,
    );

    // The turn: the graveyard itself wakes up and wants it back.
    yield () => left() < start * 0.5;
    m.say(
      'alien',
      t('Trả lại đây. Đó là cái chết của TA.', 'Give it back. That is MY death in there.'),
      6,
    );
    for (let i = 0; i < 2; i++) {
      const thief = new Scavenger(box, NEST.add(new Vector3(0, -260 * (i + 1), 0)));
      thieves.push(m.enter(thief, m.around(-500 - i * 200, i === 0 ? 700 : -650, 260)));
    }
    m.squad(m.difficulty === 'easy' ? 3 : 4, () => new Leech(), m.around(700, 0, 260));
    yield () => left() < start * 0.24;
    m.drones(7, m.around(800, 200, 160));
    m.say(
      'engineer',
      t(
        'Tôi thấy bạn rồi! Cổng mở sẵn, vào thẳng đi!',
        'I can see you! The dock is open, come straight in!',
      ),
    );
    yield () => left() < DELIVERED && !carriedByThief();

    m.concludeGoals();
    beam.isActive = false;
    isDelivered = true;
    box.release(world);
    world.vanish(box);
    m.say(
      'scientist',
      t(
        'Dữ liệu còn nguyên. Ronan Vale đã chết trong trận đó. Rồi chết lần nữa hôm sau. Và hôm sau nữa.',
        'The data is intact. Ronan Vale died in that battle. And again the day after. And the day after that.',
      ),
      8,
    );
    yield 6;
  },
};
