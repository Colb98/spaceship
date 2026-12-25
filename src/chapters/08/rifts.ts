import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { announceBeam } from '@/gameplay/enemies/attacks';
import { RiftAnchor } from '@/gameplay/enemies/RiftAnchor';
import type { Entity } from '@/gameplay/Entity';
import { TurningGravity } from '@/gameplay/hazards/TurningGravity';
import { lookRotationToRef } from '@/gameplay/mathUtils';
import type { Mission, MissionDef } from '@/gameplay/Mission';
import { aimMouth, carryPointToRef, mouthForward } from '@/gameplay/PortalSystem';
import type { Portal } from '@/gameplay/PortalSystem';
import type { Script } from '@/gameplay/Script';
import { ShieldDome } from '@/gameplay/ShieldDome';

import { heading, t } from './common';

const START = new Vector3(0, 0, -2300);

/** The first rift: its heart beats far away, behind a shield. */
const HUNGRY = { position: new Vector3(-500, 80, -600), forward: heading(-10) };
const HEART = new Vector3(-3400, 900, 3600);
const HEART_FACE = heading(140);

/** The second: three claws tear it open, and it swallows what comes near. */
const TORN = { position: new Vector3(1500, -100, 500), forward: heading(75) };
const DEN = { position: new Vector3(3900, 300, 3300), forward: heading(200) };

/** The third: tied at both ends. */
const TIED_HERE = { position: new Vector3(-100, 300, 2300), forward: heading(-15) };
const TIED_THERE = { position: new Vector3(-3300, -300, -1500), forward: heading(-100) };
/** Seconds between the first and the second knot. */
const KNOT_SECONDS = { easy: 26, normal: 20, hard: 16 } as const;

const isFighter = (entity: Entity): boolean =>
  entity.faction === 'alien' && !(entity instanceof RiftAnchor);

/** Sends ships out of a rift: they start at its far end and fly through. */
function arrive(portal: Portal, ships: readonly Entity[]): void {
  const [, far] = portal.mouths;
  const back = mouthForward(far).scale(-1);
  for (const [i, ship] of ships.entries()) {
    const start = far.position.subtract(back.scale(260 + i * 70));
    ship.teleport(start.addInPlaceFromFloats((i % 2) * 24 - 12, (i % 3) * 14 - 14, 0));
    lookRotationToRef(back, Vector3.UpReadOnly, ship.rotation);
    ship.velocity.copyFrom(back).scaleInPlace(230);
  }
}

/** Shoots into the mouth so that the shots reach the heart behind its shield. */
function* feedTheHungry(m: Mission): Script {
  const { world, player } = m;
  const heart = world.spawn(
    new RiftAnchor({ toughness: 7000 }).settle(HEART, Vector3.Up(), HEART_FACE),
  );
  const dome = new ShieldDome(heart.id, heart.orb, 230);
  world.domes.push(dome);
  const portal = world.portals.open(world, {
    kind: 'rift',
    radius: 40,
    mouths: [HUNGRY, { position: heart.orb.subtract(HEART_FACE.scale(170)), forward: HEART_FACE }],
  });
  portal.focus = heart.orb;
  const [mouth, far] = portal.mouths;
  const marker = m.mark(mouth.position, 'objective', t('Bắn vào đây', 'Shoot in here'), 'shoot');
  m.goal(
    t('Khe nứt thứ nhất: cho nó ăn đạn', 'First rift: feed it'),
    t(
      'Bắn vào khe nứt, đạn sẽ ra ngay trước tim nó',
      'Shoot into it: the shots come out at its heart',
    ),
    () => 1 - heart.parts.conditionOf('core'),
  );
  let isHalfFed = false;
  let nextSpit = world.time + 6;
  yield () => {
    if (!heart.isAlive) return true;
    // It turns towards whoever feeds it, so there is no wrong side to shoot from.
    aimMouth(mouth, mouth.position.subtract(player.position));
    if (!isHalfFed && heart.parts.conditionOf('core') < 0.55) {
      isHalfFed = true;
      m.drones(7, m.around(-700, 300, 120));
      m.say(
        'scout',
        t(
          'Drone sau lưng! Chúng không cho ta bắn tiếp.',
          'Drones behind you! They want us to stop.',
        ),
      );
    }
    if (world.time < nextSpit || !player.isAlive) return false;
    nextSpit = world.time + 7.5 * world.director.pause;
    if (m.distanceTo(mouth.position) > 1100) return false;
    // The heart looks back through the same hole and sees the ship there.
    const image = carryPointToRef(mouth, far, player.position, new Vector3());
    announceBeam(
      world,
      { owner: heart, damage: 48, kind: 'rift', warning: 1.6 },
      {
        kind: 'beam',
        origin: heart.orb.clone(),
        direction: image.subtract(heart.orb).normalize(),
        length: 170 + 1400,
        radius: 9,
      },
      { lockBefore: 0.6 },
    );
    return false;
  };
  world.domes.splice(world.domes.indexOf(dome), 1);
  m.unmark(marker);
  world.portals.close(world, portal);
}

