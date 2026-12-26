import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';

import { LivingBody } from '@/gameplay/hazards/LivingBody';
import { WreckPassage } from '@/gameplay/hazards/WreckPassage';
import { clamp } from '@/gameplay/mathUtils';
import type { World } from '@/gameplay/World';
import type { QualityLevel } from '@/vfx/RenderPipeline';
import type { EntityViews } from '@/view/EntityViews';
import type { ModelLibrary } from '@/view/ModelLibrary';
import { LivingTunnelView } from '@/world/render/places/LivingTunnelView';
import { MothershipView } from '@/world/render/places/MothershipView';
import type { PlaceView, Shelter } from '@/world/render/places/PlaceView';
import type { SystemView } from '@/world/render/SystemView';

import { belongsToGraveyard, GraveyardViews } from './GraveyardViews';
import { hasLivingThings, LivingViews } from './LivingViews';

/** Light of the spores on a ship inside a thick cloud. */
const SPORE_LIGHT = new Color3(0.16, 0.5, 0.1);
/** How much brighter the star is inside its own beam, and what its light adds from all sides. */
const BEAM_LIGHT = 3.2;
const BEAM_GLOW = new Color3(0.3, 0.5, 0.75);

/**
 * The special places of a mission on screen: the inside of a giant, a wreck to fly through,
 * clouds of spores, the beam of a neutron star. The mission puts them into the simulation as
 * hazards, and this class gives each of them its view.
 */
export class PlaceViews {
  /** 0 to 1: the breath of a giant or a beam at the ship, for shake and sound. */
  rumble = 0;
  /** Metres per second at which a place carries the ship along, for the camera. */
  wind = 0;
  private readonly shelter: Shelter = { sun: 1, sky: 1, glow: new Color3(0, 0, 0) };

  private constructor(
    private readonly world: World,
    private readonly system: SystemView,
    /** Places with walls, which shade the ship inside. */
    private readonly places: readonly PlaceView[],
    private readonly bodies: readonly LivingTunnelView[],
    private readonly living: LivingViews | null,
    private readonly graveyard: GraveyardViews | null,
  ) {}

  /** Looks at what the mission has placed. `kinds` are the enemies and extras it announces. */
  static async create(
    world: World,
    scene: Scene,
    system: SystemView,
    views: EntityViews,
    library: ModelLibrary,
    kinds: readonly string[],
    quality: QualityLevel,
  ): Promise<PlaceViews> {
    const sun = {
      direction: system.sunDirection,
      color: system.sunLight.diffuse.scale(system.description.star.light),
    };
    const bodies = world.hazards
      .filter((hazard) => hazard instanceof LivingBody)
      .map(
        ({ tunnel, placement }) =>
          new LivingTunnelView(scene, tunnel, placement, sun, system.environment),
      );
    const wrecks = await Promise.all(
      world.hazards
        .filter((hazard) => hazard instanceof WreckPassage)
        .map(({ ship, placement }) =>
          MothershipView.create(scene, ship, placement, sun, undefined, quality),
        ),
    );
    const living = hasLivingThings(kinds) ? new LivingViews(world, scene, system, library) : null;
    const graveyard = belongsToGraveyard(world, kinds)
      ? new GraveyardViews(world, scene, views)
      : null;
    return new PlaceViews(world, system, [...bodies, ...wrecks], bodies, living, graveyard);
  }

  /** `blend` is how far the frame lies between the last two simulation steps. */
  update(blend: number, dt: number, ship: Vector3): void {
    const { places, living, graveyard, shelter, system, world } = this;
    if (places.length === 0 && !living && !graveyard) return;
    for (const body of this.bodies) body.time = world.time;
    for (const place of places) place.update(dt, ship);
    living?.update(blend, dt);
    shelter.sun = 1;
    shelter.sky = 1;
    shelter.glow.set(0, 0, 0);
    for (const { shelter: inside } of places) {
      if (!inside) continue;
      shelter.sun = Math.min(shelter.sun, inside.sun);
      shelter.sky = Math.min(shelter.sky, inside.sky);
      shelter.glow.addToRef(inside.glow, shelter.glow);
    }
    if (living) {
      SPORE_LIGHT.scaleAndAddToRef(living.haze, shelter.glow);
      shelter.sun *= 1 - 0.55 * living.haze;
    }
    this.rumble = 0;
    if (graveyard) {
      // The more of the sky is hidden, the less of the beam comes in.
      graveyard.update(blend, dt, clamp((shelter.sky - 0.5) * 2, 0, 1));
      this.rumble = graveyard.rumble;
      shelter.sun *= 1 + BEAM_LIGHT * graveyard.flash;
      BEAM_GLOW.scaleAndAddToRef(graveyard.flash, shelter.glow);
    }
    system.setShelter(shelter);
    this.wind = 0;
    for (const hazard of world.hazards) {
      if (!(hazard instanceof LivingBody) || !hazard.isPlayerInside) continue;
      this.wind = Math.abs(hazard.wind);
      this.rumble = Math.max(this.rumble, clamp((Math.abs(hazard.wind) - 25) / 170, 0, 1));
    }
  }

  dispose(): void {
    for (const place of this.places) place.dispose();
    this.living?.dispose();
    this.graveyard?.dispose();
  }
}
