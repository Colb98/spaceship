import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { STEP_SECONDS } from '@/core/FixedLoop';
import { throwBoulder } from '@/gameplay/Boulder';
import type { Difficulty } from '@/gameplay/CombatDirector';
import { RiftAnchor } from '@/gameplay/enemies/RiftAnchor';
import type { Entity } from '@/gameplay/Entity';
import type { MissionDef } from '@/gameplay/Mission';
import { mouthForward } from '@/gameplay/PortalSystem';
import type { PortalMouth, PortalPlan } from '@/gameplay/PortalSystem';

import { blinkers, countPassages, heading, t } from './common';

/**
 * One stretch of the course: from where the ship comes out, `ahead` metres to the next ring in
 * a direction bent by `yaw` and `pitch`; that ring leads to `out`, facing `outYaw`.
 */
interface Stretch {
  ahead: number;
  yaw: number;
  pitch: number;
  out: readonly [number, number, number];
  outYaw: number;
  outPitch: number;
}

const START = new Vector3(0, 0, -2500);
const RADIUS = 42;

const COURSE: readonly Stretch[] = [
  { ahead: 1150, yaw: 0, pitch: 3, out: [2300, 300, -2300], outYaw: -20, outPitch: 0 },
  { ahead: 1800, yaw: -18, pitch: 6, out: [-2500, -200, -1700], outYaw: 30, outPitch: 5 },
  { ahead: 1900, yaw: 24, pitch: -8, out: [1700, 700, 3100], outYaw: 170, outPitch: -4 },
  { ahead: 1900, yaw: -26, pitch: -10, out: [-3200, 400, 1500], outYaw: 95, outPitch: 0 },
  // This one is held shut from the other side.
  { ahead: 1900, yaw: 22, pitch: 8, out: [3300, 200, 900], outYaw: -70, outPitch: 0 },
  { ahead: 1900, yaw: -20, pitch: -6, out: [-1200, 900, 3900], outYaw: 185, outPitch: -8 },
  { ahead: 2000, yaw: 20, pitch: 4, out: [2700, -500, -900], outYaw: -45, outPitch: 8 },
  { ahead: 1900, yaw: -24, pitch: 8, out: [-600, 1500, 5200], outYaw: 10, outPitch: 0 },
];
const LOCKED = 4;
/** The anchor at the end of the chain, where the web is spun. */
const NEST = new Vector3(...(COURSE.at(-1)?.out ?? [0, 0, 0])).add(heading(10).scale(850));
const SCAN_RANGE = 700;
const SCAN_SECONDS = 45;

/** Rings of the course: where to fly in and where that leads. */
const RINGS: readonly PortalPlan[] = (() => {
  const rings: PortalPlan[] = [];
  let from = START;
  let yaw = 0;
  let pitch = 0;
  for (const stretch of COURSE) {
    const course = heading(yaw + stretch.yaw, pitch + stretch.pitch);
    const out = new Vector3(...stretch.out);
    rings.push({
      kind: 'gate',
      radius: RADIUS,
      mouths: [
        { position: from.add(course.scale(stretch.ahead)), forward: course },
        { position: out, forward: heading(stretch.outYaw, stretch.outPitch) },
      ],
    });
    from = out;
    yaw = stretch.outYaw;
    pitch = stretch.outPitch;
  }
  return rings;
})();

/** Seconds allowed for a stretch: enough for a good line, not for a second attempt. */
function allowance(distance: number, difficulty: Difficulty): number {
  const factor = { easy: 1.45, normal: 1.15, hard: 0.95 }[difficulty];
  return (distance / 200 + 8) * factor;
}

