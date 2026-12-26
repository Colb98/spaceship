import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Text } from '@/contracts/text';
import { BurningGlass } from '@/gameplay/enemies/BurningGlass';
import { Hauler } from '@/gameplay/enemies/Hauler';
import { PrismLancer } from '@/gameplay/enemies/PrismLancer';
import type { LancerBrief } from '@/gameplay/enemies/PrismLancer';
import type { Entity } from '@/gameplay/Entity';
import { LightBeam } from '@/gameplay/hazards/LightBeam';
import { Lighthouse } from '@/gameplay/Lighthouse';
import { EchoCrystal, TurningMirror } from '@/gameplay/Mirror';
import type { Mission, MissionDef, MissionMarker } from '@/gameplay/Mission';
import { RESONANCE_RADIUS, ResonantCrystal } from '@/gameplay/ResonantCrystal';
import type { Script } from '@/gameplay/Script';

import { WARDEN } from './boss';
import { addCrystals, growMaze } from './terrain';

const t = (vi: string, en: string): Text => ({ vi, en });
const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

function lancer(m: Mission, place: Vector3, brief?: LancerBrief): PrismLancer {
  const ship = m.enter(new PrismLancer(brief), place);
  ship.velocity.setAll(0);
  return ship;
}

/** The condition holds, or the time is up. Nobody has to hunt the last drone of a flock. */
function orAfter(m: Mission, seconds: number, isDone: () => boolean): () => boolean {
  const until = m.world.time + seconds;
  return () => isDone() || m.world.time > until;
}

/** Bonus goal: no laser ever touches the ship. */
function trackLasers(m: Mission): void {
  m.bonusDone = true;
  m.world.events.on('hit', ({ targetId, damage }) => {
    if (targetId === m.player.id && damage === 'laser') m.bonusFailed = true;
  });
}

const MAZE_IN = [
  at(0, 0, -1850),
  at(40, 0, -1250),
  at(520, 60, -950),
  at(560, 120, -380),
  at(60, 40, -60),
  at(-480, -60, 160),
  at(-420, 40, 720),
  at(80, 120, 980),
];
const MAZE_OUT = [
  at(80, 120, 980),
  at(640, 60, 900),
  at(960, -80, 420),
  at(1400, -60, 120),
  at(1520, 0, -480),
  at(1960, 60, -980),
];
/** Lanes that lead nowhere, for snipers. */
const MAZE_DEAD_ENDS = [
  [at(560, 120, -380), at(480, 470, -160)],
  [at(-480, -60, 160), at(-980, -100, 40)],
  [at(1400, -60, 120), at(1860, -160, 330)],
];
const RELIGHT_SECONDS = 9;
const HEART = at(80, 120, 980);
const PLUG = at(330, 95, 940);

