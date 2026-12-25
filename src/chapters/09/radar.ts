import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GunTower } from '@/gameplay/enemies/GunTower';
import { RadarDish } from '@/gameplay/enemies/RadarDish';
import { ShieldProjector } from '@/gameplay/enemies/ShieldProjector';
import { SearchNet } from '@/gameplay/hazards/SearchNet';
import type { MissionDef } from '@/gameplay/Mission';

import { buildPlate, t } from './common';

const START = new Vector3(0, -200, -2400);
/** Dishes on plates that lean every which way: each looks over its own, none below it. */
const SITES = [
  { at: new Vector3(-900, -60, -700), up: new Vector3(0.35, 1, -0.2), rate: 0.34 },
  { at: new Vector3(950, 120, -450), up: new Vector3(-0.4, 1, 0), rate: -0.3 },
  { at: new Vector3(-1250, 260, 750), up: new Vector3(0.5, 1, 0.3), rate: -0.38 },
  { at: new Vector3(1300, -180, 900), up: new Vector3(-0.2, 1, 0.4), rate: 0.36 },
  { at: new Vector3(150, 520, 300), up: new Vector3(0.1, -1, 0.35), rate: -0.42 },
] as const;
const HUB = new Vector3(0, 60, 1500);
const FLEET_SECONDS = { easy: 210, normal: 195, hard: 180 } as const;

