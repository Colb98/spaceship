import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Drone, DroneSwarm } from '@/gameplay/enemies/Drone';
import { Minelayer } from '@/gameplay/enemies/Minelayer';
import { NerveKnot } from '@/gameplay/enemies/NerveKnot';
import { SporeMine } from '@/gameplay/enemies/SporeNest';
import { LivingBody } from '@/gameplay/hazards/LivingBody';
import { SporeField } from '@/gameplay/hazards/SporeField';
import type { Mission, MissionDef } from '@/gameplay/Mission';
import type { Script } from '@/gameplay/Script';
import { generateLivingTunnel } from '@/world/gen/places/livingTunnel';
import { toWorld } from '@/world/gen/places/place';
import type { Placement } from '@/world/gen/places/place';

import { t } from './text';

const START = new Vector3(0, 40, -2150);
const SEED = '4-4';
/** The giant lies across the way, its mouth towards the start point. */
const BODY: Placement = {
  position: new Vector3(0, 0, 150),
  rotation: Quaternion.RotationYawPitchRoll(0.18, -0.03, 0),
};
const PLAN = generateLivingTunnel(SEED);
const mouth = PLAN.rings[0];
const vent = PLAN.rings[PLAN.rings.length - 1];
if (!mouth || !vent) throw new Error('The body has no ends');
const forward = (way: Vector3, metres: number): Vector3 =>
  way.applyRotationQuaternion(BODY.rotation).scaleInPlace(metres);
const MOUTH = toWorld(BODY, mouth.center);
const BEFORE = MOUTH.add(forward(mouth.tangent, -260));
const VENT = toWorld(BODY, vent.center);
const BEYOND = VENT.add(forward(vent.tangent, 700));
/** Metres in front of the ship at which the marker of the way floats. */
const LEAD = 130;
/** A shy knot comes out only while the body breathes out this fast. */
const BREATHES_OUT = 9;

/** Parasites that live in a room of the body: a small flock, spawned clear of the walls. */
function parasites(m: Mission, body: LivingBody, along: number, count: number): void {
  const swarm = new DroneSwarm();
  for (let i = 0; i < count; i++) {
    const drone = new Drone(swarm);
    body.passage.pointToRef(along + (i - count / 2) * 9, drone.position);
    drone.position.addInPlaceFromFloats(((i % 3) - 1) * 13, ((i % 2) - 0.5) * 18, 0);
    m.world.spawn(drone);
  }
}