/** 5-1: into the heart of a crystal maze, and out again before it falls in. */
const maze: MissionDef = {
  id: '5-1',
  chapter: 5,
  kind: 'recon',
  title: t('Mê cung tinh thể', 'The crystal maze'),
  briefing: t(
    'Tàu thăm dò Lumen im lặng ở giữa một khối tinh thể khổng lồ. Bay theo dãy đèn dẫn đường của nó, chép dữ liệu rồi thoát ra. Tia laser ở đây dội qua tinh thể lớn: hãy nhìn vệt đỏ, đừng nhìn kẻ bắn.',
    'The probe Lumen fell silent in the heart of a giant crystal. Follow its guide lights, copy its data and get out. Laser beams bounce off large crystals here: watch the red line, not the ship that fires.',
  ),
  goal: t('Tới tàu Lumen, chép dữ liệu, thoát ra', 'Reach the Lumen, copy its data, get out'),
  threats: ['alien_lancer', 'alien_drone'],
  bonus: t('Không trúng tia laser nào', 'Never be hit by a laser'),
  reward: 270,
  start: { position: at(0, 0, -2600), yaw: 0 },
  stations: [{ id: 'repair', service: 'repair', position: at(-700, 80, -2800), yaw: 0.4 }],
  clearings: [
    { position: at(0, 0, -2600), radius: 500 },
    { position: at(480, 60, -350), radius: 2050 },
  ],
  terrain(world) {
    const cavities = [
      { position: HEART, radius: 190 },
      { position: at(40, 0, -1250), radius: 125 },
      { position: at(560, 120, -380), radius: 130 },
      { position: at(-480, -60, 160), radius: 130 },
      { position: at(1400, -60, 120), radius: 110 },
    ];
    growMaze(world, '5-1/maze', [MAZE_IN, MAZE_OUT, ...MAZE_DEAD_ENDS], cavities);
    // The way out is grown shut until the data is safe.
    addCrystals(world, '5-1/plug', [
      [PLUG.x, PLUG.y, PLUG.z, 95],
      [PLUG.x + 70, PLUG.y + 50, PLUG.z - 20, 80],
      [PLUG.x + 60, PLUG.y - 55, PLUG.z + 10, 80],
    ]);
  },
  *script(m) {
    trackLasers(m);
    const { world } = m;
    const probe = m.prop('prop_probe', HEART, 9, 0.35);
    let passed = 0;
    yield 1;
    m.say(
      'scientist',
      t(
        'Lumen để lại đèn dẫn đường trong các khe tinh thể. Bám theo chúng, đừng bay nhanh quá.',
        'Lumen left guide lights in the lanes. Follow them, and do not rush.',
      ),
      8,
    );
    m.goal(
      t('Theo đèn dẫn đường', 'Follow the guide lights'),
      t('Tàu Lumen ở giữa khối tinh thể', 'The Lumen lies in the heart of the crystal'),
      () => passed / MAZE_IN.length,
    );
    for (const [index, node] of MAZE_IN.entries()) {
      const light = m.mark(node, 'objective', t('Đèn dẫn đường', 'Guide light'));
      yield () => m.distanceTo(node) < 95;
      if (index === 1)
        lancer(m, at(560, 120, -420), { posts: [at(545, 95, -640)], toughness: 1.6 });
      if (index === 3) {
        lancer(m, at(480, 440, -190), { posts: [at(480, 450, -185)], toughness: 1.6 });
        lancer(m, at(-440, -45, 120), { posts: [at(-20, 25, -40), at(-480, -60, 160)] });
      }
      if (index === 5) {
        lancer(m, at(-930, -95, 50), { posts: [at(-930, -95, 50)], toughness: 1.6 });
        lancer(m, at(-300, 70, 820), { posts: [at(-300, 70, 820)], toughness: 1.6 });
      }
      if (index === 1 || index === 3 || index === 5) yield* relight(m, node);
      m.unmark(light);
      passed++;
      if (index === 1) {
        m.say(
          'scout',
          t(
            'Vệt đỏ gấp khúc! Chúng bắn vòng qua góc. Nhìn cả đường gấp rồi hãy né.',
            'That red line is bent! They shoot around corners. Read the whole path before you move.',
          ),
          7,
        );
      }
    }

    let copied = 0;
    m.goal(
      t('Chép dữ liệu', 'Copy the data'),
      t('Ở lại gần tàu Lumen', 'Stay close to the Lumen'),
      () => copied / 12,
    );
    const place = m.mark(probe, 'objective', t('Lumen: ở lại gần', 'Lumen: stay close'));
    m.say('scientist', t('Bắt được tín hiệu rồi. Ở gần nó nhé!', 'I have its signal. Stay close!'));
    let ambush: Entity[] | null = null;
    while (copied < 12) {
      yield 0.25;
      if (m.distanceTo(HEART) < 185) copied += 0.25;
      if (copied < 5 || ambush) continue;
      m.say('alien', t('Ánh sáng... không trung thành với ai.', 'Light... is loyal to no one.'));
      ambush = m.drones(6, HEART.add(at(-90, -60, -40)));
    }
    m.unmark(place);
    yield orAfter(m, 25, m.gone(ambush ?? [], 1));

    // The turn: the way in is behind, the crystal comes down, and there is a clock.
    for (const crystal of [...world.obstacles.near(PLUG, 130)]) {
      if (Vector3.Distance(crystal.position, PLUG) < 130) world.damageObstacle(crystal, 1e7);
    }
    m.say(
      'scientist',
      t(
        'Khối tinh thể đang tự vỡ! Một lối mới vừa mở. Ra khỏi đó ngay!',
        'The crystal is breaking up! A new lane just opened. Get out of there!',
      ),
      8,
    );
    const exit = MAZE_OUT.slice(1);
    const limit = world.time + (m.difficulty === 'easy' ? 130 : 110);
    m.deadline = limit;
    m.loseWhen(
      () => m.deadline !== null && world.time > limit,
      t('Khối tinh thể đã sập xuống', 'The crystal came down on you'),
    );
    passed = 0;
    m.goal(
      t('Thoát ra ngoài', 'Get out'),
      t('Lối mới dẫn ra phía bên phải', 'The new lane leads out to the right'),
      () => passed / exit.length,
    );
    lancer(m, at(1400, -60, 120), { posts: [at(1400, -60, 120), at(1810, -150, 310)] });
    for (const [index, node] of exit.entries()) {
      const light = m.mark(node, 'objective', t('Lối ra', 'Way out'));
      let nextFall = world.time + 1;
      yield () => {
        if (world.time > nextFall) {
          nextFall = world.time + 0.7;
          crumble(m);
        }
        return m.distanceTo(node) < 95;
      };
      m.unmark(light);
      passed++;
      if (index === 2) lancer(m, at(1900, 50, -900), { posts: [at(1900, 50, -900)] });
    }
    m.deadline = null;
    m.say(
      'commander',
      t(
        'Ra rồi! Dữ liệu của Lumen cho thấy tinh thể nào dội sáng. Rất đáng giá.',
        'You made it! Lumen mapped which crystals throw light back. That is worth a lot.',
      ),
    );
    yield 3.5;
  },
};