/** Destroys the claws around the rim while the rift pulls and spits out fighters. */
function* cutTheTorn(m: Mission): Script {
  const { world } = m;
  const portal = world.portals.open(world, { kind: 'rift', radius: 45, mouths: [TORN, DEN] });
  const [mouth] = portal.mouths;
  const forward = mouthForward(mouth);
  const right = Vector3.Cross(Vector3.UpReadOnly, forward).normalize();
  const claws = [90, 210, 330].map((degrees) => {
    const angle = (degrees * Math.PI) / 180;
    const out = right.scale(Math.cos(angle)).addInPlaceFromFloats(0, Math.sin(angle), 0);
    // Rooted outside, with the orb towards the opening.
    const claw = new RiftAnchor({ toughness: 700, volleyEvery: 4 });
    return world.spawn(claw.settle(mouth.position.add(out.scale(130)), out.scale(-1), forward));
  });
  const gravity = new TurningGravity(mouth.position, 1000);
  gravity.turnTo(world, Vector3.Down(), 62, { warning: 3, seconds: 4, well: mouth.position });
  world.hazards.push(gravity);
  const markers = claws.map((claw) => m.mark(claw, 'elite', t('Vuốt', 'Claw')));
  m.goal(
    t('Khe nứt thứ hai: cắt bỏ vuốt', 'Second rift: cut the claws'),
    t(
      'Ba vuốt đang kéo nó rách ra. Đừng để nó nuốt',
      'Three claws tear it open. Do not let it swallow you',
    ),
    m.share(claws),
  );
  let called = 0;
  yield () => {
    const down = claws.filter((claw) => !claw.isAlive).length;
    const isQuiet = world.entities.filter(isFighter).length <= 2;
    if (called <= down && called < 3 && isQuiet) {
      called++;
      const ships = [...m.interceptors(1, DEN.position), ...m.drones(4, DEN.position)];
      arrive(portal, ships);
    }
    for (const marker of markers) {
      const isNext = marker.target === claws.find((claw) => claw.isAlive);
      const isFree = world.entities.filter(isFighter).length < 4;
      if (isNext && isFree) marker.order = 'shoot';
      else delete marker.order;
    }
    return down === claws.length;
  };
  for (const marker of markers) m.unmark(marker);
  gravity.isActive = false;
  world.portals.close(world, portal);
}

/** Two knots, one at each end: the second has to follow the first before that grows back. */
function* untieTheLast(m: Mission): Script {
  const { world } = m;
  const portal = world.portals.open(world, {
    kind: 'rift',
    radius: 45,
    mouths: [TIED_HERE, TIED_THERE],
  });
  const places = portal.mouths.map((mouth, i) =>
    // Beside the opening, on the side ships come out of.
    mouth.position
      .add(mouthForward(mouth).scale(i === 0 ? -120 : 260))
      .addInPlaceFromFloats(0, i === 0 ? -150 : 110, 0),
  );
  const tie = (index: number, toughness: number): RiftAnchor => {
    const knot = new RiftAnchor({ toughness, volleyEvery: 3 });
    const place = places[index] ?? Vector3.Zero();
    return world.spawn(knot.settle(place, Vector3.Up()));
  };
  const seconds = KNOT_SECONDS[m.difficulty];
  let knots = [tie(0, 900), tie(1, 900)];
  m.goal(
    t('Khe nứt thứ ba: hai đầu cùng lúc', 'Third rift: both ends at once'),
    t(
      `Phá nút ở đầu này, bay xuyên qua, phá nút đầu kia trong ${String(seconds)} giây`,
      `Break the knot on this side, fly through, break the other within ${String(seconds)} s`,
    ),
    () => knots.filter((knot) => !knot.isAlive).length / 2,
  );
  m.say(
    'scientist',
    t(
      'Nó bị buộc ở cả hai đầu. Cắt một nút thì nút ấy mọc lại, trừ khi nút kia đứt theo. Khe nứt chính là lối tắt.',
      'It is tied at both ends. Cut one knot and it grows back, unless the other follows. The rift itself is your short cut.',
    ),
    10,
  );
  const guards = [
    ...m.drones(6, TIED_HERE.position.add(new Vector3(0, 200, 300))),
    ...m.interceptors(1, TIED_THERE.position.add(new Vector3(0, 300, 200))),
  ];
  yield m.gone(guards, 5);
  while (knots.some((knot) => knot.isAlive)) {
    const markers = knots.map((knot) =>
      m.mark(knot, 'elite', t('Nút buộc', 'Knot'), knot === knots[0] ? 'shoot' : undefined),
    );
    yield () => knots.some((knot) => !knot.isAlive);
    const deadline = world.time + seconds;
    m.deadline = deadline;
    for (const marker of markers) marker.order = 'shoot';
    for (const marker of markers.filter(({ target }) => !(target as Entity).isAlive)) {
      m.unmark(marker);
    }
    m.say(
      'engineer',
      t('Một nút đứt! Bay xuyên qua, nhanh!', 'One is cut! Through the rift, quick!'),
      4,
    );
    yield () => knots.every((knot) => !knot.isAlive) || world.time > deadline;
    m.deadline = null;
    for (const marker of markers) m.unmark(marker);
    if (knots.every((knot) => !knot.isAlive)) break;
    m.say('scientist', t('Nút kia mọc lại rồi. Thử lại!', 'It has grown back. Try again!'), 5);
    // Weaker each time: a near miss should not cost the whole way again.
    knots = knots.map((knot, i) => (knot.isAlive ? knot : tie(i, 550)));
  }
  world.portals.close(world, portal);
}

