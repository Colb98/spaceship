import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { PilotCommand } from '@/contracts/command';

import { TRENCH } from '../enemies/Bastion';
import type { Bastion } from '../enemies/Bastion';
import { clamp, forwardToRef, rightToRef } from '../mathUtils';
import type { PlayerShip } from '../PlayerShip';
import type { World } from '../World';
import { findGap } from './pathing';

/** Comfortable height over the floor: above the reactors, below the bridges. */
const HEIGHT = 54;
/** Beyond these heights it puts its height right before anything else. */
const LOWEST = 34;
const HIGHEST = 80;
/** Far enough from a reactor to be clear of its vent, near enough to hit it. */
const STAND_OFF = 290;

/**
 * Flies the trench of the Bastion like a person who has understood it: in at one end or from
 * above, along the middle, hover in front of the open reactor, and slip sideways through the
 * gaps of the laser walls. Writes the course into `wanted`. Returns true inside the trench,
 * where the usual ways to dodge would end in a wall.
 */
export function flyTrench(
  world: World,
  player: PlayerShip,
  boss: Bastion,
  command: PilotCommand,
  wanted: Vector3,
): boolean {
  const here = boss.toLocal(player.position);
  const reactor = boss.openReactor;
  if (!boss.isInTrench(player.position, 12)) {
    enter(player, boss, here, command, wanted);
    return false;
  }
  const goalZ = reactor ? boss.toLocal(reactor.position).z : TRENCH.halfLength * 2;
  const gap = goalZ - here.z;
  const distance = Math.abs(gap);
  const course = forwardToRef(player.flight.heading, new Vector3());
  const along = boss.toLocal(player.position.add(course)).z - here.z;
  const throttle = player.flight.throttle;
  const setPace = (pace: number): void => {
    command.throttle = Math.abs(throttle - pace) < 0.05 ? 0 : throttle > pace ? -1 : 1;
  };

  // Sideways first: out of the bars that are about to burn, and off the walls.
  let sideGoal = 0;
  const frame = { rotation: boss.rotation, middle: boss.toWorld(MIDDLE) };
  const lookAhead = 60 + player.velocity.length() * 1.2;
  if (findGap(world, player.position, frame, 52, 34, lookAhead, gapPoint)) {
    sideGoal = boss.toLocal(gapPoint).x;
  }
  for (const { shape } of world.telegraphs.active) {
    if (shape.kind !== 'beam' || shape.radius < 15) continue;
    // Half of the trench is about to burn: over to the other side.
    const axis = boss.toLocal(shape.origin);
    if (Math.abs(axis.x) < TRENCH.halfWidth && Math.abs(here.x - axis.x) < 40) {
      sideGoal = -Math.sign(axis.x) * 36;
    }
  }
  const right = rightToRef(player.flight.heading, new Vector3());
  const rightLocal = boss.toLocal(player.position.add(right)).x - here.x;
  const shift = (sideGoal - here.x) * Math.sign(rightLocal || 1);
  command.strafe = clamp(shift / 9, -1, 1);
  // A dodge carries far: only where the trench is wide enough for it.
  const room = TRENCH.halfWidth - here.x * Math.sign(sideGoal - here.x);
  const needsJump = Math.abs(shift) > 45 && room > 85 && player.flight.dodgeCooldown <= 0;
  command.dodge = needsJump && Math.abs(rightLocal) > 0.8;

  if (reactor && distance > 130) {
    reactor.position.subtractToRef(player.position, wanted);
    forwardToRef(player.flight.aim, course);
    const angle = Math.acos(clamp(Vector3.Dot(course, wanted) / wanted.length(), -1, 1));
    command.firePrimary = angle < 0.03 + 12 / distance && distance < 900 && !player.isOverheated;
    command.fireSecondary = angle < 0.05 && distance < 600;
    setPace(distance > 560 ? 0.7 : distance > STAND_OFF + 130 ? 0.3 : 0);
    // Too low or too high: put that right on the way, while there is still some way to go.
    const isOff = here.y < LOWEST || here.y > HIGHEST;
    if (distance > STAND_OFF + 130 || isOff) {
      const ahead = here.z + Math.sign(gap) * (isOff ? 80 : 160);
      boss.toWorld(new Vector3(sideGoal, HEIGHT, ahead)).subtractToRef(player.position, wanted);
      if (isOff) setPace(0.35);
    }
    return true;
  }
  // Over the reactor, or out at the end.
  const ahead = here.z + Math.sign(along || 1) * 170;
  boss.toWorld(new Vector3(sideGoal, 58, ahead)).subtractToRef(player.position, wanted);
  setPace(0.5);
  return true;
}

/** To the near end of the trench, or down into it from above. */
function enter(
  player: PlayerShip,
  boss: Bastion,
  here: Vector3,
  command: PilotCommand,
  wanted: Vector3,
): void {
  const end = -TRENCH.halfLength;
  const isLinedUp = Math.abs(here.x) < 42 && Math.abs(here.y - HEIGHT) < 26;
  const goal = new Vector3(0, HEIGHT, end - 330);
  if (here.z < end && isLinedUp) goal.z = here.z + 260;
  else if (here.z > end - 60) {
    // Beside or above the fortress: over the edge and down between the bridges.
    const isAbove = here.y > TRENCH.height + 10 && Math.abs(here.x) < 75;
    if (isAbove) goal.set(0, HEIGHT, clamp(here.z + 120, -400, 400));
    else goal.set(0, TRENCH.height + 130, clamp(here.z, -420, 420));
  }
  boss.toWorld(goal).subtractToRef(player.position, wanted);
  const distance = wanted.length();
  command.throttle = distance > 260 ? 1 : player.flight.throttle > 0.6 ? -1 : 0;
  command.boost = distance > 900 && player.flight.fuel > 25;
}

const MIDDLE = new Vector3(0, TRENCH.height / 2, 0);
const gapPoint = new Vector3();