/** A lamp of the probe went dark: whoever wants it back has to hold still in a sniper's sight. */
function* relight(m: Mission, lamp: Vector3): Script {
  const before = m.objective;
  let warmth = 0;
  m.goal(
    t('Thắp lại đèn', 'Relight the lamp'),
    t('Ở gần đèn, vệt đỏ tới thì né', 'Stay close to it, and dodge the red lines'),
    () => warmth / RELIGHT_SECONDS,
  );
  while (warmth < RELIGHT_SECONDS) {
    yield 0.25;
    if (m.distanceTo(lamp) < 125) warmth += 0.25;
  }
  m.objective = before;
}

/** One more crystal comes down in the lane behind the ship. */
function crumble(m: Mission): void {
  const { world, player } = m;
  const behind = m.around(-330);
  for (const crystal of world.obstacles.near(behind, 160)) {
    const gap = Vector3.Distance(crystal.position, player.position) - crystal.radius;
    if (gap < 170 || Vector3.Distance(crystal.position, behind) > 230) continue;
    world.damageObstacle(crystal, 1e7);
    return;
  }
}

/** Places next to large crystals from which the snipers of the duel shoot. */
const NESTS = [
  at(260, 90, 1180),
  at(-760, 160, 900),
  at(-1060, -40, 60),
  at(-690, 90, -880),
  at(240, -190, -820),
  at(1010, 20, -420),
  at(1040, 60, 700),
];

/** 5-2: a duel at long range, against beams that come from the side. */
const duel: MissionDef = {
  id: '5-2',
  chapter: 5,
  kind: 'assault',
  title: t('Đấu tầm xa', 'The long duel'),
  briefing: t(
    'Một xạ thủ tên Vesper chặn đường vào Prism Expanse. Hắn bắn từ hơn một cây số, có khi vòng qua tinh thể. Tinh thể vọng trả tia sáng về đúng nơi nó xuất phát: giữ một khối sau lưng, né đi, và để hắn lãnh lại tia của mình.',
    'A marksman called Vesper bars the way into Prism Expanse. He shoots from over a kilometre away, sometimes around a crystal. Echo crystals return light to where it came from: keep one behind you, step aside, and let him have it back.',
  ),
  goal: t('Hạ các xạ thủ, rồi hạ Vesper', 'Take down the snipers, then Vesper'),
  threats: ['alien_lancer', 'alien_drone'],
  bonus: t('Để một xạ thủ trúng chính tia của chúng', 'Let a sniper be hit by their own light'),
  reward: 290,
  start: { position: at(0, 0, -2300), yaw: 0 },
  stations: [{ id: 'repair', service: 'repair', position: at(700, -60, -2600), yaw: -0.3 }],
  clearings: [
    { position: at(0, 0, -2300), radius: 450 },
    { position: Vector3.Zero(), radius: 1800 },
  ],
  terrain(world) {
    addCrystals(world, '5-2/arena', [
      [-520, 60, -640, 150],
      [480, -80, -420, 130],
      [60, 180, 40, 170],
      [-820, -120, 260, 160],
      [760, 90, 380, 150],
      [-260, -160, 720, 140],
      [330, 60, 980, 165],
      [-1150, 140, -380, 140],
      [1200, -40, -260, 150],
      [-620, 220, 1080, 130],
      [980, -190, 1050, 135],
      [140, -260, -1050, 120],
    ]);
  },
  *script(m) {
    const { world } = m;
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    for (const place of [
      at(-120, 30, -900),
      at(-380, 0, 160),
      at(420, 20, 180),
      at(20, -60, 460),
      at(900, 40, -720),
      at(-900, 20, 760),
    ]) {
      const echo = new EchoCrystal();
      echo.position.copyFrom(place);
      world.spawn(echo);
    }
    world.events.on('hit', ({ targetId, damage }) => {
      if (damage === 'laser' && world.entity(targetId)?.faction === 'alien') m.bonusDone = true;
    });
    yield 1;
    m.say(
      'scout',
      t(
        'Tôi không thấy hắn, chỉ thấy một vệt đỏ. Lần theo nó là ra kẻ bắn.',
        'I never saw him, only a red line. Follow it back and you have your sniper.',
      ),
      7,
    );
    const first = lancer(m, at(260, 90, 1100), { posts: NESTS, shyness: 420, toughness: 2 });
    m.goal(
      t('Hạ xạ thủ đầu tiên', 'Take down the first sniper'),
      t('Lần theo vệt đỏ tới kẻ bắn', 'Follow the red line back to its source'),
      m.share([first]),
    );
    m.mark(first, 'elite', t('Xạ thủ', 'Sniper'));
    yield m.gone([first]);

    m.say(
      'scientist',
      t(
        'Mấy khối tròn sáng kia là tinh thể vọng. Để một khối sau lưng bạn khi chúng ngắm.',
        'Those round, bright ones are echo crystals. Keep one behind you when they take aim.',
      ),
      8,
    );
    yield 2.5;
    const pair = [
      lancer(m, at(-760, 160, 900), { posts: NESTS, shyness: 420, toughness: 1.8 }),
      lancer(m, at(1010, 20, -420), {
        posts: [...NESTS].reverse(),
        shyness: 420,
        toughness: 1.8,
      }),
    ];
    for (const ship of pair) m.mark(ship, 'elite', t('Xạ thủ', 'Sniper'));
    m.goal(
      t('Hai xạ thủ bắn chéo', 'Two snipers, crossed fire'),
      t('Tia của chúng dội qua tinh thể', 'Their beams come over the crystals'),
      m.share(pair),
    );
    yield m.gone(pair);

    m.say('alien', t('Đủ rồi. Giờ tới lượt ta.', 'Enough. Now you face me.'), 5);
    yield 3;
    const vesper = lancer(m, at(260, 90, 1400), {
      posts: NESTS,
      shyness: 520,
      toughness: 7,
      salvo: 3,
      speed: 260,
    });
    vesper.scrap = 40;
    m.mark(vesper, 'elite', t('Vesper', 'Vesper'));
    m.goal(
      t('Hạ Vesper', 'Take down Vesper'),
      t('Ba tia liền nhau, mỗi tia một hướng', 'Three beams in a row, each from another side'),
      () => 1 - vesper.parts.conditionOf('hull'),
    );
    const isDown = m.gone([vesper]);
    yield () => isDown() || vesper.parts.conditionOf('hull') < 0.66;
    if (!isDown()) {
      m.say('scout', t('Hắn gọi drone tới che!', 'He called in drones to cover him!'));
      m.drones(7, vesper.position.add(at(0, 120, 0)));
    }
    yield () => isDown() || vesper.parts.conditionOf('hull') < 0.33;
    if (!isDown()) {
      m.say(
        'commander',
        t('Thêm một xạ thủ! Hắn sắp gục rồi, đừng dừng.', 'One more sniper! He is nearly done.'),
      );
      lancer(m, at(-1060, -40, 60), { posts: NESTS, toughness: 1.3 });
    }
    yield isDown;
    m.say('commander', t('Vesper đã gục. Đường thông rồi.', 'Vesper is down. The way is open.'));
    yield 3;
  },
};

