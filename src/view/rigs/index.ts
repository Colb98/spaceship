import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Bastion } from '@/gameplay/enemies/Bastion';
import { BurningGlass } from '@/gameplay/enemies/BurningGlass';
import { Cruiser } from '@/gameplay/enemies/Cruiser';
import { ForgeTitan } from '@/gameplay/enemies/ForgeTitan';
import { Frigate, TURRET_IDS } from '@/gameplay/enemies/Frigate';
import { GunTower } from '@/gameplay/enemies/GunTower';
import { Hauler } from '@/gameplay/enemies/Hauler';
import { Jammer } from '@/gameplay/enemies/Jammer';
import { Leviathan } from '@/gameplay/enemies/Leviathan';
import { LeviathanSegment } from '@/gameplay/enemies/LeviathanSegment';
import { LightningRod } from '@/gameplay/enemies/LightningRod';
import { Phantom } from '@/gameplay/enemies/Phantom';
import { Mirage, PrismWarden, WardenMirror } from '@/gameplay/enemies/PrismWarden';
import { RadarDish } from '@/gameplay/enemies/RadarDish';
import { RiftAnchor } from '@/gameplay/enemies/RiftAnchor';
import { Riftweaver } from '@/gameplay/enemies/Riftweaver';
import { ShieldProjector } from '@/gameplay/enemies/ShieldProjector';
import { SiegeGun } from '@/gameplay/enemies/SiegeGun';
import { Smelter } from '@/gameplay/enemies/Smelter';
import { TempestTwin } from '@/gameplay/enemies/TempestTwins';
import { Watcher } from '@/gameplay/enemies/Watcher';
import type { Entity } from '@/gameplay/Entity';
import { GasCollector } from '@/gameplay/GasCollector';
import { IceClamp } from '@/gameplay/IceClamp';
import { Lighthouse } from '@/gameplay/Lighthouse';
import { clamp, unrotateToRef } from '@/gameplay/mathUtils';
import { ResonantCrystal } from '@/gameplay/ResonantCrystal';
import { StormGate } from '@/gameplay/StormGate';
import type { World } from '@/gameplay/World';

import type { ModelInstance } from '../ModelLibrary';
import {
  aimTower,
  loadSiegeGun,
  moveBastion,
  openCruiser,
  spinProjector,
  turnDish,
} from './citadel';
import { moveCrown } from './crown';
import { moveGraveyard } from './graveyard';
import { showLure } from './lure';
import { pose, warm, works } from './pose';
import { chargeLens, lightMirror, narrowPupil, openWarden, shiver, strainPods } from './prism';
import { openClaws, weave } from './rift';
import { lightTwin, markPassed, openRod, showLevel } from './storm';

/**
 * Moves the parts of a model that do not follow from damage alone: turrets, jaws, legs, doors.
 * Angles and pivots of each model are in docs/models.md, "Parts that code moves".
 */
