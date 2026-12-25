import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { LightningRod } from '@/gameplay/enemies/LightningRod';
import type { TempestTwin } from '@/gameplay/enemies/TempestTwins';
import type { GasCollector } from '@/gameplay/GasCollector';
import type { StormGate } from '@/gameplay/StormGate';
import type { World } from '@/gameplay/World';

import type { ModelInstance } from '../ModelLibrary';
import { warm, works } from './pose';

const LEAVES = 8;
const OPEN_ANGLE = 0.84;

/** The petals of a lightning rod fold back from its coil while it can be hurt. */
export function openRod(rod: LightningRod, model: ModelInstance, dt: number): void {
  for (let i = 1; i <= LEAVES; i++) {
    const node = model.parts.get(`leaf_${String(i)}`)?.node;
    if (!node) continue;
    axis.set(node.position.z, 0, -node.position.x);
    if (axis.lengthSquared() < 0.01) continue;
    node.rotationQuaternion ??= new Quaternion();
    Quaternion.RotationAxisToRef(
      axis.normalize(),
      OPEN_ANGLE * rod.openness,
      node.rotationQuaternion,
    );
  }
  warm(model, 'hull', rod.isCharged ? 2 : 0.5, dt, 0.2);
}

export function lightTwin(twin: TempestTwin, model: ModelInstance, world: World, dt: number): void {
  if (twin.isDown) {
    // It dies down with a flicker, and lies there quite dark.
    const flicker = Math.sin(world.time * 31) > 0.93 ? 0.5 : 0;
    for (const part of model.parts.values()) {
      part.setStripGlow(flicker);
      part.setEngineGlow(0);
    }
    return;
  }
  for (const id of ['hull', 'coil']) warm(model, id, 1, dt);
  warm(model, 'seams', twin.isShielded ? 3.2 : 1, dt, 0.12);
  warm(model, 'horn', twin.pair.isSwapping ? 2.5 : 1, dt, 0.2);
  for (const id of ['engine_l', 'engine_r']) {
    warm(model, id, 1, dt);
    model.parts.get(id)?.setEngineGlow(works(twin, id) ? (twin.dash ? 1.9 : 1) : 0);
  }
}

/** The lamps on the tank go out one after the other while it is being shot at. */
export function showLevel(collector: GasCollector, model: ModelInstance): void {
  const level = collector.parts.conditionOf('hull') * 8;
  for (let i = 1; i <= 8; i++) {
    model.parts.get(`level_${String(i)}`)?.setStripGlow(level > i - 0.9 ? 1 : 0);
  }
}

export function markPassed(gate: StormGate, model: ModelInstance): void {
  model.parts.get('lamps_blue')?.setVisible(!gate.isPassed);
}

const axis = new Vector3();
