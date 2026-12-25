import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { BurningGlass } from '../enemies/BurningGlass';
import { PrismLancer } from '../enemies/PrismLancer';
import { LightBeam } from '../hazards/LightBeam';
import { Storm } from '../hazards/Storm';
import type { StormCloud } from '../hazards/Storm';
import { EchoCrystal } from '../Mirror';
import { forwardToRef } from '../mathUtils';
import type { Mission } from '../Mission';
import type { PlayerShip } from '../PlayerShip';
import { ResonantCrystal, RESONANCE_RADIUS } from '../ResonantCrystal';
import { StormGate } from '../StormGate';
import type { World } from '../World';

/** Something worth doing that is neither shooting the nearest enemy nor flying to a marker. */
export interface Errand {
  /** Where to shoot at, or where to fly to. */
  place: Vector3;
  /** Metres to shoot from. Null to fly to the place itself. */
  range: number | null;
  /** Worth leaving a fight for. */
  isUrgent: boolean;
  /** Seconds after which waiting for something to happen gets boring. */
  patience?: number;
  /** Goes through the place instead of stopping there. */
  isPassing?: boolean;
}

/** What a person would see to be done here, from what is on screen. */
export function findErrand(mission: Mission): Errand | null {
  const { world, player } = mission;
  return (
    flyGate(mission, player) ??
    burstCrystal(world, player) ??
    useEcho(world, player) ??
    turnMirror(mission, world, player) ??
    drainCloud(world, player)
  );
}

/** The next gate of a course, a little beyond its middle, so that it is really flown through. */
function flyGate(mission: Mission, player: PlayerShip): Errand | null {
  const gate = mission.markers.find(({ target }) => target instanceof StormGate)?.target;
  if (!(gate instanceof StormGate)) return null;
  gate.position.subtractToRef(player.position, wanted);
  const distance = Math.max(wanted.length(), 1);
  const facing = Vector3.Dot(forwardToRef(player.flight.heading, ahead), wanted) / distance;
  if (distance < 230 && facing < 0.6) {
    // Missed it, or came at it from the side: back off for another run.
    const side = Vector3.Dot(wanted, gate.axis) > 0 ? -1 : 1;
    const start = gate.axis.scale(side * 330).addInPlace(gate.position);
    return { place: start, range: null, isUrgent: true, isPassing: true };
  }
  const place = gate.position.add(gate.velocity.scale(Math.min(distance / 150, 2)));
  if (distance < 160) place.addInPlace(wanted.scaleInPlace(120 / Math.max(distance, 1)));
  return { place, range: null, isUrgent: true, isPassing: true };
}

/** A glowing cloud over a friendly structure: fly in and take its charge before it strikes. */
function drainCloud(world: World, player: PlayerShip): Errand | null {
  let fullest: StormCloud | null = null;
  for (const hazard of world.hazards) {
    if (!(hazard instanceof Storm)) continue;
    for (const cloud of hazard.clouds) {
      if (cloud.isStriking || cloud.charge < (fullest?.charge ?? 0.42)) continue;
      const target = hazard.findTarget(world, cloud);
      if (target?.faction !== 'player' || target === player) continue;
      if (Vector3.Distance(cloud.position, player.position) > 1700) continue;
      fullest = cloud;
    }
  }
  return fullest && { place: fullest.position, range: null, isUrgent: true, isPassing: true };
}

/** A sniper far away and an echo crystal nearby: get between the two and let him shoot. */
function useEcho(world: World, player: PlayerShip): Errand | null {
  let sniper: PrismLancer | null = null;
  let nearest = 1700;
  for (const entity of world.entities) {
    if (!(entity instanceof PrismLancer)) continue;
    const gap = Vector3.Distance(entity.position, player.position);
    if (gap < 750) return null;
    if (gap >= nearest) continue;
    nearest = gap;
    sniper = entity;
  }
  if (!sniper) return null;
  for (const echo of world.entities) {
    if (!(echo instanceof EchoCrystal)) continue;
    sniper.position.subtractToRef(echo.position, wanted);
    if (wanted.length() < 700) continue;
    wanted.normalize().scaleInPlace(echo.lightRadius + 110);
    const place = wanted.add(echo.position);
    if (Vector3.Distance(place, player.position) > 450) continue;
    return { place, range: null, isUrgent: true, patience: 12 };
  }
  return null;
}

/** A crystal under tension with enemies beside it, and the ship itself out of reach. */
function burstCrystal(world: World, player: PlayerShip): Errand | null {
  let best: ResonantCrystal | null = null;
  let most = 0;
  for (const crystal of world.entities) {
    if (!(crystal instanceof ResonantCrystal)) continue;
    const gap = Vector3.Distance(crystal.position, player.position);
    if (gap < RESONANCE_RADIUS + 70 || gap > 1250) continue;
    let victims = 0;
    for (const entity of world.entities) {
      if (entity.faction !== 'alien' || entity.boundingRadius < 20) continue;
      // Shots and the warning take their time: judge by where the ship will be then.
      entity.velocity.scaleToRef(2.2, ahead).addInPlace(entity.position);
      if (Vector3.Distance(ahead, crystal.position) < RESONANCE_RADIUS * 0.8) victims++;
    }
    if (victims <= most) continue;
    most = victims;
    best = crystal;
  }
  return best && { place: best.position, range: 700, isUrgent: true };
}

/** Follows the light to the first mirror that sends it astray, and shoots the right rim of it. */
function turnMirror(mission: Mission, world: World, player: PlayerShip): Errand | null {
  const light = world.hazards.find((hazard) => hazard instanceof LightBeam);
  const mirror = light?.astray;
  if (!light || !mirror?.lightGoal) return null;
  if (!mission.markers.some(({ target }) => target === mirror)) return null;
  // While their lens burns the lighthouse, everything else can wait.
  const isUrgent = world.entities.some((entity) => entity instanceof BurningGlass);
  if (mirror.isTurning) return { place: mirror.position, range: 450, isUrgent };
  player.position.subtractToRef(mirror.position, toShip).normalize();
  const facing = Vector3.Dot(toShip, mirror.face);
  if (Math.abs(facing) < 0.4) {
    // Seen from the edge there is nothing to hit: get in front of it first.
    const front = mirror.face.scale((facing < 0 ? -1 : 1) * 420).addInPlace(mirror.position);
    return { place: front, range: null, isUrgent };
  }
  const way = light.path.legs[light.path.bouncedOff.indexOf(mirror) + 1]?.direction;
  if (!way) return null;
  mirror.lightGoal.subtractToRef(mirror.position, wanted).normalize();
  Vector3.CrossToRef(way, wanted, turn);
  const rim = mirror.rimToRef(player.position, turn.y >= 0 ? 1 : -1, new Vector3());
  return { place: rim, range: 420, isUrgent };
}

const ahead = new Vector3();
const wanted = new Vector3();
const toShip = new Vector3();
const turn = new Vector3();
