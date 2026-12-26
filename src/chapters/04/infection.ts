import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Minelayer } from '@/gameplay/enemies/Minelayer';
import { Freighter } from '@/gameplay/Freighter';
import { FREIGHTER_ROOTS, Infection } from '@/gameplay/InfectedStation';
import type { SporeBlister } from '@/gameplay/InfectedStation';
import type { Mission, MissionDef } from '@/gameplay/Mission';

import { t } from './text';

const START = new Vector3(0, 90, -1900);
const WREN = new Vector3(0, 0, 0);
/** The dock faces the start point. */
const DOCK_YAW = Math.PI;
const HARBOUR = new Vector3(0, -5, -300);
const HALCYON_FROM = new Vector3(-2300, 260, 1500);
const HALCYON_WAY = [new Vector3(-900, 160, -650), HARBOUR];

/** Marks each growth while it is worth a flight, the ripe ones as danger. */
function markGrowths(m: Mission, infection: Infection): void {
  const shown = new Map<SporeBlister, ReturnType<Mission['mark']>>();
  m.watch(() => {
    for (const [blister, marker] of shown) {
      if (blister.isAlive) continue;
      m.unmark(marker);
      shown.delete(blister);
    }
    for (const blister of infection.blisters) {
      if (shown.has(blister) || !blister.isAlive) continue;
      shown.set(
        blister,
        m.mark(blister, 'objective', t('Khối u: bay sát qua', 'Growth: fly close past it')),
      );
    }
  });
}

/** Whoever shells the station comes before the mines it leaves around. */
function layer(): Minelayer {
  const ship = new Minelayer();
  ship.priority = 500;
  return ship;
}