/** Metres around the place on the rim of a mirror that is meant to be shot. */
const RIM_RADIUS = 13;
/** Metres in front of a mirror from which its rims are easy to hit. */
const FACE_RANGE = 380;
/** From this many notches on a mirror counts as completely off, for the bar of the goal. */
const FAR_OFF = 9;

const LAMP = at(-1250, 0, -650);
const MIRRORS = [at(150, 0, -950), at(-450, 0, 350), at(850, 0, 450)] as const;
const INNER_WALL = at(250, 0, 1700);
/** Rest position of the first mirror that sends the light to the outer wall. */
const OUTER_NOTCH = 5;
/** Rest positions of the last mirror that send the light to the places of the burning glass. */
const GLASS_NOTCHES = [5, 10, 3, 8] as const;

/** The mirrors carry the light from the lamp to the inner wall when they stand at notch 0. */
function layMirrors(): {
  mirrors: [TurningMirror, TurningMirror, TurningMirror];
  outerWall: Vector3;
  glassPlaces: Vector3[];
} {
  const [a, b, c] = MIRRORS;
  const mirrors: [TurningMirror, TurningMirror, TurningMirror] = [
    new TurningMirror(a, TurningMirror.between(a, LAMP, b), -4),
    new TurningMirror(b, TurningMirror.between(b, a, c), 7),
    new TurningMirror(c, TurningMirror.between(c, b, INNER_WALL), -7),
  ];
  const outerWall = a.add(mirrors[0].outgoing(LAMP, OUTER_NOTCH).scale(1050));
  const glassPlaces = GLASS_NOTCHES.map((notch) =>
    c.add(mirrors[2].outgoing(b, notch).scale(1300)),
  );
  return { mirrors, outerWall, glassPlaces };
}