/** 8-3: three rifts, and each has to be closed in a way of its own. */
export const rifts: MissionDef = {
  id: '8-3',
  chapter: 8,
  kind: 'sabotage',
  title: t('Khâu lại vết nứt', 'Stitching space'),
  briefing: t(
    'Ba khe nứt đang đổ quân địch vào vùng này. Không cái nào giống cái nào: một cái cần nuốt đủ đạn, một cái bị ba vuốt kéo rách, một cái buộc ở cả hai đầu. Đóng cả ba.',
    'Three rifts pour enemies into this place, and no two are alike: one has to swallow enough fire, one is torn open by three claws, one is tied at both ends. Close them all.',
  ),
  goal: t('Đóng ba khe nứt', 'Close three rifts'),
  threats: ['alien_anchor', 'alien_interceptor', 'alien_drone'],
  bonus: t('Đóng cả ba trong vòng 6 phút', 'Close all three within six minutes'),
  reward: 240,
  start: { position: START, yaw: 0 },
  stations: [
    { id: 'repair', service: 'repair', position: new Vector3(900, 150, -2400), yaw: -0.3 },
    { id: 'fuel', service: 'fuel', position: new Vector3(-1500, -200, -2200), yaw: 0.5 },
  ],
  clearings: [
    { position: START, radius: 420 },
    { position: HUNGRY.position, radius: 1000 },
    { position: HEART, radius: 450 },
    { position: TORN.position, radius: 900 },
    { position: DEN.position, radius: 700 },
    { position: TIED_HERE.position, radius: 800 },
    { position: TIED_THERE.position, radius: 800 },
  ],
  *script(m) {
    const { world } = m;
    m.mark(m.station('repair'), 'station', t('Trạm sửa chữa', 'Repair station'));
    m.mark(m.station('fuel'), 'station', t('Trạm nhiên liệu', 'Fuel station'));
    m.say(
      'scientist',
      t(
        'Tim của khe nứt đầu nằm sau một tấm khiên ở rất xa. Nhưng miệng nó thì ở ngay đây. Bắn thẳng vào!',
        'The heart of the first rift lies far away behind a shield. But its mouth is right here. Shoot straight in!',
      ),
      9,
    );
    yield 2;
    yield* feedTheHungry(m);
    m.say('alien', t('Các ngươi khâu. Ta lại xé.', 'You stitch. I tear.'));
    yield 3;
    yield* cutTheTorn(m);
    m.say('commander', t('Hai cái đã đóng. Còn một.', 'Two closed. One to go.'), 4);
    yield 3;
    yield* untieTheLast(m);
    m.bonusDone = world.time < 360;
    m.concludeGoals();
    m.say(
      'scientist',
      t(
        'Cả ba đã liền lại. Thứ đã xé chúng thì vẫn còn ngoài kia, và nó đang dệt.',
        'All three have healed. What tore them is still out there, and it is weaving.',
      ),
    );
    yield 4;
  },
};
