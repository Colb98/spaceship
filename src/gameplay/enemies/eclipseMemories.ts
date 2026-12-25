import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Entity } from '../Entity';
import { forwardToRef, lookRotationToRef, rightToRef, rotateToRef, upToRef } from '../mathUtils';
import type { Script } from '../Script';
import type { World } from '../World';
import { announceBeam, predict } from './attacks';
import { spawnDrones } from './Drone';
import { Echo, endAtRock } from './Echo';
import type { Eclipse } from './Eclipse';

/**
 * What Eclipse remembers of the nine machines she sent out before. Each attack has the shape,
 * the size and the warning that the player has learnt from the original, and the old answer
 * still works. They come back in the order of the campaign, three in each phase.
 */
export interface Memory {
  /** Kind of the machine it belonged to. */
  of: string;
  recall: (world: World, eclipse: Eclipse) => Script;
}

/** The fan of beams that lands from one side to the other, and a swarm behind it. */
function* broodmother(world: World, eclipse: Eclipse): Script {
  const prey = world.player;
  if (!prey?.isAlive) return;
  const origin = eclipse.muzzle.clone();
  const middle = predict(prey, 1.2).subtractInPlace(origin).normalize();
  const side = world.rng.chance(0.5) ? 1 : -1;
  const axis = upToRef(eclipse.heading, new Vector3());
  for (let i = -3; i <= 3; i++) {
    const turn = Quaternion.RotationAxis(axis, side * i * 0.13);
    announceBeam(
      world,
      { owner: eclipse, damage: 55, kind: 'laser', warning: 1.4 },
      {
        kind: 'beam',
        origin: origin.clone(),
        direction: rotateToRef(middle, turn, new Vector3()),
        length: 3200,
        radius: 11,
      },
      { seconds: 0.3 },
    );
    yield 0.17;
  }
  if (eclipse.escorts < 4) eclipse.addEscorts(spawnDrones(world, 6, eclipse.toWorld(BAY)));
  yield 1.6;
}

/** The serpent charges down its corridor, twice. A large rock still stops it. */
function* leviathan(world: World, eclipse: Eclipse): Script {
  for (let i = 0; i < 2; i++) {
    const prey = world.player;
    if (!prey?.isAlive) return;
    const from = lurk(world, eclipse, prey, 820, i === 0 ? 0.8 : -0.8);
    const echo = new Echo('boss_leviathan', 46, 9);
    const shape = {
      kind: 'corridor' as const,
      origin: from,
      direction: prey.position.subtract(from).normalize(),
      length: 1800,
      radius: 27,
    };
    echo.pose(from, shape.direction);
    world.spawn(echo);
    const delay = world.director.warningTime(2.2);
    const aim = (): void => {
      predict(prey, 0.4).subtractToRef(shape.origin, shape.direction).normalize();
      const distance = Vector3.Distance(prey.position, shape.origin);
      endAtRock(world, shape, Math.min(1800, distance + 750));
      echo.pose(shape.origin, shape.direction);
    };
    aim();
    world.telegraphs.warn(world, {
      ownerId: eclipse.id,
      shape,
      delay,
      lockBefore: 0.55,
      onTrack: aim,
      onLand: () => {
        echo.rush(shape, 640, 66);
        // The corridor stays red for as long as the charge lasts.
        world.telegraphs.warn(world, {
          ownerId: eclipse.id,
          shape,
          delay: Math.max(1, shape.length / 640),
          onLand: () => undefined,
        });
      },
    });
    yield delay + 1.6;
  }
}

/** The magnet drags the ship in while the hammer rises; then it comes down. */
function* forgeTitan(world: World, eclipse: Eclipse): Script {
  const prey = world.player;
  if (!prey?.isAlive) return;
  const inwards = eclipse.position.subtract(prey.position).normalize();
  const center = prey.position.add(inwards.scale(300)).addInPlace(prey.velocity.scale(0.8));
  const shape = { kind: 'sphere' as const, center, radius: 165 };
  const delay = world.director.warningTime(2.8);
  const echo = new Echo('boss_forge_titan', 195, delay + 1);
  // It stands so that its hammer hangs over the red ball.
  echo.pose(center.add(new Vector3(-112, 18, 74)), new Vector3(0, 0, -1));
  world.spawn(echo);
  eclipse.magnet = center;
  world.telegraphs.warn(world, {
    ownerId: eclipse.id,
    shape,
    delay,
    onLand: () => {
      eclipse.magnet = null;
      world.strike(shape, 74, 'kinetic', eclipse.faction, eclipse.id);
      world.events.emit('blast', { position: center.clone(), radius: 165, damage: 'kinetic' });
    },
  });
  yield delay + 0.6;
  eclipse.magnet = null;
}

