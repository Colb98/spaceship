import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { capsule, box } from '@/gameplay/enemies/shapes';
import { SiegeGun } from '@/gameplay/enemies/SiegeGun';
import type { Entity } from '@/gameplay/Entity';
import { Freighter } from '@/gameplay/convoy8';
import type { MissionDef, MissionMarker } from '@/gameplay/Mission';

import { buildPlate, t } from './common';

const ROUTE = [
  new Vector3(-150, 0, -1900),
  new Vector3(0, 0, -900),
  new Vector3(260, 120, 200),
  new Vector3(60, 240, 1400),
  new Vector3(-240, 120, 2500),
  new Vector3(-240, 60, 3100),
] as const;
/** Siege guns along the way, each on a plate that faces the course. */
const BATTERIES = [
  { at: new Vector3(760, -120, -700), up: new Vector3(-1, 0.25, 0) },
  { at: new Vector3(-760, 160, 0), up: new Vector3(1, -0.1, 0) },
  { at: new Vector3(1000, 200, 700), up: new Vector3(-1, 0, 0) },
  { at: new Vector3(-800, 420, 1350), up: new Vector3(1, -0.3, 0) },
  { at: new Vector3(560, 60, 2250), up: new Vector3(-1, 0.1, 0) },
  { at: new Vector3(-1050, 100, 2500), up: new Vector3(1, 0, 0) },
] as const;
const LANDERS = 3;
const NEEDED = 2;
/** Seconds from the start of one loading to the next, by any of the guns. */
const TURN_SECONDS = { easy: 13, normal: 10.5, hard: 8.5 } as const;

