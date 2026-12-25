import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { threatOf } from '@/chapters/threat';
import type { Difficulty } from '@/gameplay/CombatDirector';
import { Mission } from '@/gameplay/Mission';
import type { MissionDef } from '@/gameplay/Mission';
import { PlayerShip } from '@/gameplay/PlayerShip';
import type { PlayerLoadout } from '@/gameplay/PlayerShip';
import { World } from '@/gameplay/World';
import { generateSystem } from '@/world/gen/generateSystem';
import { populateWorld } from '@/world/gen/populateWorld';
import { systemSpec } from '@/world/gen/systems';
import type { SystemDescription } from '@/world/gen/types';

export interface MissionWorld {
  description: SystemDescription;
  world: World;
  mission: Mission;
  player: PlayerShip;
}

/**
 * Builds the simulation of a mission: the star system of its chapter around the places the
 * mission needs. The game and the autoplay tests use the same function.
 */
export function createMissionWorld(
  def: MissionDef,
  loadout: PlayerLoadout,
  difficulty: Difficulty,
  seed = def.id,
  threat = threatOf(def.id),
): MissionWorld {
  const description = missionSystem(def);
  const world = new World(seed, difficulty);
  world.threat = threat;
  populateWorld(world, description);
  const player = world.spawnPlayer(new PlayerShip(loadout));
  const mission = new Mission(def, world, player);
  return { description, world, mission, player };
}

/** The star system of a mission, always the same one. */
export function missionSystem(def: MissionDef): SystemDescription {
  return generateSystem(systemSpec(def.chapter), def.id, {
    start: {
      position: def.start.position,
      forward: facing(def.start.yaw),
    },
    stations: def.stations.map(({ id, service, position, yaw }) => ({
      id,
      kind: service,
      position,
      forward: facing(yaw),
    })),
    clearings: def.clearings,
  });
}

function facing(yaw: number): Vector3 {
  const rotation = Quaternion.RotationAxis(Vector3.UpReadOnly, yaw);
  return new Vector3(0, 0, 1).applyRotationQuaternionInPlace(rotation);
}
