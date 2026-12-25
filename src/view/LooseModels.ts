import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { lookRotationToRef } from '@/gameplay/mathUtils';
import type { World } from '@/gameplay/World';

import type { ModelInstance, ModelLibrary, ModelName } from './ModelLibrary';

/** Weapons whose shots are solid objects, and how large they are drawn. */
const MISSILES: Readonly<Record<string, number>> = {
  homingMissile: 1.5,
  rocketSwarm: 0.9,
  heavyTorpedo: 2.6,
};
const SCRAP_SHAPES = ['scrap_a', 'scrap_b', 'scrap_c'] as const;
/** Loot is drawn larger than life, or nobody would find it. */
const LOOT_SCALE = 1.6;

/** Things that fly around without being entities: missiles, scrap, alien cores. */
export class LooseModels {
  private readonly missiles: ModelInstance[] = [];
  private readonly loot = new Map<number, ModelInstance>();

  constructor(
    private readonly world: World,
    private readonly library: ModelLibrary,
    private readonly has: (name: ModelName) => boolean,
  ) {}

  update(blend: number): void {
    this.placeMissiles(blend);
    this.placeLoot(blend);
  }

  dispose(): void {
    for (const model of this.missiles) model.dispose();
    for (const model of this.loot.values()) model.dispose();
    this.missiles.length = 0;
    this.loot.clear();
  }

  private placeMissiles(blend: number): void {
    if (!this.has('projectile_missile')) return;
    let used = 0;
    for (const shot of this.world.projectiles.pool) {
      if (!shot.isActive) continue;
      const scale = MISSILES[shot.weapon.id];
      if (scale === undefined) continue;
      let model = this.missiles[used];
      if (!model) {
        model = this.library.create('projectile_missile');
        this.missiles.push(model);
      }
      used++;
      const { root } = model;
      root.setEnabled(true);
      root.scaling.setAll(scale);
      Vector3.LerpToRef(shot.previousPosition, shot.position, blend, root.position);
      shot.velocity.normalizeToRef(direction);
      root.rotationQuaternion ??= new Quaternion();
      lookRotationToRef(direction, Vector3.UpReadOnly, root.rotationQuaternion);
    }
    for (let i = used; i < this.missiles.length; i++) this.missiles[i]?.root.setEnabled(false);
  }

  private placeLoot(blend: number): void {
    const { active } = this.world.pickups;
    for (const [id, model] of this.loot) {
      if (active.has(id)) continue;
      model.dispose();
      this.loot.delete(id);
    }
    for (const pickup of active.values()) {
      const name = pickup.kind === 'core' ? 'pickup_core' : 'pickup_scrap';
      if (!this.has(name)) continue;
      let model = this.loot.get(pickup.id);
      if (!model) {
        model = this.library.create(name);
        const shape = SCRAP_SHAPES[pickup.id % SCRAP_SHAPES.length];
        if (name === 'pickup_scrap') {
          for (const part of model.parts.values()) part.setVisible(part.name === shape);
        }
        model.root.scaling.setAll(LOOT_SCALE);
        this.loot.set(pickup.id, model);
      }
      const { root } = model;
      Vector3.LerpToRef(pickup.previousPosition, pickup.position, blend, root.position);
      root.rotationQuaternion ??= new Quaternion();
      const t = pickup.age * 0.9 + pickup.id;
      Quaternion.RotationYawPitchRollToRef(t, t * 0.63, t * 0.31, root.rotationQuaternion);
    }
  }
}

const direction = new Vector3();
