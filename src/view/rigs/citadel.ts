import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { REACTOR_IDS } from '@/gameplay/enemies/Bastion';
import type { Bastion } from '@/gameplay/enemies/Bastion';
import { PROJECTOR_IDS } from '@/gameplay/enemies/Cruiser';
import type { Cruiser } from '@/gameplay/enemies/Cruiser';
import type { GunTower } from '@/gameplay/enemies/GunTower';
import type { RadarDish } from '@/gameplay/enemies/RadarDish';
import type { ShieldProjector } from '@/gameplay/enemies/ShieldProjector';
import type { SiegeGun } from '@/gameplay/enemies/SiegeGun';
import { clamp, unrotateToRef } from '@/gameplay/mathUtils';
import type { World } from '@/gameplay/World';

import type { ModelInstance } from '../ModelLibrary';
import { pose, warm, works } from './pose';

/** `direction` in the space of the model: the base turns, and what it carries also rises. */
function point(
  model: ModelInstance,
  direction: Vector3,
  base: string,
  carried: readonly string[],
  half: number,
  dt: number,
  roll = 0,
): void {
  const yaw = Math.atan2(direction.x, direction.z);
  const pitch = -Math.asin(clamp(direction.y / Math.max(direction.length(), 1e-6), -1, 1));
  pose(model, base, yaw, 0, 0, half, dt);
  for (const id of carried) pose(model, id, yaw, pitch, roll, half, dt);
}

export function aimTower(tower: GunTower, model: ModelInstance, dt: number): void {
  point(model, tower.barrels, 'house', ['barrels'], 0.02, dt);
  for (const id of ['hull', 'house', 'barrels']) {
    warm(model, id, tower.isAwake && tower.stunned <= 0 ? 1 : 0.12, dt);
  }
}

export function loadSiegeGun(gun: SiegeGun, model: ModelInstance, dt: number): void {
  const isOpen = gun.isLoading;
  pose(model, 'shutter_r', 0, 0, isOpen ? -1.5 : 0, 0.15, dt);
  pose(model, 'shutter_l', 0, 0, isOpen ? 1.5 : 0, 0.15, dt);
  warm(model, 'breech', isOpen ? 3 : 0.4, dt, isOpen ? 1.2 : 0.2);
}

export function spinProjector(
  projector: ShieldProjector,
  model: ModelInstance,
  world: World,
  dt: number,
): void {
  const isUp = projector.dome?.isUp ?? false;
  warm(model, 'crystal', isUp ? 1.1 : 0.15, dt);
  if (!isUp) return;
  const t = world.time;
  pose(model, 'ring_1', 0.9 * t, 0, 0, 0.001, 1);
  pose(model, 'ring_2', 0, -1.2 * t, 0, 0.001, 1);
  pose(model, 'ring_3', 0, 0, 1.6 * t, 0.001, 1);
  pose(model, 'crystal', 0.2 * t, 0, 0, 0.001, 1);
}

export function turnDish(dish: RadarDish, model: ModelInstance, dt: number): void {
  unrotateToRef(dish.gaze, dish.rotation, aim);
  point(model, aim, 'yoke', ['dish'], 0.03, dt);
}

export function openCruiser(
  cruiser: Cruiser,
  model: ModelInstance,
  world: World,
  dt: number,
): void {
  const lift = cruiser.isCoreOpen ? 1.6 : 0;
  pose(model, 'core_lid_r', 0, 0, -lift, 0.3, dt);
  pose(model, 'core_lid_l', 0, 0, lift, 0.3, dt);
  for (const [i, id] of PROJECTOR_IDS.entries()) {
    const ring = `ring_${String(i + 1)}`;
    model.parts.get(ring)?.setVisible(works(cruiser, id));
    pose(model, ring, 1.3 * world.time, 0, 0, 0.001, 1);
  }
}

export function moveBastion(
  bastion: Bastion,
  model: ModelInstance,
  world: World,
  dt: number,
): void {
  for (const id of REACTOR_IDS) {
    const n = id.slice(-1);
    const isWhole = works(bastion, id);
    const lids = [`cage_${n}_a`, `cage_${n}_b`] as const;
    for (const part of [id, ...lids]) model.parts.get(part)?.setVisible(isWhole);
    const open = isWhole && bastion.parts.armourOf(id) < 0.05 ? 2.09 : 0;
    pose(model, lids[0], 0, -open, 0, 0.35, dt);
    pose(model, lids[1], 0, open, 0, 0.35, dt);
  }
  const isLoading = bastion.cannonFiresAt > 0;
  const { player } = world;
  const cannon = model.parts.get('cannon');
  if (!cannon) return;
  if (player?.isAlive && works(bastion, 'cannon')) {
    player.position.subtractToRef(bastion.position, aim);
    unrotateToRef(aim, bastion.rotation, aim).subtractInPlace(cannon.node.position);
    point(model, aim, 'cannon_mount', ['cannon'], 0.5, dt);
    point(model, aim, 'cannon_mount', ['cannon_iris'], 0.5, dt, isLoading ? 0.52 : 0);
  }
  const left = Math.max(0, bastion.cannonFiresAt - world.time);
  cannon.setEngineGlow(isLoading ? 0.3 + 1.7 / (1 + left * 0.8) : 0.3);
}

const aim = new Vector3();
