import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { ColliderShape } from './collision';
import { Entity } from './Entity';
import { PartModel } from './PartModel';
import type { World } from './World';

export const RESONANCE_RADIUS = 190;
const WARNING_SECONDS = 1.1;
/** What a ship in the middle of it takes. Aliens fly unshielded and take far more. */
const PLAYER_DAMAGE = 60;
const ALIEN_DAMAGE = 330;

/**
 * Crystal under tension. A few shots set it ringing, and a moment later it bursts and tears
 * into everything around it, friend or foe, and into the next one of its kind.
 */
export class ResonantCrystal extends Entity {
  readonly parts = new PartModel([{ id: 'hull', toughness: 44, isVital: true }]);
  readonly shapes: readonly ColliderShape[] = [
    { kind: 'sphere', part: 'hull', center: Vector3.Zero(), radius: 19 },
  ];
  readonly boundingRadius = 24;

  constructor() {
    super('prism_resonant', 'neutral');
    this.surface = 'crystal';
  }

  step(_world: World, _dt: number): void {
    // Floats in place and waits.
  }

  override onDestroyed(world: World): void {
    const shape = {
      kind: 'sphere',
      center: this.position.clone(),
      radius: RESONANCE_RADIUS,
    } as const;
    world.telegraphs.warn(world, {
      ownerId: this.id,
      shape,
      delay: world.director.warningTime(WARNING_SECONDS),
      onLand: () => {
        const struck = new Set<Entity>();
        world.strike(shape, PLAYER_DAMAGE, 'explosive', 'alien', this.id, struck);
        world.strike(shape, ALIEN_DAMAGE, 'explosive', 'player', this.id, struck);
        world.events.emit('blast', {
          position: shape.center.clone(),
          radius: shape.radius,
          damage: 'explosive',
        });
        for (const other of [...world.entities]) {
          if (!(other instanceof ResonantCrystal) || !other.isAlive) continue;
          if (Vector3.Distance(other.position, shape.center) < shape.radius) world.destroy(other);
        }
      },
    });
  }
}