/** 9-2: take a radar array apart without being seen, or at least not for long. */
export const radar: MissionDef = {
  id: '9-2',
  chapter: 9,
  kind: 'sabotage',
  title: t('Trong vùng tối', 'Between the lights'),
  briefing: t(
    'Dàn radar này nhìn thấy mọi con tàu trong hệ sao. Mỗi chảo quét một chùm sáng: lọt vào đó thì mức báo động tăng dần. Nấp sau đá, bay dưới các tấm, phá năm chảo rồi tới chảo chính.',
    'This array sees every ship in the system. Each dish sweeps a cone of light, and the longer you stay in one, the higher the alarm climbs. Hide behind rocks, fly below the plates, destroy five dishes, then the main one.',
  ),
  goal: t('Phá năm chảo radar và chảo chính', 'Destroy five radar dishes and the main one'),
  threats: ['alien_radar', 'alien_turret', 'alien_interceptor', 'alien_projector', 'alien_plate'],
  bonus: t('Không để báo động lên mức cao nhất', 'Never let the alarm reach its highest level'),
  reward: 380,
  start: { position: START, yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: new Vector3(800, -300, -2600), yaw: -0.3 },
    { id: 'fuel', service: 'fuel', position: new Vector3(-800, -100, -2600), yaw: 0.3 },
  ],
  clearings: [
    { position: START, radius: 420 },
    // Rocks may drift between the sites: they are the cover.
    ...SITES.map(({ at }) => ({ position: at.clone(), radius: 330 })),
    { position: HUB, radius: 480 },
  ],
  *script(m) {
    const { world } = m;
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    m.mark(m.station('fuel'), 'station', t('Trạm nhiên liệu', 'Fuel station'));
    const towers: GunTower[] = [];
    const dishes = SITES.map(({ at, up, rate }, i) => {
      const { plate, towers: guns } = buildPlate(world, at, up, [
        [-85, 70],
        [85, -70],
      ]);
      towers.push(...guns);
      const dish = new RadarDish({ toughness: 1700, sweepRate: rate, startAngle: i * 1.7 });
      return world.spawn(dish.settle(plate.top(0, 0), plate.up));
    });
    const hub = buildPlate(world, HUB, Vector3.Up(), [
      [-95, -95],
      [95, -95],
      [0, 100],
    ]);
    towers.push(...hub.towers);
    const main = world.spawn(
      new RadarDish({ toughness: 4600, sweepRate: 0.5, elevation: 0.05 }).settle(
        hub.plate.top(0, 0),
        Vector3.Up(),
      ),
    );
    const projector = world.spawn(
      new ShieldProjector(205, 1800, HUB).settle(hub.plate.place(0, -34, 0), Vector3.Down()),
    );
    for (const tower of towers) tower.isAwake = false;
    const net = new SearchNet([...dishes, main]);
    world.hazards.push(net);

    const markers = dishes.map((dish) => m.mark(dish, 'elite', t('Chảo radar', 'Radar dish')));
    const percent = (): number => net.alarm;
    m.bonusDone = true;
    m.goal(
      t('Phá các chảo radar', 'Destroy the radar dishes'),
      t(
        'Thanh này là mức báo động. Tránh các chùm sáng',
        'The bar shows the alarm. Stay out of the light',
      ),
      percent,
    );
    m.say(
      'scout',
      t(
        'Chùm sáng quét tới là nấp ngay! Chảo không nhìn xuống dưới tấm của nó được, cứ chui từ dưới lên.',
        'When a cone comes your way, hide! A dish cannot look below its own plate: come up from underneath.',
      ),
      9,
    );

    let level = 0;
    /** What the garrison does as the alarm climbs. Runs next to everything else. */
    const garrison = (): void => {
      const reached = net.alarm >= 1 ? 3 : net.alarm > 0.67 ? 2 : net.alarm > 0.34 ? 1 : 0;
      if (reached <= level) return;
      level = reached;
      if (level >= 1) for (const tower of towers) tower.isAwake = true;
      if (level === 1) {
        m.say(
          'scout',
          t(
            'Chúng nghi rồi. Tháp pháo đang bật lên!',
            'They suspect something. The guns are waking up!',
          ),
          5,
        );
      } else if (level === 2) {
        m.interceptors(2, m.around(-1100, 200, 150));
        m.say('scout', t('Tiêm kích xuất phát!', 'Fighters are launching!'), 5);
      } else {
        m.bonusFailed = true;
        m.interceptors(2, m.around(-1100, -300, 100));
        m.deadline = world.time + FLEET_SECONDS[m.difficulty];
        m.say(
          'commander',
          t(
            'Báo động toàn phần! Hạm đội của chúng đang tới. Phá nốt rồi rút!',
            'Full alarm! Their fleet is on the way. Finish it and get out!',
          ),
          7,
        );
      }
    };
    m.loseWhen(
      () => m.deadline !== null && world.time > m.deadline,
      t('Hạm đội địch đã tới', 'The enemy fleet has arrived'),
    );
    /** Points at the nearest dish that still stands. */
    const guide = (): number => {
      const left = dishes
        .filter((dish) => dish.isAlive)
        .sort((a, b) => m.distanceTo(a.position) - m.distanceTo(b.position));
      for (const marker of markers) {
        if (marker.target === left[0]) marker.order = 'shoot';
        else delete marker.order;
      }
      return left.length;
    };

    let known = dishes.length;
    const work = (until: number) => (): boolean => {
      garrison();
      const left = guide();
      if (left < known) {
        known = left;
        net.raise(0.2);
      }
      return left <= until;
    };
    yield work(4);
    m.say(
      'engineer',
      t(
        'Một chảo tắt. Mất sóng thì chúng cũng để ý đấy, đi nhanh lên.',
        'One dark. They notice when one goes silent, so keep moving.',
      ),
      6,
    );
    yield work(3);

    // The turn: the rest stop sweeping and start to search for whoever does this.
    for (const dish of [...dishes, main]) dish.sweepRate *= 1.35;
    let searchUntil = world.time + 14;
    m.say(
      'scientist',
      t(
        'Các chảo còn lại đang quay về phía bạn! Chúng tìm nơi vừa thấy bạn lần cuối. Rời khỏi đó đi!',
        'The other dishes are turning towards you! They search where they saw you last. Get away from there!',
      ),
      7,
    );
    net.lastSeen.copyFrom(m.player.position);
    const hunted = (until: number) => (): boolean => {
      if (net.isSeen) searchUntil = world.time + 5;
      const isSearching = world.time < searchUntil;
      for (const dish of [...dishes, main]) dish.suspicion = isSearching ? net.lastSeen : null;
      return work(until)();
    };
    yield hunted(0);
    for (const marker of markers) m.unmark(marker);

    m.goal(
      t('Phá chảo chính', 'Destroy the main dish'),
      t(
        'Khiên che kín nó: bay vào trong, hoặc phá máy chiếu ở mặt dưới',
        'A shield covers it: fly inside, or destroy the projector underneath',
      ),
      percent,
    );
    m.mark(projector, 'elite', t('Máy chiếu khiên', 'Shield projector'), 'shoot');
    const last = m.mark(main, 'elite', t('Chảo chính', 'Main dish'));
    yield () => {
      hunted(0)();
      return !projector.isAlive || !main.isAlive;
    };
    last.order = 'shoot';
    yield () => {
      hunted(0)();
      return !main.isAlive;
    };
    m.deadline = null;
    m.concludeGoals();
    m.say(
      'commander',
      t(
        'Cả pháo đài mù rồi. Gọi tàu đổ bộ vào!',
        'The whole fortress is blind. Send in the landing ships!',
      ),
    );
    yield 4;
  },
};
