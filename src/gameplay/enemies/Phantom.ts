import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { clamp, damp, rightToRef } from '../mathUtils';
import { PartModel } from '../PartModel';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { announceBeam } from './attacks';
import { EnemyShip } from './EnemyShip';
import { capsule } from './shapes';

/** Chapter 2. Unseen while it stalks; shows itself for the moment of the strike. */
export class Phantom extends EnemyShip {
  readonly parts = new PartModel([
    { id: 'hull', toughness: 130, isVital: true },
    { id: 'wing_l', toughness: 60 },
    { id: 'wing_r', toughness: 60 },
  ]);
  readonly shapes = [
    capsule('hull', [0, 0, -5], [0, 0, 6], 1.9),
    capsule('wing_l', [-2, 0, 0], [-8, 0, -4], 1.1),
    capsule('wing_r', [2, 0, 0], [8, 0, -4], 1.1),
  ];
  readonly boundingRadius = 9.5;
  override scrap = 10;
  /** 0 = in plain sight, 1 = invisible. The view fades the hull, the radar loses the dot. */
  cloak = 1;
  protected readonly flight = { speed: 215, turnRate: 1.6, thrustResponse: 0.7 };
  private state: 'stalk' | 'strike' | 'flee' = 'stalk';
  private time = 0;
  private revealed = 0;
  private flank = 1;

  constructor() {
    super('alien_phantom');
  }

  override onDamaged(): void {
    // A hit tears the cloak for a while.
    this.revealed = 2.2;
  }

  protected think(world: World, dt: number): void {
    const prey = this.findPrey(world);
    this.time += dt;
    this.revealed = Math.max(0, this.revealed - dt);
    const isHidden = this.state !== 'strike' && this.revealed <= 0;
    this.cloak = damp(this.cloak, isHidden ? 1 : 0, isHidden ? 0.8 : 0.15, dt);
    if (!prey) return;
    prey.position.subtractToRef(this.position, course);
    const distance = Math.max(course.length(), 1);

    if (this.state === 'stalk') {
      // Come round to the side where nobody looks.
      rightToRef(prey.rotation, side).scaleInPlace(this.flank * 330);
      course.addInPlace(side);
      this.fly(world, course, this.flight.speed, dt);
      if (
        this.time > 3 &&
        distance < 560 &&
        world.director.requestAttack(this.id, world.time, world.time + 4)
      ) {
        this.enter('strike');
        this.slash(world, prey);
      }
    } else if (this.state === 'strike') {
      this.fly(world, course, clamp(distance * 0.5, 60, 160), dt);
      if (this.time > 1.9 && this.time < 3.2 && this.facing(prey.position) > 0.95) {
        if (Math.floor(this.time * 9) !== Math.floor((this.time - dt) * 9)) {
          this.fireAt(world, ALIEN_WEAPONS.alienNeedle, NOSE, prey, 0.02);
        }
      }
      if (this.time > 3.4) {
        world.director.endAttack(this.id);
        this.flank = world.rng.chance(0.5) ? 1 : -1;
        this.enter('flee');
      }
    } else {
      course.scaleInPlace(-1);
      rightToRef(this.rotation, side).scaleInPlace(this.flank * distance);
      this.fly(world, course.addInPlace(side), this.flight.speed * 1.25, dt);
      if (this.time > 2.6) this.enter('stalk');
    }
  }

  private enter(state: 'stalk' | 'strike' | 'flee'): void {
    this.state = state;
    this.time = 0;
  }

  private slash(world: World, prey: { position: Vector3 }): void {
    announceBeam(
      world,
      { owner: this, damage: 42, kind: 'plasma', warning: 1.3 },
      {
        kind: 'beam',
        origin: this.position.clone(),
        direction: prey.position.subtract(this.position).normalize(),
        length: 900,
        radius: 6,
      },
      {
        track: (shape) => {
          shape.origin.copyFrom(this.position);
          prey.position.subtractToRef(shape.origin, shape.direction).normalize();
        },
      },
    );
  }
}

const NOSE = new Vector3(0, 0, 7);
const course = new Vector3();
const side = new Vector3();