/** 4-4: in at one end of a giant and out at the other. */
export const tunnel: MissionDef = {
  id: '4-4',
  chapter: 4,
  kind: 'race',
  title: t('Đường hầm trong thân sinh vật', 'Through the giant'),
  briefing: t(
    'Mycelion trốn sau một bức màn bào tử, và chỉ một sinh vật khổng lồ bơi qua được bức màn ấy. Bay vào miệng nó, ra ở đầu kia. Các van cơ đóng mở theo nhịp: thấy quả cầu đỏ thì chờ. Van nào co cứng thì bắn các nút thần kinh trên vách.',
    'Mycelion hides behind a curtain of spores that only one giant swims through. Fly in at its mouth and out at the other end. Its valves open and shut in a rhythm: when you see a red sphere, wait. If a valve cramps, shoot the nerve knots on the wall.',
  ),
  goal: t('Bay xuyên qua sinh vật', 'Fly through the giant'),
  threats: ['alien_drone', 'alien_interceptor', 'alien_minelayer', 'alien_mine', 'nerve_knot'],
  bonus: t('Không bị van nào kẹp trúng', 'Never get caught by a valve'),
  reward: 280,
  start: { position: START, yaw: 0 },
  stations: [{ id: 'repair', service: 'repair', position: new Vector3(850, 60, -2300), yaw: -0.3 }],
  clearings: [
    { position: START, radius: 420 },
    { position: BODY.position, radius: PLAN.radius },
    { position: BEYOND, radius: 500 },
  ],
  terrain(world) {
    const body = LivingBody.grow(world, SEED, BODY);
    // These two are cramped until their knots are cut.
    body.cramp(1, 0);
    body.cramp(3, 0);
  },
  *script(m) {
    const { world, player } = m;
    const body = LivingBody.of(world);
    const [first, second, third, fourth] = body.gates.map(({ along }) => along);
    if (!first || !second || !third || !fourth) throw new Error('The body needs four valves');
    m.bonusDone = true;
    m.watch(() => {
      if (body.crushes > 0) m.bonusFailed = true;
    });
    const isPast = (along: number) => (): boolean =>
      body.isPlayerInside && body.player.along > along;

    yield 1;
    const mouthMark = m.mark(BEFORE, 'objective', t('Miệng', 'Mouth'));
    m.goal(
      t('Tới miệng sinh vật', 'Reach the mouth of the giant'),
      t('Dọn lính canh trước cửa', 'Clear the guards at the door'),
    );
    m.say(
      'scientist',
      t(
        'Nó già hơn mọi con tàu của ta. Vào nhẹ nhàng thôi, và làm ơn đừng nói với nó là bạn ở trong đó.',
        'It is older than any ship we ever built. Go in gently, and please do not let it know you are there.',
      ),
      8,
    );
    const guards = [
      ...m.squad(2, () => new Minelayer(), BEFORE.add(new Vector3(300, 160, 100))),
      ...m.drones(6, BEFORE.add(new Vector3(-450, 220, 300))),
      ...m.interceptors(1, BEFORE.add(new Vector3(100, 300, 500))),
    ];
    yield m.gone(guards, 1);
    yield () => m.distanceTo(BEFORE) < 230 || body.isPlayerInside;
    m.unmark(mouthMark);

    // Floats ahead of the ship along the middle line, so the way is never in doubt.
    const way = MOUTH.clone();
    let isInTransit = true;
    m.watch(() => {
      if (!isInTransit) return;
      body.passage.pointToRef(body.isPlayerInside ? body.player.along + LEAD : 60, way);
    });
    const wayMark = m.mark(way, 'objective', t('Lối đi', 'Way through'));
    const progress = (): number =>
      body.isPlayerInside ? body.player.along / body.passage.length : 0;
    m.goal(
      t('Bay vào trong', 'Fly inside'),
      t(
        'Quả cầu đỏ: van sắp khép. Chờ nó mở lại',
        'Red sphere: the valve shuts. Wait until it opens',
      ),
      progress,
    );
    // First room: nothing but the rhythm, and whoever lives here.
    yield isPast(first - 200);
    parasites(m, body, first - 60, 5);
    yield isPast(first + 25);

    // Second room: the valve ahead is cramped.
    const cut = function* (gate: number, end: number, knots: readonly NerveKnot[]): Script {
      const marks = knots.map((knot) => m.mark(knot, 'elite', t('Nút thần kinh', 'Nerve knot')));
      yield m.gone(knots);
      for (const mark of marks) m.unmark(mark);
      body.release(gate, world.time);
      m.goal(
        t('Van đã giãn ra', 'The valve lets go'),
        t('Đi tiếp, đúng nhịp của nó', 'Go on, and keep to its rhythm'),
        progress,
      );
      yield isPast(end);
    };
    const knot = (
      along: number,
      angle: number,
      toughness: number,
      isBare?: () => boolean,
    ): NerveKnot => {
      const { position, normal } = body.onWall(along, angle, 5);
      return world.spawn(new NerveKnot(position, normal, toughness, isBare));
    };
    /** Every cut hurts, and something in the walls comes to see who did it. */
    const callForEach = (knots: readonly NerveKnot[], along: number, count: number): void => {
      let calls = 0;
      m.watch(() => {
        const cuts = knots.filter(({ isAlive }) => !isAlive).length;
        if (cuts <= calls || cuts === knots.length) return;
        calls = cuts;
        parasites(m, body, along, count);
      });
    };

    m.say(
      'scientist',
      t(
        'Van phía trước co cứng lại vì bạn. Tìm ba nút thần kinh trên vách và cắt chúng, nó sẽ giãn ra.',
        'The valve ahead has cramped up because of you. Find three nerve knots on the wall and cut them, and it will relax.',
      ),
      8,
    );
    const bold = [
      knot(second - 175, 0.6, 330),
      knot(second - 120, 2.7, 330),
      knot(second - 70, 4.6, 330),
    ];
    callForEach(bold, second - 60, 4);
    m.goal(
      t('Van bị co cứng: cắt các nút thần kinh', 'The valve is cramped: cut the nerve knots'),
      t('Các nút phát sáng trên vách, trước van', 'They glow on the wall in front of the valve'),
      m.share(bold),
    );
    yield cut(1, second + 25, bold);

    // Third room: it starts to breathe, and mines hang in the spores that drift there.
    body.breathing = { period: 9, strength: 48 };
    m.say(
      'engineer',
      t(
        'Có gió ở trong đó! Nó đang thở. Hít vào thì bạn bị kéo lùi, thở ra thì được đẩy tới.',
        'There is wind in there! It is breathing. It drags you back when it breathes in, and carries you on when it breathes out.',
      ),
      8,
    );
    const field = SporeField.of(world);
    const mines: SporeMine[] = [];
    for (const share of [0.3, 0.55, 0.8]) {
      const position = body.passage.pointToRef(second + (third - second) * share, new Vector3());
      field.add({ position, radius: 40, density: 0.9, regrowth: 0.03, resistance: 2 });
      for (const [x, y] of [
        [-14, 6],
        [12, -9],
      ] as const) {
        mines.push(world.spawn(new SporeMine(position.add(new Vector3(x, y, 0)))));
      }
    }
    m.goal(
      t('Bay theo hơi thở của nó', 'Ride its breath'),
      t('Nổ mìn từ xa để thổi bay bào tử', 'Set off the mines from afar to blow the spores away'),
      progress,
    );
    yield () => m.gone(mines, 3)() || isPast(third - 90)();
    parasites(m, body, third - 90, 5);
    yield isPast(third + 25);

    // Fourth room: shy knots that only come out while it breathes out.
    const breathesOut = (): boolean => body.wind > BREATHES_OUT;
    m.say(
      'scientist',
      t(
        'Lại một van co cứng. Các nút ở đây nhút nhát: chúng chỉ ló ra khi sinh vật thở ra.',
        'Another cramp. The knots here are shy: they only come out while the giant breathes out.',
      ),
      8,
    );
    const shy = [
      knot(fourth - 170, 5.4, 330, breathesOut),
      knot(fourth - 130, 2.2, 330, breathesOut),
      knot(fourth - 95, 3.9, 330, breathesOut),
      knot(fourth - 70, 0.7, 330, breathesOut),
    ];
    callForEach(shy, fourth - 50, 3);
    m.goal(
      t('Cắt bốn nút nhút nhát', 'Cut the four shy knots'),
      t('Chúng ló ra khi gió đẩy tàu tới trước', 'They come out while the wind pushes you on'),
      m.share(shy),
    );
    const marks = shy.map((entry) => m.mark(entry, 'elite', t('Nút thần kinh', 'Nerve knot')));
    yield m.gone(shy);
    for (const mark of marks) m.unmark(mark);

    // The turn: now it knows.
    m.say(
      'scientist',
      t(
        'Ôi không. Nó đang hít một hơi thật sâu... Nó sắp HO! Bay ngược gió, đừng để bị kéo vào van phía sau!',
        'Oh no. That is a very deep breath... It is going to COUGH! Fly against the wind, do not let it drag you into the valve behind!',
      ),
      7,
    );
    m.goal(
      t('Trụ lại trước cơn gió ngược', 'Hold against the wind'),
      t('Van phía sau đã khép chặt', 'The valve behind you is shut'),
    );
    body.breathing = null;
    body.cramp(2, world.time);
    body.startCough(6.5, -98);
    yield 6.5;
    m.goal(
      t('Nó HO!', 'It COUGHS!'),
      t('Giữ tàu ở giữa dòng', 'Keep to the middle of the stream'),
      progress,
    );
    // Its own guests are dashed against the walls.
    for (const guest of [...world.entities]) if (guest instanceof Drone) world.destroy(guest);
    body.release(3, world.time, { period: 4.4, closing: 1, shut: 0.35, opening: 0.7 });
    body.startCough(14, 185);
    yield () => !body.isPlayerInside;
    isInTransit = false;
    m.unmark(wayMark);
    // Thrown far out into the light.
    player.velocity.addInPlace(forward(vent.tangent, 260));
    world.events.emit('blast', { position: VENT.clone(), radius: 120, damage: 'corrosive' });
    m.say(
      'scout',
      t(
        'Nó vừa HẮT bạn ra ngoài! Tôi thề là không cười đâu. Coi chừng, có kẻ chờ sẵn!',
        'It SNEEZED you out! I swear I am not laughing. Watch out, someone is waiting for you!',
      ),
      7,
    );
    yield 1.5;
    const pickets = [
      ...m.interceptors(2, BEYOND.add(new Vector3(-300, 160, 700))),
      ...m.drones(5, BEYOND.add(new Vector3(0, -200, 600))),
      ...m.squad(1, () => new Minelayer(), BEYOND.add(new Vector3(400, 60, 900))),
    ];
    m.goal(
      t('Phá chốt gác của Mycelion', "Break Mycelion's picket"),
      t('Bạn đã ở phía bên kia bức màn', 'You are on the far side of the curtain'),
      m.share(pickets),
    );
    yield m.gone(pickets);
    m.concludeGoals();
    m.say(
      'scout',
      t(
        'Yên rồi... Khoan. Cái bóng phía trước không phải tiểu hành tinh. Nó đang THỞ.',
        'All quiet... Wait. That shadow ahead is no asteroid. It is BREATHING.',
      ),
      7,
    );
    yield 5.5;
  },
};
