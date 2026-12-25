import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { dampFactor, rightToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { announceBeam } from './attacks';
import { EnemyShip } from './EnemyShip';
import { capsule, sphere } from './shapes';

/** Chapter 7. Hunts in pairs and stretches an arc of lightning between them. */
export class Stormcaller extends EnemyShip {
  readonly parts = new PartModel([
    { id: 'hull', toughness: 190, isVital: true },
    { id: 'coil', toughness: 70, overflow: 0.7 },
  ]);
  readonly shapes = [
    capsule('hull', [0, 0, -7], [0, 0, 7], 2.6),
    sphere('coil', [0, 4.6, -2], 2.6),
  ];
  readonly boundingRadius = 11;
  override scrap = 12;
  protected readonly flight = { speed: 205, turnRate: 1.5, thrustResponse: 0.7 };
  partner: Stormcaller | null = null;
  private reload = 3;
  private clock = 0;
  private boltClock = 1;
  private readonly axis = new Vector3();

  constructor(private readonly side: 1 | -1) {
    super('alien_stormcaller');
  }

  protected think(world: World, dt: number): void {
    const prey = this.findPrey(world);
    this.clock += dt;
    if (!prey) return;
    // The two take the prey between them.
    // Their line follows the nose of the prey only slowly: whoever turns gets one of them in
    // front of the guns.
    rightToRef(prey.rotation, course);
    if (this.axis.lengthSquared() < 0.01) this.axis.copyFrom(course);
    Vector3.LerpToRef(this.axis, course, dampFactor(3, dt), this.axis);
    course
      .copyFrom(this.axis)
      .normalize()
      .scaleInPlace(this.side * 260);
    course.addInPlace(prey.position);
    course.addInPlaceFromFloats(prey.velocity.x, prey.velocity.y, prey.velocity.z);
    course.y += Math.sin(this.clock * 0.9) * 110 * this.side;
    course.subtractInPlace(this.position);
    const speed = Math.min(this.flight.speed * 1.5, course.length() * 0.9 + 60);
    this.fly(world, course, speed, dt);

    this.boltClock -= dt;
    if (this.boltClock <= 0 && Vector3.Distance(prey.position, this.position) < 600) {
      this.boltClock = world.rng.range(0.7, 1.2);
      this.fireAt(world, ALIEN_WEAPONS.stormBolt, COIL, prey, 0.03);
    }
    this.reload -= dt;
    // One of the pair leads the arc; it needs both coils.
    const { partner } = this;
    if (this.side < 0 || this.reload > 0 || !partner?.isAlive) return;
    if (this.parts.countBroken(['coil']) || partner.parts.countBroken(['coil'])) return;
    if (Vector3.Distance(partner.position, this.position) > 900) return;
    this.reload = world.rng.range(5, 7) * world.director.pause;
    const span = partner.position.subtract(this.position);
    announceBeam(
      world,
      { owner: this, damage: 44, kind: 'electric', warning: 1.4 },
      {
        kind: 'beam',
        origin: this.position.clone(),
        direction: span.normalizeToNew(),
        length: span.length(),
        radius: 10,
      },
      {
        lockBefore: 0.5,
        seconds: 0.5,
        track: (shape) => {
          shape.origin.copyFrom(this.position);
          partner.position.subtractToRef(this.position, shape.direction);
          shape.length = shape.direction.length();
          shape.direction.normalize();
        },
      },
    );
  }
}

export function createStormPair(): [Stormcaller, Stormcaller] {
  const pair: [Stormcaller, Stormcaller] = [new Stormcaller(1), new Stormcaller(-1)];
  pair[0].partner = pair[1];
  pair[1].partner = pair[0];
  return pair;
}

const COIL = new Vector3(0, 4.6, 0);
const course = new Vector3();
