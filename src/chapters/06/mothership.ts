import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { spawnDrones } from '@/gameplay/enemies/Drone';
import { Leech } from '@/gameplay/enemies/Leech';
import { WreckPassage } from '@/gameplay/hazards/WreckPassage';
import type { Mission, MissionDef } from '@/gameplay/Mission';
import { createPassagePlace } from '@/gameplay/Passage';
import type { Script } from '@/gameplay/Script';
import type { World } from '@/gameplay/World';
import { toWorld } from '@/world/gen/places/place';
import type { Placement } from '@/world/gen/places/place';
import { generateMothership } from '@/world/gen/places/wreckMothership';

import { startPulsar } from './pulsar';
import { t } from './text';

const START = new Vector3(0, 60, -2250);
const SEED = '6-1';
const CONCORD: Placement = {
  position: new Vector3(0, 0, 250),
  rotation: Quaternion.RotationYawPitchRoll(0.16, -0.03, 0),
};
const PLAN = generateMothership(SEED);
/** Metres between two points of the path that generation makes. */
const PATH_STEP = 15;
/** Section with the open hangar door, and the share of it that is still passable. */
const BROKEN = 3;
const JAM_SHARE = 0.78;
/** Metres in front of the ship at which the marker of the way floats. */
const LEAD = 120;
const READ_RANGE = 82;
/** Height above the axis of the section at which the command tower ends. */
const TOWER_TOP = 182;
/** On top of the tower nobody has to hover between walls: a wide circle will do. */
const TOWER_READ_RANGE = 130;
const READ_SECONDS = 10;

const bow = toWorld(CONCORD, PLAN.path[0] ?? Vector3.Zero());
const second = toWorld(CONCORD, PLAN.path[1] ?? Vector3.Zero());
const BEFORE = bow.add(bow.subtract(second).normalize().scale(240));
/** Something to hide behind on the way there. */
const COVER = [
  { position: new Vector3(-420, 160, -1250), radius: 120 },
  { position: new Vector3(330, -60, -900), radius: 105 },
];

/** The tunnel is jammed behind the hangar door: out through it, along the hull, and in again. */
function detour(wreck: WreckPassage): Vector3[] {
  const counts = PLAN.sections.map(({ length }) => Math.round(length / PATH_STEP) + 1);
  const start = counts.slice(0, BROKEN).reduce((sum, count) => sum + count, 0);
  const path = PLAN.path.map((point) => toWorld(CONCORD, point));
  const { inside, middle, outside } = wreck.doorOf(BROKEN);
  const upTo = path.findIndex(
    (point, i) => i > start && Vector3.Distance(point, inside) < PATH_STEP,
  );
  const side = outside.subtract(inside).normalize().scale(195);
  const gap = Vector3.Center(wreck.inSection(BROKEN, 1), wreck.inSection(BROKEN + 1, 0));
  return [
    ...path.slice(0, upTo),
    inside,
    middle,
    outside,
    wreck.inSection(BROKEN, 0.85).add(side),
    gap.add(side.scale(0.98)),
    gap,
    ...path.slice(start + (counts[BROKEN] ?? 0)),
  ];
}

function leeches(m: Mission, place: Vector3, count: number): Leech[] {
  return Array.from({ length: count }, (_, i) => {
    const leech = new Leech();
    leech.position.copyFrom(place).addInPlaceFromFloats(((i % 3) - 1) * 9, ((i % 2) - 0.5) * 12, 0);
    return m.world.spawn(leech);
  });
}

function jam(world: World, place: Vector3): void {
  world.obstacles.add({
    id: world.takeId(),
    position: place,
    rotation: Quaternion.RotationYawPitchRoll(0.7, 0.4, 1.1),
    radius: 47,
    shapes: null,
    surface: 'metal',
    variant: 3,
    toughness: Infinity,
  });
}

