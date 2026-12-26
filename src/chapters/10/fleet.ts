import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { AdriftShip, isTowing } from '@/gameplay/AdriftShip';
import { Ace } from '@/gameplay/enemies/Ace';
import type { EnemyShip } from '@/gameplay/enemies/EnemyShip';
import { GravityField } from '@/gameplay/hazards/GravityField';
import type { Well } from '@/gameplay/hazards/GravityField';
import type { Mission, MissionDef, MissionMarker } from '@/gameplay/Mission';
import type { Script } from '@/gameplay/Script';

import { CHAPTER, t } from './common';

/** The maw that the fleet falls into, and the line beyond which engines work again. */
const MAW = new Vector3(0, -120, 750);
const REACH = 2750;
const SAFE_RADIUS = 2300;
const START = new Vector3(0, 60, -2250);

/** Direction from the maw, in degrees around it and above it, and distance in metres. */
const around = (yaw: number, pitch: number, distance: number): Vector3 => {
  const [y, p] = [(yaw * Math.PI) / 180, (pitch * Math.PI) / 180];
  return new Vector3(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p))
    .scaleInPlace(distance)
    .addInPlace(MAW);
};

/** Those high up fall fast, those deep down hardly at all. */
const SHIPS = [
  { name: 'Ash', kind: 'ship_freighter', at: around(200, 14, 1520) },
  { name: 'Birch', kind: 'ship_freighter', at: around(140, -8, 1300) },
  { name: 'Cedar', kind: 'ship_freighter', at: around(244, 6, 1120) },
  { name: 'Rowan', kind: 'ship_freighter', at: around(206, -24, 960) },
  { name: 'Halcyon', kind: 'ship_tanker', at: around(178, 22, 800) },
] as const;
const NEEDED = 4;
/** The maw draws breath: seconds from one to the next, and how long each one pulls. */
const BREATH = { every: 27, seconds: 5, strength: 95 } as const;
/** Seconds of its own time until the tank on the Halcyon blows up. */
const FUSE = { easy: 26, normal: 20, hard: 16 } as const;