export function moveRig(entity: Entity, model: ModelInstance, world: World, dt: number): void {
  if (entity instanceof Phantom) showCloak(entity, model);
  else if (entity instanceof Frigate) aimTurrets(entity, model, world, dt);
  else if (entity instanceof Leviathan) openJaws(entity, model, dt);
  else if (entity instanceof LeviathanSegment) openJoint(entity, model, world, dt);
  else if (entity instanceof ForgeTitan) moveTitan(entity, model, world, dt);
  else if (entity instanceof Jammer) turnDishes(entity, model, world);
  else if (entity instanceof Smelter) showHeat(entity, model, world);
  else if (entity instanceof Watcher) turnLamp(entity, model, world, dt);
  else if (entity instanceof PrismWarden || entity instanceof Mirage) {
    openWarden(entity, model, world, dt);
  } else if (entity instanceof WardenMirror) lightMirror(entity, model, dt);
  else if (entity instanceof BurningGlass) narrowPupil(entity, model, world, dt);
  else if (entity instanceof Hauler) strainPods(entity, model, world);
  else if (entity instanceof Lighthouse) chargeLens(entity, model, world);
  else if (entity instanceof ResonantCrystal) shiver(entity, model, world);
  else if (entity instanceof LightningRod) openRod(entity, model, dt);
  else if (entity instanceof TempestTwin) lightTwin(entity, model, world, dt);
  else if (entity instanceof GasCollector) showLevel(entity, model);
  else if (entity instanceof StormGate) markPassed(entity, model);
  else if (entity instanceof RiftAnchor) openClaws(entity, model, dt);
  else if (entity instanceof Riftweaver) weave(entity, model, world, dt);
  else if (entity instanceof GunTower) aimTower(entity, model, dt);
  else if (entity instanceof SiegeGun) loadSiegeGun(entity, model, dt);
  else if (entity instanceof ShieldProjector) spinProjector(entity, model, world, dt);
  else if (entity instanceof RadarDish) turnDish(entity, model, dt);
  else if (entity instanceof Cruiser) openCruiser(entity, model, world, dt);
  else if (entity instanceof Bastion) moveBastion(entity, model, world, dt);
  else if (entity instanceof IceClamp) {
    // It pushes out of the hull that it holds. The model has a radius of 1.
    model.root.scaling.setAll(entity.boundingRadius * (0.12 + 0.88 * entity.growth));
  } else {
    moveGraveyard(entity, model, world, dt);
    moveCrown(entity, model, world, dt);
  }
  showLure(entity, model, dt);
}

function showCloak(phantom: Phantom, model: ModelInstance): void {
  for (const part of model.parts.values()) {
    part.setCloak(phantom.cloak);
    // Nearly dark while it hunts; the blades light up for the strike.
    part.setStripGlow(1 + 3 * (1 - phantom.cloak));
  }
}

/** Guns that follow the player, and shutters that open over the core. */
function aimTurrets(frigate: Frigate, model: ModelInstance, world: World, dt: number): void {
  model.parts.get('core_shutter')?.setVisible(!frigate.isCoreOpen);
  const { player } = world;
  if (!player?.isAlive || frigate.stunned > 0) return;
  for (const id of TURRET_IDS) {
    const part = model.parts.get(id);
    if (!part || !works(frigate, id)) continue;
    player.position.subtractToRef(frigate.position, aim);
    unrotateToRef(aim, frigate.rotation, aim).subtractInPlace(part.node.position);
    const pitch = clamp(Math.atan2(aim.y, Math.hypot(aim.x, aim.z)), -0.5, 0.5);
    pose(model, id, Math.atan2(aim.x, aim.z), -pitch, 0, 0.35, dt);
  }
}

function openJaws(leviathan: Leviathan, model: ModelInstance, dt: number): void {
  const { mode } = leviathan;
  const open = mode === 'breathe' ? 1 : leviathan.stunned > 0 ? 0.55 : mode === 'swim' ? 0.12 : 0.7;
  pose(model, 'jaw_r', 0.55 * open, 0.3 * open, 0, 0.18, dt);
  pose(model, 'jaw_l', -0.55 * open, 0.3 * open, 0, 0.18, dt);
  pose(model, 'jaw_upper', 0, -0.2 * open, 0, 0.18, dt);
}

function openJoint(link: LeviathanSegment, model: ModelInstance, world: World, dt: number): void {
  const joint = model.parts.get('joint');
  const iris = model.parts.get('iris');
  if (!joint || !iris) return;
  const hasJoint = link.joint !== null && works(link, 'joint');
  joint.setVisible(hasJoint);
  iris.setVisible(hasJoint);
  if (!hasJoint) return;
  const isOpen = link.parts.armourOf('joint') < 0.5;
  pose(model, 'iris', 0, 0, isOpen ? 0.26 : 0, 0.15, dt);
  joint.setStripGlow(isOpen ? 1.9 + 0.5 * Math.sin(world.time * 7 + link.index) : 0.8);
}