/** Arms that lash across the course, first two that cross and then one that follows. */
function* mycelion(world: World, eclipse: Eclipse): Script {
  const spin = world.rng.range(0, Math.PI * 2);
  for (let i = 0; i < 4; i++) {
    const prey = world.player;
    if (!prey?.isAlive) return;
    const goal = predict(prey, 1.1 + (i % 2) * 0.35);
    const angle = spin + i * 2.4;
    const root = goal.add(
      new Vector3(Math.cos(angle) * 400, Math.sin(angle * 1.7) * 220, Math.sin(angle) * 400),
    );
    const direction = goal.subtract(root).normalize();
    const shape = { kind: 'corridor', origin: root, direction, length: 640, radius: 26 } as const;
    world.telegraphs.warn(world, {
      ownerId: eclipse.id,
      shape,
      delay: world.director.warningTime(1.35),
      onLand: () => {
        world.strike(shape, 50, 'kinetic', eclipse.faction, eclipse.id);
        for (const share of [0.45, 0.72, 1]) {
          const position = root.add(direction.scale(shape.length * share));
          world.events.emit('blast', { position, radius: 20, damage: 'kinetic' });
        }
      },
    });
    yield i % 2 === 0 ? 0.42 : 1.1;
  }
  yield 1;
}

const CAGE = [
  { bars: 10, reach: 135, radius: 9 },
  { bars: 7, reach: 78, radius: 9 },
  { bars: 1, reach: 0, radius: 32 },
] as const;

/** Bars of light around the way ahead: out through a gap, after the first flash. */
function* prismWarden(world: World, eclipse: Eclipse): Script {
  const prey = world.player;
  if (!prey?.isAlive) return;
  const middle = predict(prey, 1.5);
  const along = prey.velocity.lengthSquared() > 100 ? prey.velocity.normalizeToNew() : Vector3.Up();
  const attitude = lookRotationToRef(along, Vector3.UpReadOnly, new Quaternion());
  let turn = world.rng.range(0, Math.PI);
  for (const { bars, reach, radius } of CAGE) {
    turn += Math.PI / bars;
    for (let i = 0; i < bars; i++) {
      const angle = turn + (i / bars) * Math.PI * 2;
      const offset = new Vector3(Math.cos(angle) * reach, Math.sin(angle) * reach, -700);
      announceBeam(
        world,
        { owner: eclipse, damage: 46, kind: 'laser', warning: 1.7 },
        {
          kind: 'beam',
          origin: rotateToRef(offset, attitude, offset).addInPlace(middle),
          direction: along.clone(),
          length: 1400,
          radius,
        },
      );
    }
    yield 0.8;
  }
  yield 1.7;
}

/** He slashes past with his wings, out of one side and then out of the other. */
function* revenant(world: World, eclipse: Eclipse): Script {
  for (let i = 0; i < 3; i++) {
    const prey = world.player;
    if (!prey?.isAlive) return;
    const from = lurk(world, eclipse, prey, 430, i % 2 === 0 ? 1.4 : -1.4);
    const echo = new Echo('boss_revenant', 19, 6);
    const shape = {
      kind: 'corridor' as const,
      origin: from,
      direction: prey.position.subtract(from).normalize(),
      length: 950,
      radius: 19,
    };
    const aim = (): void => {
      predict(prey, 0.55).subtractToRef(shape.origin, shape.direction).normalize();
      echo.pose(shape.origin, shape.direction);
    };
    aim();
    world.spawn(echo);
    const delay = world.director.warningTime(1.5);
    world.telegraphs.warn(world, {
      ownerId: eclipse.id,
      shape,
      delay,
      lockBefore: 0.75,
      onTrack: aim,
      onLand: () => {
        // The harm is done along the corridor; the echo only shows it.
        world.strike(shape, 44, 'kinetic', eclipse.faction, eclipse.id);
        echo.rush(shape, 1000, 0);
      },
    });
    yield delay + 0.5;
  }
}

/** Two lights on both sides with an arc between them, and the arc sweeps down. */
function* tempestTwins(world: World, eclipse: Eclipse): Script {
  const prey = world.player;
  if (!prey?.isAlive) return;
  const across = rightToRef(prey.flight.heading, new Vector3());
  const above = upToRef(prey.flight.heading, new Vector3());
  const ahead = forwardToRef(prey.flight.heading, new Vector3());
  if (world.rng.chance(0.5)) above.scaleInPlace(-1);
  const twins = (['boss_tempest_gale', 'boss_tempest_surge'] as const).map((kind) =>
    world.spawn(new Echo(kind, 98, 7)),
  );
  const isGone = (): boolean => !prey.isAlive;
  for (let i = 0; i < 4; i++) {
    if (isGone()) return;
    const middle = predict(prey, 1.2).addInPlace(above.scale(260 - i * 130));
    const [from, to] = [middle.add(across.scale(430)), middle.subtract(across.scale(430))];
    twins[0]?.pose(from, ahead);
    twins[1]?.pose(to, ahead);
    announceBeam(
      world,
      { owner: eclipse, damage: 48, kind: 'electric', warning: 1.5 },
      {
        kind: 'beam',
        origin: from,
        direction: to.subtract(from).normalize(),
        length: 860,
        radius: 15,
      },
      { seconds: 0.4 },
    );
    yield 0.8;
  }
  yield 1.5;
  for (const twin of twins) twin.fade();
}

