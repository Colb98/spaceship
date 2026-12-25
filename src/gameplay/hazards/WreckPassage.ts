import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { addPlaceObstacles, toWorld } from '@/world/gen/places/place';
import type { Placement } from '@/world/gen/places/place';
import {
  CELL_LENGTH,
  generateMothership,
  onShell,
  PATH_CLEARANCE,
  TUNNEL_APOTHEM,
} from '@/world/gen/places/wreckMothership';
import type { Mothership, MothershipSection } from '@/world/gen/places/wreckMothership';

import { createPassagePlace, isInside, Passage } from '../Passage';
import type { NarrowPlace, PassageGate, PassagePlace } from '../Passage';
import type { World } from '../World';

/** The dead mothership as a place to fly through. Its walls are obstacles, its way a passage. */
export class WreckPassage implements NarrowPlace {
  readonly kind = 'wreckMothership';
  isActive = true;
  passage: Passage;
  readonly gates: readonly PassageGate[] = [];
  /** Where the player is. Refreshed on every step. */
  readonly player: PassagePlace = createPassagePlace();

  constructor(
    world: World,
    readonly ship: Mothership,
    readonly placement: Readonly<Placement>,
  ) {
    addPlaceObstacles(world, placement, ship.obstacles);
    for (const { position, rotation, radius, variant, toughness } of ship.debris) {
      world.obstacles.add({
        id: world.takeId(),
        position: toWorld(placement, new Vector3(position.x, position.y, position.z)),
        rotation: placement.rotation.clone().set(rotation.x, rotation.y, rotation.z, rotation.w),
        radius,
        shapes: null,
        surface: 'metal',
        variant,
        toughness,
      });
    }
    this.passage = this.follow(ship.path.map((point) => toWorld(placement, point)));
  }

  static of(world: World): WreckPassage {
    const wreck = world.hazards.find((hazard) => hazard instanceof WreckPassage);
    if (!wreck) throw new Error('This mission has no mothership');
    return wreck;
  }

  static place(world: World, seed: string, placement: Readonly<Placement>): WreckPassage {
    const wreck = new WreckPassage(world, generateMothership(seed), placement);
    world.hazards.push(wreck);
    return wreck;
  }

  get isPlayerInside(): boolean {
    return isInside(this.player, this.passage);
  }

  /** Point in a section: `share` runs from its bow end to its stern end. */
  inSection(index: number, share: number, x = 0, y = 0): Vector3 {
    const section = this.section(index);
    return this.outOf(section, new Vector3(x, y, (share - 0.5) * section.length));
  }

  /** Middle of the hangar door of a section and the way out of it. */
  doorOf(index: number): { inside: Vector3; middle: Vector3; outside: Vector3 } {
    const section = this.section(index);
    const door = section.doors[0];
    if (!door) throw new Error(`Section ${String(index)} has no door`);
    const z = (door.cell + door.cells / 2) * CELL_LENGTH - section.length / 2;
    const middle = onShell(this.ship.inner, door.side, 0.5, z);
    const beyond = onShell(section.outer, door.side, 0.5, z, 75);
    return {
      inside: this.outOf(section, new Vector3(0, 0, z)),
      middle: this.outOf(section, middle),
      outside: this.outOf(section, beyond),
    };
  }

  /** Changes the line that the way through follows, for example around a blocked part. */
  reroute(points: readonly Vector3[]): void {
    this.passage = this.follow(points);
  }

  step(world: World): void {
    const { player } = world;
    if (player) this.passage.locate(player.position, this.player);
  }

  private follow(points: readonly Vector3[]): Passage {
    // Beams and cables reach into the tunnel: only the strip around the line is surely free.
    const radius = (TUNNEL_APOTHEM + PATH_CLEARANCE) / 2;
    return new Passage(
      points,
      points.map(() => radius),
    );
  }

  private section(index: number): MothershipSection {
    const section = this.ship.sections[index];
    if (!section) throw new Error(`No section ${String(index)}`);
    return section;
  }

  private outOf(section: MothershipSection, local: Vector3): Vector3 {
    const inShip = local
      .applyRotationQuaternionInPlace(section.rotation)
      .addInPlace(section.position);
    return toWorld(this.placement, inShip);
  }
}
