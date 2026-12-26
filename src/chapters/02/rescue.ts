import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Phantom } from '@/gameplay/enemies/Phantom';
import { Freighter } from '@/gameplay/Freighter';
import { IceClamp } from '@/gameplay/IceClamp';
import type { Mission, MissionDef } from '@/gameplay/Mission';
import { Visibility } from '@/gameplay/Visibility';

import { t } from './text';

/** Places on the hull of the freighter where the ice holds it, and how thick it is there. */
const CLAMPS: readonly { seat: Vector3; radius: number }[] = [
  { seat: new Vector3(0, 20, 26), radius: 15 },
  { seat: new Vector3(-24, 4, 14), radius: 16 },
  { seat: new Vector3(24, 6, 6), radius: 16 },
  { seat: new Vector3(0, -24, 0), radius: 17 },
  { seat: new Vector3(-22, 12, -20), radius: 15 },
  { seat: new Vector3(20, 14, -26), radius: 15 },
];
const ENGINE_CLAMPS: readonly { seat: Vector3; radius: number }[] = [
  { seat: new Vector3(-19, 6, -46), radius: 14 },
  { seat: new Vector3(19, 6, -46), radius: 14 },
];
const CLAMP_TOUGHNESS = 190;
const WARM_UP_SECONDS = 95;
const FORGIVEN_HITS = 25;
const EXIT = new Vector3(250, 120, 1900);

/** Freezes blocks onto the ship and marks them. */
function freeze(m: Mission, ship: Freighter, places: typeof CLAMPS): IceClamp[] {
  return places.map(({ seat, radius }) => {
    const clamp = m.world.spawn(new IceClamp(ship, seat, radius, CLAMP_TOUGHNESS));
    m.markTarget(clamp, t('Bắn băng', 'Shoot the ice'));
    return clamp;
  });
}