/** 4-3: a station that is being eaten, and a ship that dusts it like a field. */
export const infection: MissionDef = {
  id: '4-3',
  chapter: 4,
  kind: 'defend',
  title: t('Giữ trạm Wren', 'Hold Wren Station'),
  briefing: t(
    'Bào tử đã bén rễ trên vỏ trạm sửa chữa Wren, nơi Whitmore đang nấu thuốc giải. Tàu bạn mang huyết thanh: bay sát qua khối u để phun chết nó. Bắn cũng được, nhưng khối u vỡ sẽ để lại một đám mây gieo mầm mới.',
    'Spores have taken root on the hull of Wren, the repair station where Whitmore brews the cure. Your ship carries serum: fly close past a growth to spray it dead. Guns work too, but a growth that is shot leaves a cloud that seeds new ones.',
  ),
  goal: t(
    'Giữ trạm sạch tới khi thuốc giải xong',
    'Keep the station clean until the cure is ready',
  ),
  threats: ['alien_drone', 'alien_minelayer', 'alien_interceptor', 'alien_mine'],
  extras: ['spore_blister', 'ship_freighter'],
  bonus: t('Tàu Halcyon cập bến sạch bào tử', 'The Halcyon docks without a single spore'),
  reward: 290,
  start: { position: START, yaw: 0 },
  stations: [{ id: 'wren', service: 'repair', position: WREN, yaw: DOCK_YAW }],
  clearings: [
    { position: START, radius: 420 },
    { position: WREN, radius: 700 },
    ...[0, 0.25, 0.5, 0.75, 1].map((share) => ({
      position: Vector3.Lerp(HALCYON_FROM, HALCYON_WAY[0] ?? WREN, share),
      radius: 220,
    })),
  ],
  *script(m) {
    const { world } = m;
    const wren = m.station('wren');
    m.mark(wren, 'station', t('Trạm Wren', 'Wren Station'));
    m.loseWhen(
      () => !wren.isAlive,
      t('Trạm Wren đã bị ăn thủng', 'Wren Station was eaten through'),
    );
    const plan = m.difficulty === 'easy' ? { ripening: 48, most: 5 } : { ripening: 38, most: 7 };
    const plague = new Infection(world, wren, plan);
    world.hazards.push(plague);
    markGrowths(m, plague);
    plague.seed(world);
    plague.seed(world);
    const brewing = (): number => plague.brew;
    let wasBrewing = true;
    const show = (): void => {
      wasBrewing = plague.isBrewing;
      if (wasBrewing) {
        m.goal(
          t('Thuốc giải đang nấu', 'The cure is brewing'),
          t('Bay sát khối u để phun huyết thanh', 'Fly close past the growths to spray them'),
          brewing,
        );
      } else {
        m.goal(
          t('Phòng thí nghiệm bị phủ kín!', 'The laboratory is overgrown!'),
          t(
            'Dọn bớt khối u, thuốc mới nấu tiếp được',
            'Clear the growths, or the brewing stands still',
          ),
          brewing,
        );
      }
    };
    show();
    m.watch(() => {
      if (plague.isBrewing !== wasBrewing) show();
    });

    yield 1;
    m.say(
      'scientist',
      t(
        'Huyết thanh đã nạp vào tàu bạn. Bay sát từng khối u, nó tự phun. Hết thì về cửa bến, tôi rót thêm.',
        'The serum is on board. Fly close past each growth and it sprays by itself. When you run dry, come to the dock and I will pour you more.',
      ),
      9,
    );
    yield () => plague.cured >= 2 || plague.brew > 0.16;
    m.drones(5, new Vector3(900, 300, -500));
    m.say(
      'scout',
      t('Drone đang tới. Chúng muốn bạn bận tay.', 'Drones inbound. They want your hands full.'),
    );
    yield () => plague.brew > 0.24;
    const layers = [
      ...m.squad(1, layer, new Vector3(-1100, 350, 900), wren),
      ...m.interceptors(m.difficulty === 'easy' ? 1 : 2, new Vector3(700, 300, 1500)),
    ];
    m.say(
      'commander',
      t(
        'Tàu rải mìn đang bắn bào tử vào trạm. Mỗi phát trúng là một khối u mới!',
        'A Minelayer is shelling the station with spores. Every hit can grow into something!',
      ),
      7,
    );
    yield () => plague.brew > 0.48;
    yield () => m.gone(layers)() || plague.brew > 0.58;

    // The turn: a friend comes in for repairs and does not know what he carries.
    const halcyon = new Freighter({ speed: 52, toughness: 3.2 });
    halcyon.teleport(HALCYON_FROM);
    world.spawn(halcyon);
    halcyon.sailTo(...HALCYON_WAY);
    m.mark(halcyon, 'ally', t('Halcyon', 'Halcyon'));
    const stowaways = FREIGHTER_ROOTS.map((root) => plague.plant(world, halcyon, root, 110));
    m.say(
      'trader',
      t(
        'Halcyon xin cập bến sửa chữa. Có mấy cục gì đó trên vỏ tàu, chắc là băng thôi?',
        'This is the Halcyon, coming in for repairs. There are some lumps on my hull. Just ice, I suppose?',
      ),
      6,
    );
    yield 6;
    m.say(
      'scientist',
      t(
        'KHÔNG phải băng! Bay ra phun sạch tàu ông ấy trước khi nó chạm vào trạm!',
        'That is NOT ice! Get out there and clean his ship before it touches the station!',
      ),
      8,
    );
    const isDirty = (): boolean => stowaways.some(({ isAlive }) => isAlive);
    yield () => !isDirty() || halcyon.hasArrived || !halcyon.isAlive;
    if (!halcyon.isAlive) {
      m.bonusFailed = true;
    } else if (isDirty()) {
      m.bonusFailed = true;
      m.say(
        'engineer',
        t(
          'Nó cập bến rồi, và bào tử nhảy sang trạm!',
          'She docked, and the spores are jumping over!',
        ),
      );
      for (const blister of stowaways) {
        if (!blister.isAlive) continue;
        plague.seed(world, blister.position);
        plague.seed(world);
      }
    } else {
      m.bonusDone = true;
      m.say(
        'trader',
        t(
          'Vậy ra không phải băng. Tôi sẽ không đụng vào thứ gì trong vòng một tuần.',
          'Not ice, then. I shall not touch anything for a week.',
        ),
      );
    }

    yield () => plague.brew > 0.72;
    m.squad(2, layer, new Vector3(300, 400, 1500), wren);
    m.drones(6, new Vector3(-1000, 200, -300));
    m.say(
      'scout',
      t(
        'Đợt cuối, và chúng dốc hết! Giữ vỏ trạm sạch thêm chút nữa thôi!',
        'Last wave, and they throw in everything! Keep that hull clean just a little longer!',
      ),
      7,
    );
    yield () => plague.brew >= 1;

    m.concludeGoals();
    plague.isActive = false;
    for (const blister of [...plague.blisters]) blister.cure(world);
    world.events.emit('blast', { position: wren.position.clone(), radius: 420, damage: 'plasma' });
    m.say(
      'scientist',
      t(
        'Xong rồi! Thuốc giải chạy khắp vỏ trạm. Giờ ta biết cách làm hại nó: đốt các nang trước khi chúng mọc lại.',
        'It is done! The cure runs through the whole hull. Now we know how to hurt that thing: burn its nodes before they regrow.',
      ),
      8,
    );
    yield 6;
  },
};