/** 8-1: a chain of portals, flown to its end and back while it collapses. */
export const gates: MissionDef = {
  id: '8-1',
  chapter: 8,
  kind: 'race',
  title: t('Chuỗi cổng sụp đổ', 'The collapsing chain'),
  briefing: t(
    'Tiến sĩ Whitmore tìm ra lối đi địch dùng để băng qua Binary Rift: tám vòng cổng nối tiếp nhau, và ở cuối là một thứ đang dệt. Bay tới đó, quét nó, rồi về bằng đúng lối cũ. Mỗi vòng cổng chỉ đứng vững được ít giây.',
    'Dr Whitmore has found the road the enemy uses to cross the Binary Rift: eight rings, each leading to the next, and something at the end that weaves. Fly there, scan it, and come back the way you went. No ring holds for more than a few seconds.',
  ),
  goal: t('Bay tới cuối chuỗi cổng rồi quay về', 'Fly to the end of the chain and back'),
  threats: ['alien_blinker', 'alien_drone', 'alien_anchor'],
  bonus: t('Đồng hồ không bao giờ xuống dưới 6 giây', 'Never let the clock fall below 6 seconds'),
  reward: 330,
  start: { position: START, yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: new Vector3(-500, -120, -3000), yaw: 0.3 },
    // Beside the nest: the place to catch one's breath before the way back.
    { id: 'fuel', service: 'fuel', position: NEST.add(new Vector3(-900, -260, 250)), yaw: 1.9 },
  ],
  clearings: [
    { position: START, radius: 450 },
    { position: NEST, radius: 900 },
    ...RINGS.flatMap(({ mouths }) =>
      mouths.map(({ position }) => ({ position: position.clone(), radius: 260 })),
    ),
  ],
  *script(m) {
    const { world, player } = m;
    const passages = countPassages(m);
    yield 0.5;
    const portals = RINGS.map((plan) => world.portals.open(world, plan));
    // Only the ring to come is alight; the others wait in the dark.
    for (const portal of portals.slice(1)) portal.isShut = true;
    const nest = world.spawn(
      new RiftAnchor({ toughness: 5000, isOpen: false }).settle(NEST, Vector3.Up()),
    );

    let passed = 0;
    const total = portals.length * 2;
    const flyGoal = (vi: string, en: string): void => {
      m.goal(t('Bay theo chuỗi cổng', 'Fly the chain'), t(vi, en), () => passed / total);
    };
    m.say(
      'scientist',
      t(
        'Bay vào vòng nào thì ra ở đầu kia, vẫn nguyên hướng và tốc độ. Qua vòng đầu là đồng hồ bắt đầu chạy.',
        'Whatever flies into a ring comes out of its twin, with the same speed. The clock starts with the first one.',
      ),
      9,
    );
    m.bonusDone = true;
    flyGoal('Giữ đà: vòng cổng giữ nguyên tốc độ', 'Keep your speed: the rings carry it over');
    m.loseWhen(
      () => m.deadline !== null && world.time > m.deadline,
      t('Chuỗi cổng đã sụp', 'The chain has collapsed'),
    );
    const startClock = (distance: number): void => {
      // A good stretch leaves a little for the next one.
      const saved = m.deadline === null ? 0 : Math.min(5, (m.deadline - world.time) * 0.5);
      m.deadline = world.time + saved + allowance(distance, m.difficulty);
    };

    /** Waits for the player to fly into `ring`, while the clock runs. */
    const passing = (portalId: number, count: number, each: () => void) => (): boolean => {
      const left = m.deadline === null ? Infinity : m.deadline - world.time;
      if (left < 6) m.bonusFailed = true;
      each();
      return passages(portalId) >= count;
    };

    for (const [index, portal] of portals.entries()) {
      const [ring] = portal.mouths;
      const marker = m.mark(
        ring.position,
        'objective',
        t(`Vòng ${String(index + 1)}`, `Ring ${String(index + 1)}`),
        'fly',
      );
      if (index === LOCKED) {
        // Somebody holds the door, and as long as they do, the chain holds as well.
        m.deadline = null;
        delete marker.order;
        const guards = blinkers(m, 3, ring.position.add(new Vector3(0, 60, -250)));
        m.say(
          'scout',
          t(
            'Blinker! Chúng đang khoá vòng cổng này. Để ý vệt sáng: đó là chỗ chúng sắp hiện ra.',
            'Blinkers! They are holding this ring shut. Watch for the glow: that is where they will appear.',
          ),
          8,
        );
        m.goal(
          t('Hạ ba Blinker', 'Destroy three Blinkers'),
          t('Chuỗi cổng ngừng sụp khi chúng còn giữ cửa', 'The chain holds as long as they do'),
          m.share(guards),
        );
        yield m.gone(guards);
        flyGoal('Cửa đã mở, bay vào vòng cổng', 'The door is open: go through the ring');
        marker.order = 'fly';
      }
      portal.isShut = false;
      yield passing(portal.id, 1, () => undefined);
      passed++;
      m.unmark(marker);
      portal.isShut = true;
      const next = COURSE[index + 1];
      if (next) startClock(next.ahead);
    }

    // The end of the chain: nothing collapses here, but nobody is alone either.
    m.deadline = null;
    const node = m.mark(nest, 'objective', t('Tổ dệt: ở lại gần', 'The nest: stay close'));
    let scanned = 0;
    m.goal(
      t('Quét tổ dệt', 'Scan the nest'),
      t('Ở lại gần nó cho tới khi quét xong', 'Stay close to it until the scan is done'),
      () => scanned / SCAN_SECONDS,
    );
    m.say(
      'scientist',
      t(
        'Đây rồi. Nó dệt không gian như dệt vải! Ở lại gần để tôi quét, và chúng sẽ không thích đâu.',
        'There it is. It weaves space like cloth! Stay close while I scan it. They will not like that.',
      ),
      8,
    );
    const defenders: Entity[] = [
      ...blinkers(m, 2, NEST.add(new Vector3(0, 200, 300))),
      ...m.drones(7, NEST.add(new Vector3(400, 0, 500))),
    ];
    let clock = world.time;
    let hasHelp = false;
    yield () => {
      if (m.distanceTo(NEST) < SCAN_RANGE) scanned += world.time - clock;
      clock = world.time;
      if (!hasHelp && scanned > SCAN_SECONDS * 0.55) {
        hasHelp = true;
        defenders.push(...blinkers(m, 2, m.around(-450, 0, 100)));
        m.say(
          'scout',
          t(
            'Thêm hai con sau lưng bạn! Quét được hơn nửa rồi.',
            'Two more behind you! The scan is past half.',
          ),
          5,
        );
      }
      return scanned >= SCAN_SECONDS && m.gone(defenders, 3)();
    };
    m.unmark(node);

    m.deadline = null;
    // The turn: the same rings again, backwards, torn loose and spitting rocks.
    m.say(
      'alien',
      t('Ngươi nhìn vào lưới. Lưới nhìn thấy ngươi.', 'You looked at the web. The web saw you.'),
      5,
    );
    yield 3;
    m.say(
      'engineer',
      t(
        'Chúng sẽ cho sập cả chuỗi ngay khi bạn quay lại vòng đầu. Tiếp nhiên liệu trước đi, trạm ở ngay bên cạnh.',
        'They will bring the whole chain down once you enter it again. Refuel first, the station is right here.',
      ),
      8,
    );
    flyGoal(
      'Về lại bằng lối cũ. Thấy vệt đỏ thì lách ra, rồi hãy vào',
      'Back the way you came. Dodge the red line, then slip in',
    );
    const swinging = portals
      .filter((_, index) => index % 2 === 1)
      .map(({ mouths: [, ring] }) => ({
        ring,
        middle: ring.position.clone(),
        side: Vector3.Cross(Vector3.UpReadOnly, mouthForward(ring)).normalize(),
        angle: 0,
      }));
    /** Ring that a rock is about to come out of: it hangs still, so that the warning holds. */
    let held: PortalMouth | null = null;
    let heldUntil = 0;
    const swing = (): void => {
      for (const each of swinging) {
        if (each.ring === held && world.time < heldUntil) continue;
        each.angle += STEP_SECONDS * 0.7;
        each.ring.position
          .copyFrom(each.middle)
          .addInPlace(each.side.scale(Math.sin(each.angle) * 110))
          .addInPlaceFromFloats(0, Math.sin(each.angle * 0.8) * 60, 0);
      }
    };
    // Backwards the stretches are entered at their ends.
    const wayBack = portals.map((portal, index) => ({
      portal,
      distance: COURSE[index + 1]?.ahead ?? 1300,
    }));
    for (const [index, { portal, distance }] of wayBack.reverse().entries()) {
      const [far, ring] = portal.mouths;
      portal.isShut = false;
      // As on the way out, the first ring starts it: there is time to refuel at the nest.
      if (index > 0) startClock(distance);
      const marker = m.mark(ring.position, 'objective', t('Lối về', 'Way back'), 'fly');
      let hasThrown = false;
      yield passing(portal.id, 2, () => {
        swing();
        if (hasThrown || Vector3.Distance(player.position, ring.position) > 1050) return;
        hasThrown = true;
        held = ring;
        heldUntil = world.time + 2.8;
        // Thrown into the far end, so it comes out here, straight at whoever wants to get in.
        const forward = mouthForward(far);
        throwBoulder(world, {
          from: far.position.subtract(forward.scale(260)),
          direction: forward,
          length: 260 + 1300,
          radius: 14,
          speed: 400,
          damage: 50,
          warning: 1.5,
        });
      });
      passed++;
      m.unmark(marker);
      world.portals.close(world, portal);
    }
    m.concludeGoals();
    m.say(
      'scientist',
      t(
        'Tôi có cả tấm bản đồ rồi. Giờ thì đường của chúng cũng là đường của ta.',
        'I have the whole map. From now on their road is ours as well.',
      ),
    );
    yield 4;
  },
};