/** 9-3: landing ships under heavy guns that can be cut short while they load. */
export const landing: MissionDef = {
  id: '9-3',
  chapter: 9,
  kind: 'escort',
  title: t('Đổ bộ', 'The landing'),
  briefing: t(
    'Ba tàu đổ bộ bay qua thung lũng giữa các pháo đài. Sáu khẩu pháo công thành canh ở đó. Chúng nạp rất lâu và lộ cuộn nạp khi đang nạp: bắn đủ mạnh vào cuộn đó thì viên đạn nổ ngay trong nòng. Ít nhất hai tàu phải tới nơi.',
    'Three landing ships cross the valley between the forts. Six siege guns guard it. They load slowly, and their coil lies bare while they do: hit it hard enough and the shot goes off in the barrel. At least two ships have to make it.',
  ),
  goal: t('Đưa ít nhất hai tàu đổ bộ tới nơi', 'Bring at least two landing ships through'),
  threats: [
    'alien_siege_gun',
    'alien_turret',
    'alien_interceptor',
    'alien_drone',
    'alien_plate',
    'ally_lander',
  ],
  bonus: t('Cả ba tàu đổ bộ tới nơi', 'All three landing ships arrive'),
  reward: 260,
  start: { position: new Vector3(0, 90, -2500), yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: new Vector3(-1000, 100, -2500), yaw: 0.4 },
    { id: 'fuel', service: 'fuel', position: new Vector3(1000, 150, -2500), yaw: -0.4 },
  ],
  clearings: [
    { position: new Vector3(0, 90, -2500), radius: 420 },
    ...ROUTE.map((position) => ({ position: position.clone(), radius: 650 })),
    ...BATTERIES.map(({ at }) => ({ position: at.clone(), radius: 380 })),
  ],
  *script(m) {
    const { world, player } = m;
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    m.mark(m.station('fuel'), 'station', t('Trạm nhiên liệu', 'Fuel station'));
    const landers = [
      [0, 0],
      [-95, 30],
      [95, -30],
    ].map(([right = 0, above = 0], i) =>
      world.spawn(
        new Freighter({
          kind: 'ally_lander',
          route: ROUTE,
          speed: 27,
          toughness: 5300,
          boundingRadius: 52,
          shapes: [
            capsule('hull', [0, 0, -32], [0, 0, 34], 13),
            box('hull', [0, -4, -8], [30, 5, 18]),
          ],
          offset: [right, above - i * 8],
        }),
      ),
    );
    const afloat = (): Freighter[] => landers.filter((lander) => lander.isAlive);
    let nextLoad = 0;
    /** One gun at a time: a line to answer, not a hail to endure. */
    const takeTurn = (): boolean => {
      if (world.time < nextLoad) return false;
      nextLoad = world.time + TURN_SECONDS[m.difficulty];
      return true;
    };
    const guns = BATTERIES.map(({ at, up }, i) => {
      const { plate } = buildPlate(world, at, up, i % 2 === 0 ? [[-90, 80]] : [[90, -80]]);
      const gun = new SiegeGun(900, 2 + (i % 2) * 3);
      gun.isAwake = false;
      gun.mayLoad = takeTurn;
      gun.chooseVictim = () =>
        afloat().sort(
          (a, b) =>
            Vector3.DistanceSquared(a.position, gun.position) -
            Vector3.DistanceSquared(b.position, gun.position),
        )[0] ?? null;
      return world.spawn(gun.settle(plate.top(0, 0), plate.up));
    });
    m.loseWhen(
      () => afloat().length < NEEDED,
      t('Quá nhiều tàu đổ bộ đã mất', 'Too many landing ships were lost'),
    );
    const lead = (): Freighter => {
      const [first = landers[0]] = afloat();
      if (!first) throw new Error('There is no convoy');
      return first;
    };
    for (const lander of landers) m.mark(lander, 'ally', t('Tàu đổ bộ', 'Landing ship'));
    m.goal(
      t('Hộ tống tàu đổ bộ', 'Escort the landing ships'),
      t(
        'Pháo nào đang nạp thì bắn vào cuộn của nó trước khi nó nổ',
        'Whichever gun is loading: hit its coil before it fires',
      ),
      () => lead().progress,
    );
    m.say(
      'commander',
      t(
        'Ba tàu, sáu trăm lính. Pháo công thành cần vài giây để nạp: chính là vài giây của bạn.',
        'Three ships, six hundred soldiers. A siege gun takes seconds to load. Those seconds are yours.',
      ),
      9,
    );

    const markers = new Map<SiegeGun, MissionMarker>();
    let post: MissionMarker | null = null;
    const fighters: Entity[] = [];
    const isBusy = (): boolean => fighters.filter((fighter) => fighter.isAlive).length > 2;
    /** Wakes the guns as the ships come into range, and points at the one to deal with now. */
    const direct = (): void => {
      for (const gun of guns) {
        const isNear = afloat().some(
          (lander) => Vector3.Distance(lander.position, gun.position) < 1200,
        );
        if (gun.isAlive && isNear && !gun.isAwake) {
          gun.isAwake = true;
          markers.set(gun, m.mark(gun, 'elite', t('Pháo công thành', 'Siege gun')));
        }
        const marker = markers.get(gun);
        if (marker && !gun.isAlive) {
          m.unmark(marker);
          markers.delete(gun);
        }
      }
      const awake = [...markers.keys()];
      const next =
        awake.filter((gun) => gun.isLoading).sort((a, b) => a.firesAt - b.firesAt)[0] ??
        (isBusy()
          ? undefined
          : awake.sort((a, b) => m.distanceTo(a.position) - m.distanceTo(b.position))[0]);
      for (const [gun, marker] of markers) {
        if (gun === next) marker.order = 'shoot';
        else delete marker.order;
      }
      // Nothing to shoot at: ahead of the convoy, not behind it.
      const wantsPost = !next && !isBusy();
      if (wantsPost && !post) {
        post = m.mark(
          new Vector3(),
          'objective',
          t('Bay trước đoàn tàu', 'Ahead of the convoy'),
          'fly',
        );
      } else if (!wantsPost && post) {
        m.unmark(post);
        post = null;
      }
      if (post?.target instanceof Vector3) {
        const ship = lead();
        post.target.copyFrom(ship.position).addInPlace(ship.velocity.scale(14));
        post.target.y += 90;
      }
    };
    const until = (isDone: () => boolean) => (): boolean => {
      direct();
      return isDone();
    };
    yield until(() => lead().progress > 0.2);
    fighters.push(...m.interceptors(2, lead().position.add(new Vector3(600, 300, 900)), lead()));
    m.say('scout', t('Tiêm kích từ phía trước!', 'Fighters ahead!'), 4);
    yield until(() => lead().progress > 0.45);

    // The turn: one of them is hit where it hurts, and the others will not leave it behind.
    for (const lander of afloat()) lander.isHalted = true;
    const cripple = afloat().at(-1);
    if (cripple) {
      world.events.emit('blast', {
        position: cripple.position.clone(),
        radius: 24,
        damage: 'explosive',
      });
    }
    m.say(
      'engineer',
      t(
        'Một tàu mất động cơ! Cho tôi ba mươi giây để khởi động lại. Đừng để ai lại gần!',
        'One of them lost its engine! Give me thirty seconds to restart it. Keep everyone away!',
      ),
      8,
    );
    m.goal(
      t('Che chở đoàn tàu đang dừng', 'Shield the halted convoy'),
      t('Chúng đang tới từ hai phía', 'They come from both sides'),
      () => lead().progress,
    );
    fighters.push(
      ...m.drones(6, lead().position.add(new Vector3(-800, 200, 500)), cripple),
      ...m.interceptors(2, lead().position.add(new Vector3(800, 0, 700)), cripple),
    );
    const restartAt = world.time + 30;
    m.deadline = restartAt;
    yield until(() => world.time >= restartAt);
    m.deadline = null;
    for (const lander of landers) lander.isHalted = false;
    for (const lander of landers) lander.pace = 1.25;
    m.goal(
      t('Đưa tàu tới bãi đáp', 'On to the landing zone'),
      t('Hai khẩu pháo cuối canh lối vào', 'The last two guns cover the way in'),
      () => lead().progress,
    );
    m.say('engineer', t('Chạy rồi! Đi, đi, đi!', 'It runs! Go, go, go!'), 4);
    yield until(() => lead().progress > 0.72);
    fighters.push(...m.interceptors(2, lead().position.add(new Vector3(300, 400, 900)), lead()));
    yield until(() => afloat().every((lander) => lander.hasArrived) || !player.isAlive);
    m.bonusDone = afloat().length === LANDERS;
    m.concludeGoals();
    m.say(
      'commander',
      t('Lính đã đặt chân lên pháo đài. Làm tốt lắm.', 'Boots on the fortress. Well flown.'),
    );
    yield 4;
  },
};
