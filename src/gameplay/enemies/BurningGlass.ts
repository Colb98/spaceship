import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { dampFactor, forwardToRef, lookRotationToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import type { World } from '../World';
import { announceBeam } from './attacks';
import { EnemyShip } from './EnemyShip';
import { capsule, sphere } from './shapes';

const TOUGHNESS = 900;

/**
 * Alien lens on an anchor that burns down whatever it was set up against, shot after shot.
 * Guns do nothing to it: it gives way only to light that is stronger than its own.
 */
export class BurningGlass extends EnemyShip {
  readonly parts = new PartModel([{ id: 'hull', toughness: TOUGHNESS, isVital: true, armour: 1 }]);
  readonly shapes = [sphere('hull', [0, 0, 0], 38), capsule('hull', [0, -70, 0], [0, 70, 0], 12)];
  readonly boundingRadius = 84;
  override scrap = 40;
  override readonly stunFactor = 0;
  override priority = -Infinity;
  protected readonly flight = { speed: 150, turnRate: 0.3, thrustResponse: 1 };
  private reload = 7;
  private place = 0;

  /** Each pulse of the lighthouse drives it on to its next place; at the last one it cracks. */
  constructor(private readonly places: readonly Vector3[]) {
    super('alien_burning_glass');
    this.surface = 'crystal';
  }

  /** A pulse of the lighthouse arrived. */
  burn(world: World): void {
    const back = forwardToRef(this.rotation, new Vector3());
    this.parts.setArmour('hull', 0);
    world.damageEntity(
      this,
      'hull',
      TOUGHNESS / this.places.length + 1,
      'laser',
      this.position,
      back,
      back.scale(-1),
      0,
    );
    this.parts.setArmour('hull', 1);
    this.place = (this.place + 1) % this.places.length;
    this.reload = Math.max(this.reload, 9);
  }

  protected think(world: World, dt: number): void {
    const prey = this.findPrey(world);
    const place = this.places[this.place] ?? this.position;
    place.subtractToRef(this.position, course);
    const speed = Math.min(this.flight.speed, course.length() * 1.5);
    course.normalize().scaleToRef(speed, course);
    Vector3.LerpToRef(this.velocity, course, dampFactor(this.flight.thrustResponse, dt), course);
    this.velocity.copyFrom(course);
    if (!prey) return;
    prey.position.subtractToRef(this.position, course).normalize();
    lookRotationToRef(course, Vector3.UpReadOnly, this.rotation);
    this.reload -= dt;
    if (this.reload > 0) return;
    this.reload = 8.5 * world.director.pause;
    announceBeam(
      world,
      { owner: this, damage: 62, kind: 'laser', warning: 2 },
      {
        kind: 'beam',
        origin: this.position.add(course.scale(60)),
        direction: course.clone(),
        length: Vector3.Distance(prey.position, this.position) - 60,
        radius: 12,
      },
      { seconds: 0.7 },
    );
  }
}

const course = new Vector3();