/** 10-3: ships that fall into a gravity well, and time that runs slower the deeper they are. */
export const fleet: MissionDef = {
  id: '10-3',
  chapter: CHAPTER,
  kind: 'rescue',
  title: t('Kéo hạm đội trở lại', 'Haul them back'),
  briefing: t(
    'Có thứ gì đó đã nắm lấy đoàn tiên phong và kéo xuống giếng. Động cơ của họ chết cả rồi. Bay sát một chiếc để bắn dây kéo, rồi lôi nó ra khỏi vòng nguy hiểm. Chiếc ở cao rơi nhanh. Chiếc ở sâu nhất gần như đứng yên trong thời gian: nó chờ được lâu nhất.',
    'Something has taken hold of the vanguard and drags it into a well. Their engines are dead. Fly close to a ship to shoot a line across, then haul it out of the danger zone. Those high up fall fast. The deepest one hardly moves in time at all: it can wait the longest.',
  ),
  goal: t('Kéo ít nhất bốn tàu ra khỏi giếng', 'Haul at least four ships out of the well'),
  threats: ['alien_drone', 'alien_interceptor', 'alien_ace'],
  extras: ['ship_freighter', 'ship_tanker', 'burning_tank'],
  bonus: t('Cứu cả năm tàu', 'Save all five ships'),
  reward: 450,
  start: { position: START, yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: new Vector3(-900, 160, -2350), yaw: 0.4 },
    { id: 'fuel', service: 'fuel', position: new Vector3(900, 60, -2350), yaw: -0.4 },
  ],
  clearings: [
    { position: START, radius: 450 },
    { position: MAW, radius: SAFE_RADIUS + 100 },
  ],
  terrain(world) {
    GravityField.of(world).open({
      position: MAW,
      core: 125,
      reach: REACH,
      strength: 105,
      slowest: 0.12,
    });
  },
  *script(m) {
    const { world, player } = m;
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    m.mark(m.station('fuel'), 'station', t('Trạm nhiên liệu', 'Fuel station'));
    const field = GravityField.of(world);
    const [maw] = field.wells;
    if (!maw) return;
    const ships = SHIPS.map(({ kind, at }) => {
      const ship = new AdriftShip(world, maw, SAFE_RADIUS, { kind, toughness: 1.3 });
      ship.teleport(at);
      return world.spawn(ship);
    });
    const nameOf = (ship: AdriftShip): string => SHIPS[ships.indexOf(ship)]?.name ?? '';
    const [ash, birch, cedar, , halcyon] = ships;
    if (!ash || !birch || !cedar || !halcyon) return;
    const saved = (): number => ships.filter(({ state }) => state === 'safe').length;
    const adrift = (): AdriftShip[] => {
      return ships.filter(({ state }) => state === 'falling' || state === 'towed');
    };
    m.loseWhen(
      () => ships.filter(({ state }) => state === 'lost').length > ships.length - NEEDED,
      t('Quá nhiều tàu đã rơi vào giếng', 'Too many ships fell into the well'),
    );

    const flags = new Map<AdriftShip, MissionMarker>();
    for (const ship of ships) flags.set(ship, m.mark(ship, 'ally', t(nameOf(ship), nameOf(ship))));
    /** Where to pull a ship to: straight away from the well, on the side of the player. */
    const out = START.clone();
    let line: MissionMarker | null = null;
    /** The one in the greatest hurry: high up, where time runs fast. The deepest can wait. */
    const choose = (): AdriftShip | null => {
      return (
        adrift()
          .filter((ship) => ship !== halcyon || adrift().length === 1)
          .sort((a, b) => b.height - a.height)[0] ?? null
      );
    };
    const guide = (): void => {
      const towed = ships.find(({ state }) => state === 'towed') ?? null;
      if (towed && !line) {
        line = m.mark(out, 'objective', t('Vùng an toàn', 'Safe space'), 'fly');
      } else if (!towed && line) {
        m.unmark(line);
        line = null;
      }
      if (towed) {
        towed.position.subtractToRef(MAW, out).normalize();
        // Rather towards home than out into nowhere.
        out.z = Math.min(out.z, -0.55);
        out
          .normalize()
          .scaleInPlace(SAFE_RADIUS + 500)
          .addInPlace(MAW);
      }
      const wanted = towed ? null : choose();
      for (const [ship, flag] of flags) {
        if (ship === wanted) flag.order = ship.tank?.isAlive ? undefined : 'fly';
        else delete flag.order;
        if (ship.state === 'safe')
          flag.label = t(`${nameOf(ship)}: an toàn`, `${nameOf(ship)}: safe`);
      }
    };
    const hunters: EnemyShip[] = [];
    const hunt = (ships: readonly EnemyShip[]): void => {
      hunters.push(...ships);
    };
    let nextBreath = Infinity;
    const until = (isDone: () => boolean) => (): boolean => {
      guide();
      // Whoever got away is of no interest to them any more.
      const prey = ships.find(({ state }) => state === 'towed') ?? adrift()[0];
      for (const hunter of hunters) {
        const old = ships.find(({ id }) => id === hunter.preferredPreyId);
        if (old && old.state !== 'falling' && old.state !== 'towed') {
          hunter.preferredPreyId = prey?.id ?? 0;
        }
      }
      if (world.time > nextBreath) {
        nextBreath = world.time + BREATH.every;
        const { seconds, strength } = BREATH;
        // A second pull at the same place, without a core or a time of its own.
        const breath = field.open({
          position: MAW,
          core: 1,
          reach: REACH,
          strength,
          slowest: 1,
          opensIn: 1.5,
        });
        breaths.push({ well: breath, endsAt: world.time + seconds });
      }
      for (const breath of breaths) if (world.time > breath.endsAt) breath.well.close(1.5);
      return isDone();
    };
    const breaths: { well: Well; endsAt: number }[] = [];

    yield 1;
    m.goal(
      t('Tới tàu Ash', 'Reach the Ash'),
      t('Bay sát tàu cho tới khi dây kéo bắt chắc', 'Stay close until the line holds'),
      () => saved() / ships.length,
    );
    m.say(
      'trader',
      t(
        'Halcyon gọi! Động cơ chết hết rồi. Mà lạ lắm: đồng hồ bọn tôi chạy chậm hơn của các bạn...',
        'Halcyon calling! All engines dead. And it is odd: our clocks run slower than yours...',
      ),
      9,
    );
    yield until(() => isTowing(world) || saved() > 0);
    m.goal(
      t('Kéo nó ra vùng an toàn', 'Haul her into safe space'),
      t(
        'Lướt sát lõi giếng để lấy đà nếu bạn đuối sức',
        'Skim past the core for speed if you are too slow',
      ),
      () => saved() / ships.length,
    );
    m.say(
      'engineer',
      t(
        'Dây bắt chắc rồi! Tàu nặng, bạn sẽ chậm lại. Trên dây, nó sống theo thời gian của bạn.',
        'The line holds! She is heavy and will slow you down. On the line she lives in your time.',
      ),
      8,
    );
    hunt(m.drones(6, around(215, 30, 2300), ash));
    hunt(m.interceptors(1, around(170, -20, 2300), ash));
    m.interceptors(1, around(225, 0, 2300));
    yield until(() => saved() + lost(ships) >= 1);

    m.goal(
      t('Cứu những chiếc còn lại', 'Save the others'),
      t('Chiếc nào ở cao thì rơi nhanh nhất', 'Whoever is highest falls the fastest'),
      () => saved() / ships.length,
    );
    m.say(
      'scientist',
      t(
        'Kéo chiếc cao nhất trước! Càng xuống sâu, thời gian của họ càng chậm. Halcyon chờ được.',
        'Take the highest first! The deeper they are, the slower their time. The Halcyon can wait.',
      ),
      8,
    );
    hunt(m.interceptors(2, around(120, 25, 2200), birch));
    hunt(m.drones(6, around(230, -20, 2200), cedar));
    m.interceptors(1, around(200, 30, 2400));
    yield until(() => saved() + lost(ships) >= 2);
    nextBreath = world.time + 3;
    m.say(
      'scout',
      t(
        'Cái giếng đang hít vào! Khi nó hít, tăng tốc mà chống lại, hoặc lướt sát lõi để văng ra!',
        'The maw is drawing breath! Boost against it when it does, or skim the core and let it fling you!',
      ),
      7,
    );
    m.interceptors(2, around(170, 35, 2300));
    hunt(m.drones(6, around(150, 10, 2300), cedar));
    yield until(() => saved() + lost(ships) >= 3);
    m.say(
      'alien',
      t(
        'Buông họ ra. Rơi không đau. Rơi thậm chí... không bao giờ hết.',
        'Let them fall. It does not hurt. It does not even... end.',
      ),
      7,
    );
    m.squad(1, () => new Ace({ tricks: ['decoy'], toughness: 0.9 }), around(150, 30, 2100));
    hunt(m.drones(6, around(235, 15, 2300), cedar));
    yield until(() => saved() + lost(ships) >= 4);

    // The turn: the last ship is blowing up already. It only takes its time.
    if (halcyon.state === 'falling') yield* saveHalcyon(m, halcyon, until);
    m.bonusDone = saved() === ships.length;
    m.concludeGoals();
    if (halcyon.state === 'safe') {
      m.say(
        'trader',
        t(
          'Với bọn tôi thì mới có một phút thôi. Bạn nói bao lâu cơ? Bạn... kéo cả đêm à?',
          'For us it was one minute. How long did you say? You... were at it all night?',
        ),
        7,
      );
    } else {
      m.say('commander', t('Họ đã an toàn. Bay giỏi lắm.', 'They are safe. That was fine flying.'));
    }
    yield 6;
    if (player.isAlive) {
      m.say(
        'scientist',
        t(
          'Thứ kéo họ xuống không phải hố đen. Có ba cái neo ngoài rìa kia. Chúng đang bám vào thứ gì đó.',
          'It was not the hole that pulled them in. Three anchors stand at its edge. They hold on to something.',
        ),
        7,
      );
      yield 6;
    }
  },
};

