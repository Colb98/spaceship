import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { BlackBox } from '../BlackBox';
import { Turbine } from '../Derelict';
import { BurningGlass } from '../enemies/BurningGlass';
import { PrismLancer } from '../enemies/PrismLancer';
import { Revenant } from '../enemies/Revenant';
import { Grazer } from '../Grazer';
import { HeatTrace, ReactorWreck, SwarmLeech } from '../HeatTrace';
import { DOSE, Infection } from '../InfectedStation';
import type { SporeBlister } from '../InfectedStation';
import { LightBeam } from '../hazards/LightBeam';
import { Storm } from '../hazards/Storm';
import type { StormCloud } from '../hazards/Storm';
import { EchoCrystal } from '../Mirror';
import { forwardToRef, rotateToRef } from '../mathUtils';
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
  /** Goes through it as fast as the ship can. */
  isRush?: boolean;
  /** The place moves, and the ship has to stay with it. */
  velocity?: Vector3;
}

/** What a person would see to be done here, from what is on screen. */
export function findErrand(mission: Mission): Errand | null {
  const { world, player } = mission;
  return (
    flyGate(mission, player) ??
    burstCrystal(world, player) ??
    useEcho(world, player) ??
    turnMirror(mission, world, player) ??
    drainCloud(world, player) ??
    ridePulse(world) ??
    sprayGrowth(world, player) ??
    fetchBox(world, player) ??
    lightReactor(world, player) ??
    kickTurbine(world, player) ??
    denyScrap(world)
  );
}

/** The light in a vein of the Grazer: fly along with it. */
function ridePulse(world: World): Errand | null {
  // The last to come is the one the mission asks about.
  const donor = world.entities.filter((entity) => entity instanceof Grazer).at(-1);
  if (!donor || donor.isSampled) return null;
  const { place, velocity, isRunning } = donor.pulse;
  return { place, range: null, isUrgent: isRunning, velocity };
}

/** A pass with serum over the growth that is closest to bursting, or back to the lab for more. */
function sprayGrowth(world: World, player: PlayerShip): Errand | null {
  const infection = world.hazards.find((hazard) => hazard instanceof Infection);
  if (!infection) return null;
  let next: SporeBlister | null = null;
  let most = 0.12;
  for (const blister of infection.blisters) {
    const gap = Vector3.Distance(blister.position, player.position);
    const worth = blister.growth - gap / 6000;
    if (!blister.isAlive || worth <= most) continue;
    most = worth;
    next = blister;
  }
  if (!next) return null;
  if (infection.serum < DOSE) {
    const { station } = infection;
    const lab = rotateToRef(new Vector3(0, 0, 90), station.rotation, new Vector3());
    lab.addInPlace(station.dockPosition);
    return { place: lab, range: null, isUrgent: next.growth > 0.5 };
  }
  rotateToRef(next.root.up, next.host.rotation, ahead).scaleInPlace(40);
  const place = next.position.add(ahead).addInPlace(next.velocity);
  return { place, range: null, isUrgent: next.growth > 0.55, isPassing: true };
}

/** The load drifts free: fly up to it, so that the cable catches. */
function fetchBox(world: World, player: PlayerShip): Errand | null {
  const box = world.entities.find((entity) => entity instanceof BlackBox);
  if (!box || box.isHeld || box.carrier) return null;
  const isNear = Vector3.Distance(box.position, player.position) < 260;
  return { place: box.position, range: null, isUrgent: isNear, velocity: box.velocity };
}

/** Hunted by a swarm that follows heat: gives it something hotter to run after. */
function lightReactor(world: World, player: PlayerShip): Errand | null {
  if ((HeatTrace.of(world)?.hunters ?? 0) < 3) return null;
  const reactors = world.entities.filter((entity) => entity instanceof ReactorWreck);
  const isPressed = world.entities.some(
    (entity) =>
      entity instanceof SwarmLeech &&
      entity.isHunting &&
      Vector3.Distance(entity.position, player.position) < 600,
  );
  if (!isPressed || reactors.some(({ isBurning }) => isBurning)) return null;
  let nearest: ReactorWreck | null = null;
  let least = 1100;
  for (const reactor of reactors) {
    const gap = Vector3.Distance(reactor.position, player.position);
    if (gap < 230 || gap >= least) continue;
    least = gap;
    nearest = reactor;
  }
  return nearest && { place: nearest.position, range: 800, isUrgent: true, patience: 7 };
}

/** The dead wheel: a run-up on the axis of its ring, then through it at full boost. */
function kickTurbine(world: World, player: PlayerShip): Errand | null {
  const turbine = world.entities.find((entity) => entity instanceof Turbine);
  if (!turbine || turbine.isRunning || player.flight.fuel < 12) return null;
  const { position, axis } = turbine;
  player.position.subtractToRef(position, toShip);
  if (toShip.length() > 1900) return null;
  const along = Vector3.Dot(toShip, axis);
  const side = along > 0 ? 1 : -1;
  toShip.subtractInPlace(axis.scaleToRef(along, wanted));
  const aside = toShip.length();
  const far = Math.abs(along);
  const facing = -side * Vector3.Dot(forwardToRef(player.flight.heading, ahead), axis);
  const isLinedUp = aside < 14 + far * 0.42 && (far > 330 || facing > 0.6);
  if (isLinedUp) {
    // First at the middle of the ring, then straight on.
    const place = far > 170 ? position.clone() : position.add(axis.scale(-side * 300));
    return { place, range: null, isUrgent: false, isPassing: true, isRush: true };
  }
  const place = position.add(axis.scale(side * 640));
  return { place, range: null, isUrgent: false, isPassing: true };
}

/** The Revenant is on his way to a wreck: shoot it before he can wear it. */
function denyScrap(world: World): Errand | null {
  const ace = world.entities.find((entity) => entity instanceof Revenant);
  return ace?.goal?.isAlive ? { place: ace.goal.position, range: 420, isUrgent: true } : null;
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