/** 5-3: turn mirrors with gunfire until the light of an old lighthouse burns the way free. */
const lighthouse: MissionDef = {
  id: '5-3',
  chapter: 5,
  kind: 'sabotage',
  title: t('Đường của ánh sáng', 'The path of light'),
  briefing: t(
    'Một bức tường tinh thể chặn lối vào trong, không súng nào xuyên nổi. Ngọn hải đăng cũ thì có thể. Bắn vào mép gương có khung vàng để xoay nó từng nấc, cho tới khi tia sáng trùng với đường nét đứt màu vàng.',
    'A wall of crystal bars the way in, and no gun can break it. The old lighthouse can. Shoot the edge of a mirror that has gold brackets: it turns notch by notch, until the light lies on the dashed golden line.',
  ),
  goal: t('Xoay gương, đưa ánh sáng tới đích', 'Turn the mirrors, bring the light to its target'),
  threats: ['alien_drone', 'alien_interceptor', 'alien_lancer', 'alien_burning_glass'],
  bonus: t('Hải đăng còn trên nửa kết cấu', 'Keep more than half of the lighthouse intact'),
  reward: 310,
  start: { position: at(-300, 60, -2300), yaw: 0 },
  stations: [{ id: 'repair', service: 'repair', position: at(-1500, 40, -2100), yaw: 0.5 }],
  clearings: [
    { position: at(-300, 60, -2300), radius: 450 },
    { position: at(0, 0, 300), radius: 2300 },
  ],
  terrain(world) {
    addCrystals(world, '5-3/field', [
      [-900, 260, 600, 150],
      [350, 300, -300, 130],
      [1500, 220, -500, 160],
      [-1300, -240, 1100, 170],
      [600, -280, 1100, 140],
      [-200, -260, -500, 130],
      [1700, -200, 900, 150],
      [-500, 280, 1500, 140],
    ]);
  },
  *script(m) {
    const { world } = m;
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    const towards = MIRRORS[0].subtract(LAMP).normalize();
    const lamp = world.spawn(new Lighthouse(LAMP, towards));
    m.mark(lamp, 'ally', t('Hải đăng', 'Lighthouse'));
    m.loseWhen(() => !lamp.isAlive, t('Hải đăng đã bị phá huỷ', 'The lighthouse was destroyed'));
    const { mirrors, outerWall, glassPlaces } = layMirrors();
    for (const mirror of mirrors) world.spawn(mirror);
    const [a, b, c] = mirrors;
    const walls = [outerWall, INNER_WALL].map((place) => {
      const wall = m.prop('prism_wall', place, 110);
      wall.surface = 'crystal';
      wall.parts.setArmour('hull', 1);
      return wall;
    });
    const [outer, inner] = walls as [Entity, Entity];
    const light = new LightBeam(lamp, lamp.lens, towards, 10);
    let burnt = 0;
    light.onPulse = (wall) => {
      burnt++;
      world.destroy(wall);
    };
    world.hazards.push(light);
    light.target = outer;
    /** How far the mirror at hand is turned, for the bar of the goal. */
    const closeness = (): number => {
      const { astray } = light;
      return astray ? Math.max(0, 1 - Math.abs(light.notchesOff(astray)) / FAR_OFF) : 1;
    };
    a.lightGoal = outer.position;
    b.lightGoal = c.position;
    c.lightGoal = inner.position;

    yield 1;
    m.say(
      'engineer',
      t(
        'Hải đăng đã sáng. Bắn vào mép gương có khung vàng, nó sẽ xoay từng nấc. Đưa tia sáng vào đường nét đứt là xong.',
        'The lighthouse is lit. Shoot the edge with the gold brackets and the mirror turns, notch by notch. Bring the light onto the dashed line.',
      ),
      9,
    );
    const outerMark = m.mark(
      outer,
      'objective',
      t('Tường ngoài: chiếu sáng vào đây', 'Outer wall: bring the light here'),
    );
    outerMark.cue = 'light';
    m.goal(
      t('Xoay gương, chiếu sáng tường ngoài', 'Turn the mirror to light the outer wall'),
      t(
        'Bắn mép có khung vàng tới khi tia sáng trùng đường nét đứt',
        'Shoot the edge in gold brackets until the light meets the dashed line',
      ),
      closeness,
    );
    yield* guide(m, light, () => light.path.hasArrived);
    m.say(
      'engineer',
      t('Khớp rồi! Tránh xa vệt sáng, nó sắp mở hết cỡ.', 'That fits! Clear the beam, it fires!'),
    );
    yield* guide(m, light, () => burnt > 0);

    m.unmark(outerMark);
    light.target = inner;
    a.lightGoal = b.position;
    m.say('scout', t('Tường ngoài vỡ rồi. Drone đang tới!', 'The outer wall is down. Drones!'));
    m.goal(
      t('Hạ bọn chặn đường', 'Shoot down the ambush'),
      t('Gương tính sau, dọn drone trước', 'The mirrors can wait, the drones will not'),
    );
    const wave = [
      ...m.drones(8, at(-600, 260, 1500)),
      lancer(m, at(500, 200, 1300), { toughness: 1.5 }),
    ];
    yield orAfter(m, 55, m.gone(wave, 1));
    m.say(
      'engineer',
      t(
        'Tường trong dày hơn. Dẫn tia sáng qua cả ba gương: xoay từng gương một, theo đường nét đứt.',
        'The inner wall is thicker. Lead the light over all three mirrors: one after the other, along the dashed line.',
      ),
      7,
    );
    const innerMark = m.mark(
      inner,
      'objective',
      t('Tường trong: đích cuối của tia sáng', 'Inner wall: the light ends here'),
    );
    innerMark.cue = 'light';
    const link = (count: number): void => {
      m.goal(
        t(`Nối ba gương: gương ${String(count)}`, `Link three mirrors: mirror ${String(count)}`),
        t(
          'Bắn mép có khung vàng tới khi tia sáng trùng đường nét đứt',
          'Shoot the edge in gold brackets until the light meets the dashed line',
        ),
        closeness,
      );
    };
    link(1);
    yield* guide(m, light, () => light.path.bouncedOff[1] === b);
    const nests = [at(-1300, -200, 1000), at(-200, 260, 1500), at(900, -240, 1300)];
    const snipers = [
      lancer(m, at(-1300, -200, 1000), { posts: nests, shyness: 380, toughness: 1.6 }),
      lancer(m, at(900, -240, 1300), {
        posts: [...nests].reverse(),
        shyness: 380,
        toughness: 1.6,
      }),
    ];
    m.say(
      'scout',
      t(
        'Hai xạ thủ canh gương thứ hai. Vào gần là chúng chạy.',
        'Two snipers watch the second mirror. They run when you get close.',
      ),
    );
    m.goal(
      t('Đuổi hai xạ thủ', 'Drive off the snipers'),
      t('Rồi xoay gương thứ hai', 'Then turn the second mirror'),
      m.share(snipers),
    );
    yield orAfter(m, 40, m.gone(snipers));
    link(2);
    yield* guide(m, light, () => light.path.bouncedOff[2] === c);
    const fighters = [...m.interceptors(2, at(1500, 200, 1300)), ...m.drones(4, at(1200, 0, 1600))];
    m.say('commander', t('Tiêm kích địch! Dọn chúng trước đã.', 'Fighters! Clear them out first.'));
    m.goal(
      t('Hạ tiêm kích', 'Shoot down the fighters'),
      t('Rồi xoay gương cuối cùng', 'Then turn the last mirror'),
      m.share(fighters),
    );
    yield orAfter(m, 60, m.gone(fighters, 1));
    link(3);
    yield* guide(m, light, () => burnt > 1);
    m.unmark(innerMark);

    // The turn: behind the wall stands a lens of theirs, and it is aimed at the lighthouse.
    yield 1.5;
    const glass = new BurningGlass(glassPlaces);
    glass.preferredPreyId = lamp.id;
    m.enter(glass, glassPlaces[0] ?? INNER_WALL);
    m.mark(glass, 'boss', t('Thấu kính đốt', 'Burning glass'));
    light.target = glass;
    c.lightGoal = glass.position;
    let pulses = 0;
    light.onPulse = () => {
      pulses++;
      glass.burn(world);
    };
    m.say(
      'commander',
      t(
        'Chúng có thấu kính riêng, đang đốt hải đăng của ta! Xoay gương thứ ba sang nó.',
        'They have a lens of their own, and it burns our lighthouse! Turn the third mirror on it.',
      ),
      9,
    );
    lancer(m, glass.position.add(at(200, 160, 250)), { toughness: 1.5 });
    m.drones(6, glass.position.add(at(-300, 100, 200)));
    m.goal(
      t('Xoay gương đốt ngược lại nó', 'Turn the mirror and burn it back'),
      t(
        'Súng không xuyên nổi nó. Bốn xung sáng, trúng một lần là nó dời chỗ',
        'Guns do nothing to it. Four pulses of light, and it moves after each',
      ),
      () => pulses / GLASS_NOTCHES.length,
    );
    const isOver = m.gone([glass]);
    yield* guide(m, light, () => pulses > 0);
    m.say(
      'scout',
      t(
        'Nó dời sang chỗ khác! Và một tiêm kích đang lao tới hải đăng.',
        'It is moving! And a fighter is going for the lighthouse.',
      ),
    );
    m.interceptors(1, at(-900, 300, 1500), lamp);
    yield* guide(m, light, () => pulses > 1);
    m.drones(5, at(-1500, 200, 1300), lamp);
    m.say('trader', t('Drone lao tới hải đăng kìa!', 'Drones, heading for the lighthouse!'));
    yield* guide(m, light, () => pulses > 2);
    lancer(m, glass.position.add(at(-250, 200, 200)), { toughness: 1.5 });
    m.say('scientist', t('Một xung nữa là nó vỡ!', 'One more pulse and it cracks!'));
    yield* guide(m, light, isOver);
    m.bonusDone = lamp.parts.conditionOf('hull') > 0.5;
    m.say(
      'scientist',
      t(
        'Ánh sáng của chúng gặp ánh sáng của ta, và ta mạnh hơn. Đường vào trong đã mở.',
        'Their light met ours, and ours was stronger. The way inside is open.',
      ),
    );
    yield 4;
  },
};

