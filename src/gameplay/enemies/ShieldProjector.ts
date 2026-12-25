import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartModel } from '../PartModel';
import { ShieldDome } from '../ShieldDome';
import type { World } from '../World';
import { Emplacement } from './Emplacement';
import { capsule, sphere } from './shapes';

/**
 * Chapter 9. Holds a dome of energy over everything around it, itself included. Shots from
 * outside are wasted: fly in under the dome, or knock it out for a moment with an EMP.
 */
export class ShieldProjector extends Emplacement {
  readonly parts: PartModel;
  readonly shapes = [capsule('hull', [0, 2, 0], [0, 16, 0], 5), sphere('hull', [0, 24, 0], 7.5)];
  readonly boundingRadius = 32;
  override scrap = 12;
  dome: ShieldDome | null = null;

  constructor(
    private readonly domeRadius: number,
    toughness = 420,
    /** Middle of the dome, where the projector stands without it. */
    private readonly domeCenter: Vector3 | null = null,
  ) {
    super('alien_projector');
    this.parts = new PartModel([{ id: 'hull', toughness, isVital: true }]);
  }

  override step(world: World, dt: number): void {
    if (!this.dome) {
      this.dome = new ShieldDome(this.id, this.domeCenter ?? this.position, this.domeRadius);
      world.domes.push(this.dome);
    }
    const wasUp = this.dome.isUp;
    super.step(world, dt);
    this.dome.isUp = this.stunned <= 0;
    if (this.dome.isUp !== wasUp) this.report(world, this.dome.isUp);
  }

  override onDestroyed(world: World): void {
    super.onDestroyed(world);
    if (!this.dome) return;
    this.dome.isUp = false;
    world.domes.splice(world.domes.indexOf(this.dome), 1);
    this.report(world, false);
  }

  protected think(): void {
    // It only has to stand there.
  }

  private report(world: World, isUp: boolean): void {
    const position = this.position.clone();
    world.events.emit('shieldChanged', { entityId: this.id, isUp, position });
  }
}