/** A thread that comes out behind the ship, and a way back that leads to her own heart. */
function* riftweaver(world: World, eclipse: Eclipse): Script {
  const prey = world.player;
  if (!prey?.isAlive) return;
  const delay = world.director.warningTime(2);
  const behind = forwardToRef(prey.rotation, new Vector3()).scaleInPlace(-1);
  behind.y += world.rng.range(-0.35, 0.35);
  const place = predict(prey, 0.8).addInPlace(behind.normalize().scaleInPlace(330));
  const thread = eclipse.openThread(world, place, delay);
  announceBeam(
    world,
    { owner: eclipse, damage: 58, kind: 'rift', warning: 2 },
    {
      kind: 'beam',
      origin: eclipse.core.clone(),
      direction: thread.way.clone(),
      length: thread.gap + 1500,
      radius: 9,
    },
    {
      lockBefore: 0.6,
      seconds: 0.45,
      track: (shape) => {
        eclipse.aimThread(world, prey);
        shape.origin.copyFrom(eclipse.core);
        shape.direction.copyFrom(thread.way);
      },
    },
  );
  yield delay + 5;
}

/** Walls of light across the way, one upright and one lying, each with a gap. */
function* bastion(world: World, eclipse: Eclipse): Script {
  const prey = world.player;
  if (!prey?.isAlive) return;
  const heading = prey.flight.heading.clone();
  const [across, above] = [rightToRef(heading, new Vector3()), upToRef(heading, new Vector3())];
  const gapSize = world.director.difficulty === 'hard' ? 1 : 2;
  const isGone = (): boolean => !prey.isAlive;
  for (let wall = 0; wall < 2; wall++) {
    if (isGone()) return;
    const warning = 1.6 + wall * 0.2;
    const middle = predict(prey, world.director.warningTime(warning));
    const [row, bar] = wall === 0 ? [across, above] : [above, across];
    // Never through the very place the ship is flying to, but not far from it either.
    const gap = 4 + world.rng.pick([-3, -2, 2, 3] as const);
    for (let i = 0; i < WALL_BARS; i++) {
      if (i >= gap && i < gap + gapSize) continue;
      const origin = middle.add(row.scale((i - (WALL_BARS - 1) / 2) * 26));
      announceBeam(
        world,
        { owner: eclipse, damage: 44, kind: 'laser', warning },
        {
          kind: 'beam',
          origin: origin.subtract(bar.scale(130)),
          direction: bar.clone(),
          length: 260,
          radius: 9,
        },
        { seconds: 0.6 },
      );
    }
    yield 1;
  }
  yield 1.4;
}

export const MEMORIES: readonly Memory[] = [
  { of: 'boss_broodmother', recall: broodmother },
  { of: 'boss_leviathan', recall: leviathan },
  { of: 'boss_forge_titan', recall: forgeTitan },
  { of: 'boss_mycelion', recall: mycelion },
  { of: 'boss_prism_warden', recall: prismWarden },
  { of: 'boss_revenant', recall: revenant },
  { of: 'boss_tempest_gale', recall: tempestTwins },
  { of: 'boss_riftweaver', recall: riftweaver },
  { of: 'boss_bastion', recall: bastion },
];

/** Place from which an echo strikes: beside the line between her and the ship, in the open. */
function lurk(
  world: World,
  eclipse: Eclipse,
  prey: Entity,
  distance: number,
  angle: number,
): Vector3 {
  const way = eclipse.position.subtract(prey.position);
  way.y *= 0.3;
  way.normalize();
  const turn = Quaternion.RotationAxis(Vector3.UpReadOnly, angle);
  const from = rotateToRef(way, turn, way).scaleInPlace(distance).addInPlace(prey.position);
  from.y += world.rng.range(-120, 120);
  for (const rock of world.obstacles.near(from, 60)) {
    const reach = rock.radius + 60;
    const away = from.subtract(rock.position);
    if (away.length() < reach) {
      from.copyFrom(rock.position).addInPlace(away.normalize().scaleInPlace(reach));
    }
  }
  return from;
}

const BAY = new Vector3(0, -250, 40);
const WALL_BARS = 9;