/**
 * Keeps the marker on the first mirror that is off, until the light has done its work. The gold
 * brackets sit on the side that has to be shot, as seen from the ship.
 */
function* guide(m: Mission, light: LightBeam, isDone: () => boolean): Script {
  let marker: MissionMarker | null = null;
  const spot = { position: new Vector3(), radius: RIM_RADIUS };
  yield () => {
    const astray = isDone() ? null : light.astray;
    if (marker && marker.target !== astray) {
      m.unmark(marker);
      marker = null;
    }
    if (astray) {
      marker ??= m.mark(astray, 'objective');
      marker.spot = spot;
      if (astray.isEdgeOn(m.player.position)) {
        delete marker.cue;
        // On the side of the plate that is nearer to the ship.
        const toShip = m.player.position.subtract(astray.position);
        const side = Vector3.Dot(toShip, astray.face) < 0 ? -FACE_RANGE : FACE_RANGE;
        astray.face.scaleToRef(side, spot.position).addInPlace(astray.position);
        marker.label = t('Bay ra trước mặt gương', 'Fly round to the face of the mirror');
      } else {
        const left = light.notchesOff(astray);
        astray.rimToRef(m.player.position, left < 0 ? -1 : 1, spot.position);
        marker.cue = 'shoot';
        const count = String(Math.abs(left));
        marker.label = t(`Bắn mép này: còn ${count} nấc`, `Shoot this edge: ${count} to go`);
      }
    }
    return isDone();
  };
}