/** 6-1: through the spine of a dead ship, from shadow to shadow. */
export const mothership: MissionDef = {
  id: '6-1',
  chapter: 6,
  kind: 'recon',
  title: t('Xuyên qua tàu mẹ', 'Through the Concord'),
  briefing: t(
    'Tàu mẹ Concord của loài người chết ở đây một trăm năm trước. Bay dọc sống lưng nó và đọc những nhật ký còn sót lại. Sao neutron quét tia phóng xạ đều đặn như hải đăng: chỗ nào nắng lọt vào, tia cũng lọt vào. Hãy nấp trong bóng của vỏ tàu.',
    'The human mothership Concord died here a hundred years ago. Fly along her spine and read the logs that are left. The neutron star sweeps its radiation around like a lighthouse: where its light falls in, the beam does too. Keep to the shadow of the hull.',
  ),
  goal: t('Đọc bốn nhật ký và ra khỏi xác tàu', 'Read four logs and get out of the wreck'),
  threats: ['alien_leech', 'alien_drone', 'alien_interceptor'],
  extras: ['prop_recorder'],
  bonus: t('Không bị tia quét trúng lần nào', 'Never get caught by the beam'),
  reward: 290,
  start: { position: START, yaw: 0 },
  stations: [{ id: 'repair', service: 'repair', position: new Vector3(900, 40, -2350), yaw: -0.3 }],
  clearings: [
    { position: START, radius: 420 },
    { position: CONCORD.position, radius: PLAN.radius + 60 },
    ...COVER.map(({ position, radius }) => ({ position, radius: radius + 40 })),
  ],
  landmarks: COVER.map((entry) => ({ ...entry, surface: 'metal' })),
  terrain(world) {
    const wreck = WreckPassage.place(world, SEED, CONCORD);
    jam(world, wreck.inSection(BROKEN, JAM_SHARE));
    wreck.reroute(detour(wreck));
  },
  *script(m) {
    const { world } = m;
    const wreck = WreckPassage.of(world);
    const beam = startPulsar(m, { first: 17, period: 19 });
    m.bonusDone = true;
    m.watch(() => {
      if (beam.hits > 0) m.bonusFailed = true;
    });
    const door = m.mark(BEFORE, 'objective', t('Mũi tàu Concord', 'Bow of the Concord'));
    m.goal(
      t('Tới mũi tàu Concord', 'Reach the bow of the Concord'),
      t('Nấp mỗi khi tia sáng quét qua', 'Hide whenever the beam comes round'),
    );
    yield 1;
    m.say(
      'commander',
      t(
        'Bà tôi từng phục vụ trên tàu Concord. Vào đó nhẹ tay thôi.',
        'My grandmother served on the Concord. Be gentle in there.',
      ),
      6,
    );
    const guards = m.drones(6, BEFORE.add(new Vector3(300, 160, 150)));
    yield m.gone(guards, 1);
    yield () => m.distanceTo(BEFORE) < 220 || wreck.isPlayerInside;
    m.unmark(door);

    const way = bow.clone();
    let reached = 40;
    /** Metres of the way that were flown, for whoever finishes it before the fight is over. */
    let farthest = 0;
    m.watch(() => {
      const { isPlayerInside, player, passage } = wreck;
      // Whoever leaves the way finds it again where it was left.
      if (isPlayerInside) reached = player.along + LEAD;
      if (isPlayerInside) farthest = Math.max(farthest, player.along);
      passage.pointToRef(reached, way);
    });
    const progress = (): number =>
      wreck.isPlayerInside ? wreck.player.along / wreck.passage.length : 0;
    let read = 0;
    /** A recorder on the wall of the tunnel. Reading it means to stay there, beam or not. */
    const readLog = function* (place: Vector3, range = READ_RANGE): Script {
      const box = m.prop('prop_recorder', place, 4, 0.3);
      const marker = m.mark(box, 'objective', t('Nhật ký: ở lại gần', 'Log: stay close'));
      let copied = 0;
      m.goal(
        t(`Đọc nhật ký ${String(read + 1)} trên 4`, `Read log ${String(read + 1)} of 4`),
        t(
          'Ở lại gần nó vài giây, trong bóng của vỏ tàu',
          'Stay close for a few seconds, in the shadow',
        ),
        () => copied / READ_SECONDS,
      );
      while (copied < READ_SECONDS) {
        yield 0.1;
        const isNear = m.distanceTo(place) < range;
        copied = Math.max(0, copied + (isNear ? 0.1 : -0.05));
      }
      m.unmark(marker);
      read++;
      world.events.emit('pickupCollected', {
        pickupId: box.id,
        kind: 'core',
        amount: 0,
        position: place.clone(),
      });
    };

    const entry = m.mark(way, 'objective', t('Lối vào', 'Way in'));
    yield () => wreck.isPlayerInside;
    m.unmark(entry);
    spawnDrones(world, 5, wreck.inSection(0, 0.8));
    yield readLog(wreck.inSection(0, 0.72, 24, -14));
    m.say(
      'scientist',
      t(
        '"Ngày 3: chúng không đánh để thắng. Chúng thu gom." Thu gom cái gì cơ chứ?',
        '"Day 3: they do not fight to win. They collect." Collect what, I wonder?',
      ),
      7,
    );
    const lead = m.mark(way, 'objective', t('Lối đi', 'Way through'));
    yield () => wreck.player.along > 260;
    m.unmark(lead);
    leeches(m, wreck.inSection(1, 0.95), 3);
    m.say(
      'scout',
      t(
        'Leech! Chúng bám vỏ tàu và hút nhiên liệu. Né bằng {dodge} thì chúng văng ra, nhưng coi chừng vách. Không đủ chỗ thì dùng EMP!',
        'Leeches! They cling to the hull and drink your fuel. A dodge with {dodge} flings them off, but mind the walls. No room? Use the EMP!',
      ),
      7,
    );
    yield readLog(wreck.inSection(1, 0.62, -25, 12));
    m.say(
      'scientist',
      t(
        '"Ngày 9: mười hai phi công mất tích. Sáng nay một người bay về, và bắn vào chúng tôi."',
        '"Day 9: twelve pilots missing. This morning one of them came back, and opened fire on us."',
      ),
      8,
    );
    spawnDrones(world, 5, wreck.inSection(2, 0.8));
    leeches(m, wreck.inSection(2, 0.9), 2);
    yield readLog(wreck.inSection(2, 0.55, 10, 26));
    m.say(
      'alien',
      t(
        'Các ngươi đọc to tên người chết. Họ nghe thấy đấy. Ta cũng vậy.',
        'You read the dead aloud. They can hear you. So can I.',
      ),
      7,
    );

    // The turn: the way ahead is blocked, and the only other one leads out into the light.
    const lead2 = m.mark(way, 'objective', t('Lối đi', 'Way through'));
    m.goal(
      t('Tìm đường ra khỏi xác tàu', 'Find a way out of the wreck'),
      t('Bám theo dấu dẫn đường', 'Follow the marker'),
      progress,
    );
    const { inside } = wreck.doorOf(BROKEN);
    yield () => m.distanceTo(inside) < 170;
    m.say(
      'engineer',
      t(
        'Cả khối động cơ sập xuống chắn ngang đường hầm rồi! Ra bằng cửa hangar bên hông, bay dọc vỏ tàu tới chỗ gãy kế tiếp.',
        'A whole engine block came down across the tunnel! Leave by the hangar door in the side and fly along the hull to the next break.',
      ),
      8,
    );
    const { outside } = wreck.doorOf(BROKEN);
    yield () => m.distanceTo(outside) < 90;
    const away = outside.subtract(inside).normalize();
    const ambush = [
      ...m.interceptors(2, outside.add(away.scale(750))),
      ...m.drones(6, outside.add(away.scale(600)).add(new Vector3(0, 260, 0))),
    ];
    m.say(
      'scout',
      t(
        'Tiêm kích! Chúng đợi sẵn ngoài này. Để tia sao neutron làm việc giúp bạn: chúng cũng cháy như ai.',
        'Fighters! They were waiting out here. Let the star help you: the beam burns them just as well.',
      ),
      7,
    );
    m.goal(
      t('Phá vòng vây ngoài vỏ tàu', 'Break the ambush outside the hull'),
      t(
        'Dùng xác tàu làm lá chắn khi tia quét qua',
        'Use the wreck as a shield when the beam comes',
      ),
      m.share(ambush),
    );
    yield m.gone(ambush);
    m.unmark(lead2);
    m.say(
      'scientist',
      t(
        'Còn nhật ký của thuyền trưởng, trên nóc tháp chỉ huy. Ở đó không có gì che, nên hãy đọc giữa hai lần tia quét.',
        "One more: the captain's own log, on top of the command tower. There is no cover up there, so read it between two passes of the beam.",
      ),
      8,
    );
    yield readLog(wreck.inSection(BROKEN, 0.62, 0, TOWER_TOP), TOWER_READ_RANGE);
    m.say(
      'scientist',
      t(
        '"Ngày cuối. Người quay về tên là Ronan Vale, phi công giỏi nhất của ta. Thứ trong buồng lái không phải là cậu ấy."',
        '"Last day. The one who came back is Ronan Vale, our best pilot. What sits in his cockpit is not him."',
      ),
      9,
    );
    const last = wreck.inSection(BROKEN + 1, 0.25);
    const lastAlong = wreck.passage.locate(last, createPassagePlace()).along;
    // Whoever strayed through the stern during the fight comes back in for the end.
    reached = lastAlong - LEAD / 2;
    farthest = 0;
    m.mark(way, 'objective', t('Lối đi', 'Way through'));
    m.goal(
      t('Vào lại qua chỗ gãy', 'Back in through the break'),
      t('Đoạn cuối dẫn ra phía động cơ', 'The last section leads out past the engines'),
      progress,
    );
    yield () => farthest > lastAlong;
    leeches(m, wreck.inSection(BROKEN, 0.92), 4);
    leeches(m, wreck.inSection(BROKEN + 1, 0.85), 3);
    m.say(
      'engineer',
      t(
        'Cả ổ Leech vừa thức dậy! Đừng dừng lại, cứ lao ra phía đuôi!',
        'You woke the whole nest! Do not stop, straight out past the engines!',
      ),
      6,
    );
    yield () => farthest > wreck.passage.length - 45;
    m.concludeGoals();
    beam.isActive = false;
    m.say(
      'commander',
      t(
        'Bạn ra rồi. Ronan Vale... Bà tôi kể về anh ta suốt. Bà luôn nói anh ta sẽ quay về.',
        'You are out. Ronan Vale... My grandmother told stories about him. She always said he would come back.',
      ),
      7,
    );
    yield 5.5;
  },
};