/** Heat of a plate as brightness of its seams: 1 at rest, 5 nearly white. */
const PLATE_GLOW = { rest: 1, soft: 2.4, heated: 4.6 } as const;

function moveTitan(titan: ForgeTitan, model: ModelInstance, world: World, dt: number): void {
  const swing = Math.sin(titan.stride * Math.PI);
  pose(model, 'leg_l', 0, 0.2 * swing, 0, 0.12, dt);
  pose(model, 'leg_r', 0, -0.2 * swing, 0, 0.12, dt);

  const isPouring =
    !titan.magnet && world.telegraphs.active.some(({ ownerId }) => ownerId === titan.id);
  // Slowly up while the magnet charges, down in a blink.
  const lift = titan.magnet ? -0.9 : 0;
  for (const id of ['arm_r', 'hammer']) pose(model, id, 0, lift, 0, titan.magnet ? 0.5 : 0.07, dt);
  pose(model, 'ladle', 0, isPouring ? 0.7 : 0, 0, 0.35, dt);

  const door = titan.venting > 0 || (titan.phase === 3 && titan.isSoft) ? 1.75 : 0;
  pose(model, 'shutter_r', door, 0, 0, 0.25, dt);
  pose(model, 'shutter_l', -door, 0, 0, 0.25, dt);

  const { player } = world;
  if (player?.isAlive && titan.stunned <= 0) {
    player.position.subtractToRef(titan.position, aim);
    unrotateToRef(aim, titan.rotation, aim);
    pose(model, 'head', clamp(Math.atan2(aim.x, aim.z), -0.5, 0.5), 0, 0, 0.4, dt);
  }
  for (const id of ['plate_1', 'plate_2', 'plate_3', 'plate_4']) {
    const armour = titan.parts.armourOf(id);
    const glow =
      armour < 0.05 ? PLATE_GLOW.heated : titan.isSoft ? PLATE_GLOW.soft : PLATE_GLOW.rest;
    warm(model, id, glow, dt);
  }
  warm(model, 'furnace', titan.venting > 0 ? 3.4 : 1.4, dt);
}

const DISHES = ['dish_1', 'dish_2', 'dish_3'] as const;

function turnDishes(jammer: Jammer, model: ModelInstance, world: World): void {
  model.parts.get('core_shutter')?.setVisible(!jammer.isCoreOpen);
  for (const [i, id] of DISHES.entries()) {
    const node = model.parts.get(id)?.node;
    if (!node || jammer.stunned > 0) continue;
    // About the arm that carries it, straight out from the mast.
    axis.set(node.position.x, 0, node.position.z);
    if (axis.lengthSquared() < 1) continue;
    node.rotationQuaternion ??= new Quaternion();
    Quaternion.RotationAxisToRef(
      axis.normalize(),
      world.time * (0.7 + i * 0.13),
      node.rotationQuaternion,
    );
  }
}

function showHeat(smelter: Smelter, model: ModelInstance, world: World): void {
  model.parts.get('furnace_shutter')?.setVisible(!smelter.isOverheating);
  const pulse = smelter.isOverheating ? 3 + Math.sin(world.time * 9) : 1.2;
  model.parts.get('furnace')?.setStripGlow(pulse);
}

function turnLamp(watcher: Watcher, model: ModelInstance, world: World, dt: number): void {
  const lens = model.parts.get('lens');
  if (!lens) return;
  unrotateToRef(watcher.beam.direction, watcher.rotation, aim);
  const pitch = -Math.atan2(aim.y, Math.hypot(aim.x, aim.z));
  pose(model, 'lens', Math.atan2(aim.x, aim.z), pitch, 0, 0.06, dt);
  // It blinks faster the closer it is to calling for help.
  const alarm = watcher.suspicion * Math.abs(Math.sin(world.time * (5 + 12 * watcher.suspicion)));
  lens.setEngineGlow(1 + alarm);
}

const aim = new Vector3();
const axis = new Vector3();