const ROUTE_ONE = [at(-1500, 40, 400), at(-300, -20, 60), at(1100, 60, 420), at(3300, 120, 1500)];
const ROUTE_TWO = [at(-900, 420, 1500), at(200, 330, 760), at(1250, 260, 0), at(3000, 300, -1500)];
const ROUTE_THREE = [at(1000, -190, 900), at(-250, -150, 480), at(-2600, -80, 300)];
/** Crystals under tension along the three routes. */
const TRAPS = [
  at(-1450, 70, 440),
  at(-280, 30, 110),
  at(1120, 90, 470),
  at(230, 370, 720),
  at(1230, 300, 60),
  at(1010, -160, 860),
  at(-230, -120, 520),
];

/** Metres from a resonant crystal at which a hauler is sure to be hurt, and seconds to get there. */
const TRAP = { range: RESONANCE_RADIUS * 0.8, ahead: 2, hold: 1.2 } as const;

/** Puts the gold brackets on a resonant crystal for as long as a hauler is beside it. */
function pointOutTraps(
  m: Mission,
  traps: readonly ResonantCrystal[],
  haulers: readonly Hauler[],
): void {
  const shown = new Map<ResonantCrystal, { marker: MissionMarker; until: number }>();
  const ahead = new Vector3();
  m.watch(() => {
    const { time } = m.world;
    for (const trap of traps) {
      const isReady =
        trap.isAlive &&
        haulers.some(({ isAlive, hasEscaped, position, velocity }) => {
          if (!isAlive || hasEscaped) return false;
          velocity.scaleToRef(TRAP.ahead, ahead).addInPlace(position);
          return Vector3.Distance(ahead, trap.position) < TRAP.range;
        });
      const entry = shown.get(trap);
      if (isReady) {
        const marker = entry?.marker ?? m.pointOut(trap, t('Bắn ngay!', 'Shoot now!'));
        shown.set(trap, { marker, until: time + TRAP.hold });
      } else if (entry && (time > entry.until || !trap.isAlive)) {
        m.unmark(entry.marker);
        shown.delete(trap);
      }
    }
  });
}