function lost(ships: readonly AdriftShip[]): number {
  return ships.filter(({ state }) => state === 'lost').length;
}

/** Her tank explodes in slow motion. On the line it would explode in real time. */
function* saveHalcyon(
  m: Mission,
  halcyon: AdriftShip,
  until: (isDone: () => boolean) => () => boolean,
): Script {
  const tank = halcyon.ignite(m.world, FUSE[m.difficulty]);
  const target = m.markTarget(tank, t('Bắn rời cái bồn này', 'Shoot this tank off'));
  target.order = 'shoot';
  m.goal(
    t('Bắn rời bồn đang nổ', 'Shoot off the exploding tank'),
    t('Trước khi móc dây! Trên dây, nó nổ tức thì', 'Before you hook her! On the line it blows up'),
    () => 1 - tank.parts.conditionOf('hull'),
  );
  m.say(
    'scientist',
    t(
      'Bồn của Halcyon đang nổ! Dưới đó vụ nổ diễn ra rất chậm. Bắn rời cái bồn trước, rồi hãy kéo!',
      'A tank on the Halcyon is exploding! Down there it takes its time. Shoot the tank off first, then tow!',
    ),
    9,
  );
  yield until(() => !tank.isAlive || halcyon.state !== 'falling');
  if (halcyon.state !== 'falling' && tank.isAlive) {
    m.say(
      'engineer',
      t('Đừng kéo! Bắn cái bồn đi, ngay!', 'Do not pull! Shoot that tank, now!'),
      5,
    );
    yield until(() => !tank.isAlive || !halcyon.isAlive);
  }
  m.unmark(target);
  if (!halcyon.isAlive) return;
  m.say(
    'trader',
    t('Bồn rời rồi! Giờ kéo bọn tôi lên với!', 'Tank is off! Now get us out of here!'),
    5,
  );
  m.goal(
    t('Kéo Halcyon ra', 'Haul the Halcyon out'),
    t('Từ độ sâu này phải lấy đà quanh lõi', 'From this depth you need the swing round the core'),
    () => 1 - Math.max(0, SAFE_RADIUS - halcyon.height) / SAFE_RADIUS,
  );
  m.interceptors(2, around(200, 25, 1900), halcyon);
  yield until(() => halcyon.state === 'safe' || !halcyon.isAlive);
}
