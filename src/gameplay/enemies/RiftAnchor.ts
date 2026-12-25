import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartModel } from '../PartModel';
import { ALIEN_WEAPONS } from '../weapons';
import type { World } from '../World';
import { Emplacement } from './Emplacement';
import { capsule, sphere } from './shapes';

export interface AnchorOptions {
  toughness: number;
  /** Whether the claws let shots reach the orb from the start. */
  isOpen?: boolean;
  /** Seconds between two volleys, 0 for an anchor that does not defend itself. */
  volleyEvery?: number;
}

const RANGE = 900;
/** Middle of the orb in local space. */
const ORB = new Vector3(0, 14, 0);

/**
 * Chapter 8. Claw as tall as a house around an orb of folded space. Anchors hold rifts open and
 * bend gravity. The orb can only be hurt while the claws are open.
 */
export class RiftAnchor extends Emplacement {
  readonly parts: PartModel;
  readonly shapes = [
    sphere('core', [0, 14, 0], 9),
    capsule('hull', [0, -28, 0], [0, -6, 0], 7),
    ...[0, 1, 2].map((i) => {
      const angle = (i * 2 * Math.PI) / 3;
      const [x, z] = [Math.sin(angle), Math.cos(angle)];
      return capsule('hull', [x * 9, -6, z * 9], [x * 17, 16, z * 17], 3);
    }),
  ];
  readonly boundingRadius = 38;
  override scrap = 14;
  /** World position of the orb. */
  readonly orb = new Vector3();
  private readonly volleyEvery: number;
  private volley = 0;
  private clock = 2;

  constructor({ toughness, isOpen = true, volleyEvery = 0 }: AnchorOptions) {
    super('alien_anchor');
    this.parts = new PartModel([
      { id: 'core', toughness, isVital: true, armour: isOpen ? 0 : 1 },
      { id: 'hull', toughness: 1e6, overflow: 0, armour: 1 },
    ]);
    this.volleyEvery = volleyEvery;
  }

  get isOpen(): boolean {
    return this.parts.armourOf('core') < 0.5;
  }

  setOpen(isOpen: boolean): void {
    this.parts.setArmour('core', isOpen ? 0 : 1);
  }

  override teleport(...args: Parameters<Emplacement['teleport']>): void {
    super.teleport(...args);
    this.up.scaleToRef(ORB.y, this.orb).addInPlace(this.position);
  }

  protected think(world: World, dt: number): void {
    if (this.volleyEvery <= 0) return;
    this.clock -= dt;
    if (this.clock > 0) return;
    const prey = this.findPrey(world);
    if (!prey || Vector3.Distance(prey.position, this.orb) > RANGE) {
      this.clock = 0.5;
      return;
    }
    if (this.volley === 0) this.volley = 4;
    this.volley--;
    this.clock = this.volley === 0 ? this.volleyEvery * world.director.pause : 0.18;
    this.fireAt(world, ALIEN_WEAPONS.riftBolt, ORB, prey, 0.03);
  }
}