/** 5-4: lie in wait for a convoy between crystals that burst. */
const ambush: MissionDef = {
  id: '5-4',
  chapter: 5,
  kind: 'assault',
  title: t('Phục kích đoàn tàu', 'Ambush on the convoy'),
  briefing: t(
    'Hai đoàn tàu hàng chở thấu kính cho Prism Warden sẽ bay ngang qua đây. Nấp sau tinh thể và chờ. Khi chúng bay sát những khối cộng hưởng, bắn vỡ khối đó. Hạ ít nhất năm trên bảy tàu.',
    'Two columns of haulers with lenses for the Prism Warden will pass through here. Hide behind the crystal and wait. When they fly close to the resonant crystals, shoot those. Bring down at least five of the seven.',
  ),
  goal: t('Hạ ít nhất năm trên bảy tàu hàng', 'Bring down at least five of seven haulers'),
  threats: ['alien_hauler', 'alien_interceptor', 'alien_lancer', 'alien_drone'],
  bonus: t('Không để tàu hàng nào thoát', 'Let no hauler get away'),
  reward: 330,
  start: { position: at(-300, 0, -1700), yaw: 0 },
  stations: [{ id: 'fuel', service: 'fuel', position: at(500, -80, -2200), yaw: -0.2 }],
  clearings: [
    { position: at(-300, 0, -1700), radius: 450 },
    { position: at(-900, 60, 300), radius: 900 },
    { position: at(300, 160, 300), radius: 900 },
    { position: at(1500, 160, 200), radius: 900 },
    { position: at(2700, 120, 1100), radius: 500 },
    { position: at(2700, 280, -1100), radius: 500 },
    { position: at(-2600, 40, 500), radius: 700 },
    { position: at(-1400, 420, 2200), radius: 700 },
  ],
  terrain(world) {
    addCrystals(world, '5-4/lanes', [
      [-560, -60, -760, 170],
      [-1000, -230, 640, 150],
      [-760, 260, 60, 130],
      [420, -190, 520, 160],
      [760, 120, -240, 130],
      [-150, 210, 620, 120],
      [1650, -130, 640, 150],
      [1700, 420, 120, 130],
      [650, 480, 900, 120],
    ]);
  },
  *script(m) {
    const { world } = m;
    m.mark(m.station('fuel'), 'station', t('Trạm nhiên liệu', 'Fuel station'));
    const traps = TRAPS.map((place) => {
      const trap = new ResonantCrystal();
      trap.position.copyFrom(place);
      return world.spawn(trap);
    });
    const haulers: Hauler[] = [];
    const column = (route: readonly Vector3[], start: Vector3, count: number): Hauler[] => {
      const back = start.subtract(route[0] ?? start).normalize();
      const ships = Array.from({ length: count }, (_, i) => {
        const ship = new Hauler(route);
        m.enter(ship, start.add(back.scale(i * 190)));
        return ship;
      });
      haulers.push(...ships);
      return ships;
    };
    const escaped = (): number => haulers.filter(({ hasEscaped }) => hasEscaped).length;
    const downed = (): number =>
      haulers.filter(({ isAlive, hasEscaped }) => !isAlive && !hasEscaped).length;
    m.loseWhen(() => escaped() > 2, t('Quá nhiều tàu hàng đã thoát', 'Too many haulers got away'));

    m.holdsFire = true;
    pointOutTraps(m, traps, haulers);
    const first = column(ROUTE_ONE, at(-1950, 40, 480), 4);
    const cover = m.mark(at(-420, -20, -960), 'objective', t('Nấp ở đây', 'Hide here'));
    m.goal(
      t('Nấp và chờ', 'Hide and wait'),
      t(
        'Chờ khung vàng hiện trên khối cộng hưởng rồi hãy bắn',
        'Hold your fire until gold brackets light up on a resonant crystal',
      ),
    );
    m.say(
      'scout',
      t(
        'Chúng kia, bốn chiếc một hàng. Chờ tàu dẫn đầu bay sát khối cộng hưởng rồi hãy bắn.',
        'There they are, four in a row. Wait until the leader is close to the resonant crystal.',
      ),
      9,
    );
    const isSprung = (): boolean =>
      first.some(({ isAlarmed, isAlive }) => isAlarmed || !isAlive) ||
      traps.some(({ isAlive }) => !isAlive);
    yield isSprung;
    m.holdsFire = false;
    m.unmark(cover);
    for (const ship of first) ship.isAlarmed = true;
    m.interceptors(2, at(-1900, 220, 520));
    m.goal(
      t('Hạ đoàn tàu hàng', 'Bring down the haulers'),
      t('Năm chiếc là đủ, khối cộng hưởng giúp bạn', 'Five will do; use the resonant crystals'),
      () => Math.min(1, downed() / 5),
    );
    m.say('commander', t('Bẫy sập rồi! Đánh!', 'The trap is sprung! Go!'), 4);
    yield orAfter(m, 40, m.gone(first, 1));

    m.say(
      'scout',
      t(
        'Đoàn thứ hai! Chúng đi lối trên cao để tránh ta, có xạ thủ đi kèm.',
        'A second column! They take the high road to get around us, with a sniper.',
      ),
      7,
    );
    const second = column(ROUTE_TWO, at(-1400, 440, 2100), 3);
    for (const ship of second) ship.isAlarmed = true;
    lancer(m, at(200, 520, 1300));
    m.drones(6, at(-800, 520, 1700));
    yield () => downed() + escaped() === haulers.length || (downed() >= 5 && m.gone(second)());
    m.bonusDone = escaped() === 0;

    // The last one comes from the other side, and it is the one that matters.
    const carrier = new Hauler(ROUTE_THREE, 2.3);
    carrier.isAlarmed = true;
    carrier.scrap = 45;
    m.enter(carrier, at(2500, -140, 1350));
    m.interceptors(1, at(2500, 120, 1500));
    m.loseWhen(
      () => carrier.hasEscaped,
      t('Tàu chở thấu kính chính đã thoát', 'The lens carrier got away'),
    );
    m.mark(carrier, 'elite', t('Tàu chở thấu kính', 'Lens carrier'));
    m.goal(
      t('Hạ tàu chở thấu kính', 'Bring down the lens carrier'),
      t(
        'Vỏ dày: phá khoang hàng, dùng khối cộng hưởng',
        'Thick hull: burst its pods, use the crystals',
      ),
      () => 1 - carrier.parts.conditionOf('hull'),
    );
    m.say(
      'commander',
      t(
        'Đó mới là chiếc quan trọng nhất! Nó tới từ phía ngược lại, chở thấu kính chính của Warden.',
        'That is the one that matters! It comes from the other side, with the main lens on board.',
      ),
      7,
    );
    yield m.gone([carrier]);
    m.say(
      'trader',
      t(
        'Thấu kính vỡ khắp nơi. Tôi trả giá tốt cho từng mảnh đấy!',
        'Broken lenses everywhere. I pay well for every piece!',
      ),
    );
    yield 3.5;
  },
};

export const CHAPTER_5: readonly MissionDef[] = [maze, duel, lighthouse, ambush, WARDEN];