/** 2-2: free a frozen ship without hitting it, and keep it warm. */
export const rescue: MissionDef = {
  id: '2-2',
  chapter: 2,
  kind: 'rescue',
  title: t('Kẹt trong băng', 'Frozen solid'),
  briefing: t(
    'Tàu Halcyon đóng băng giữa bãi băng, trên tàu có Mason và mười hai người nữa. Bắn vỡ các khối băng bám trên thân, nhưng đừng bắn trúng tàu. Rồi giữ địch tránh xa trong lúc động cơ ấm lên.',
    'The Halcyon is frozen fast in the ice field, with Mason and twelve others on board. Shoot the ice off her hull without hitting the ship. Then keep the enemy away while her engines warm up.',
  ),
  goal: t(
    'Phá băng quanh tàu Halcyon và bảo vệ nó tới khi thoát ra',
    'Free the Halcyon from the ice and protect her until she is out',
  ),
  threats: ['alien_drone', 'alien_interceptor', 'alien_phantom'],
  extras: ['ship_freighter', 'ice_clamp'],
  bonus: t('Bắn trúng Halcyon không quá 25 phát', 'Hit the Halcyon no more than 25 times'),
  reward: 170,
  start: { position: new Vector3(0, 0, -2300), yaw: 0 },
  stations: [{ id: 'repair', service: 'repair', position: new Vector3(900, -40, -1700), yaw: 2.6 }],
  clearings: [
    { position: new Vector3(0, 0, -2300), radius: 420 },
    { position: Vector3.Zero(), radius: 420 },
    { position: new Vector3(80, 40, 600), radius: 260 },
    { position: new Vector3(160, 80, 1200), radius: 260 },
    { position: EXIT, radius: 260 },
  ],
  landmarks: [
    { position: new Vector3(-330, -60, 60), radius: 130, surface: 'ice' },
    { position: new Vector3(310, 150, 60), radius: 120, surface: 'ice' },
    { position: new Vector3(40, -340, -40), radius: 150, surface: 'ice' },
    { position: new Vector3(-120, 330, 120), radius: 125, surface: 'ice' },
  ],
  *script(m) {
    const { world, player } = m;
    world.visibility = new Visibility(world);
    const ship = new Freighter({ faction: 'neutral', speed: 70, toughness: 1.5 });
    ship.isHolding = true;
    world.spawn(ship);
    m.loseWhen(() => !ship.isAlive, t('Tàu Halcyon đã mất', 'The Halcyon was lost'));
    m.bonusDone = true;
    m.watch(() => {
      m.bonusFailed ||= ship.shotsTakenFrom(player.id) > FORGIVEN_HITS;
    });

    yield 1;
    const beacon = m.mark(ship, 'objective', t('Halcyon', 'Halcyon'));
    let ice = freeze(m, ship, CLAMPS);
    const isFree = (): boolean => ice.every((clamp) => !clamp.isAlive);
    m.goal(
      t('Phá băng', 'Break the ice'),
      t('Bắn vào băng, đừng bắn vào tàu', 'Shoot the ice, not the ship'),
      m.share(ice),
    );
    m.say(
      'trader',
      t(
        'Mason đây! Bọn tôi kẹt cứng rồi. Bắn vỡ băng giúp tôi, nhưng nhẹ tay với cái vỏ tàu!',
        'Mason here! We are stuck like a cork. Get this ice off us, but go easy on my paint!',
      ),
      8,
    );
    yield m.gone(ice, 3);
    m.say(
      'scout',
      t(
        'Tiếng nổ gọi drone tới rồi. Chúng nhắm vào Halcyon.',
        'The noise is drawing drones. They want the Halcyon.',
      ),
    );
    m.drones(6, new Vector3(900, 260, 700), ship);
    yield isFree;

    // Warming up: the cold creeps back, and only bare engines get warm.
    let warmth = 0;
    let hasFrost = false;
    m.goal(
      t('Giữ ấm cho động cơ', 'Keep the engines warm'),
      t(
        'Băng mọc lại sẽ làm động cơ nguội: bắn vỡ ngay',
        'New ice stops the warm-up: shoot it off at once',
      ),
      () => warmth / WARM_UP_SECONDS,
    );
    m.say(
      'engineer',
      t(
        'Thoát rồi! Động cơ cần một phút rưỡi để ấm lên. Băng còn mọc lại đấy, để ý phía đuôi tàu.',
        'She is loose! The engines need a minute and a half. The ice will creep back, so watch her stern.',
      ),
      8,
    );
    const frostAt = [22, 55];
    const attacks: { at: number; launch: () => void }[] = [
      { at: 6, launch: () => void m.drones(8, new Vector3(-1100, 200, 300), ship) },
      {
        at: 30,
        launch: () => {
          m.squad(2, () => new Phantom(), new Vector3(800, -200, -900));
          m.say(
            'scout',
            t(
              'Có thứ tàng hình trong sương. Phát xung radar đi!',
              'Something cloaked out there. Send a pulse!',
            ),
          );
        },
      },
      { at: 62, launch: () => void m.interceptors(3, new Vector3(200, 300, 1300), ship) },
    ];
    while (warmth < WARM_UP_SECONDS) {
      yield 0.25;
      if (isFree()) warmth += 0.25;
      const [frost] = frostAt;
      if (frost !== undefined && warmth >= frost) {
        frostAt.shift();
        ice = freeze(m, ship, ENGINE_CLAMPS);
        if (!hasFrost) {
          m.say(
            'trader',
            t(
              'Băng lại bám vào động cơ! Máy nguội mất!',
              'Ice on the engines again! We are losing heat!',
            ),
          );
        }
        hasFrost = true;
      }
      const [attack] = attacks;
      if (attack && warmth >= attack.at) {
        attacks.shift();
        attack.launch();
      }
    }

    m.unmark(beacon);
    m.mark(ship, 'objective', t('Halcyon', 'Halcyon'));
    ship.isHolding = false;
    ship.sailTo(new Vector3(80, 40, 600), new Vector3(160, 80, 1200), EXIT);
    m.goal(
      t('Mở đường ra', 'Clear the way out'),
      t('Halcyon đang rời bãi băng', 'The Halcyon is leaving the ice field'),
      () => 1 - Math.min(1, Vector3.Distance(ship.position, EXIT) / EXIT.length()),
    );
    m.say(
      'trader',
      t(
        'Máy nổ rồi! Bám sát tôi, ta ra khỏi cái tủ đá này.',
        'She runs! Stay close, we are leaving this freezer.',
      ),
    );
    m.drones(8, new Vector3(300, 100, 1700), ship);
    yield () => ship.hasArrived;
    m.say(
      'trader',
      t(
        'Halcyon nợ bạn cả mười ba mạng. Hẹn gặp ở trạm!',
        'The Halcyon owes you thirteen lives. See you at the station!',
      ),
    );
    yield 3.5;
  },
};
