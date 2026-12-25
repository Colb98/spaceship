import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';

import type { Hazard } from '@/gameplay/Hazard';
import { FireWave } from '@/gameplay/hazards/FireWave';
import { SolarStorm } from '@/gameplay/hazards/SolarStorm';
import { clamp, damp } from '@/gameplay/mathUtils';
import type { World } from '@/gameplay/World';
import { findShelter } from '@/world/gen/places/solarStorm';
import type { SolarStorm as StormShape } from '@/world/gen/places/solarStorm';
import { SolarStormView } from '@/world/render/places/SolarStormView';
import type { SystemView } from '@/world/render/SystemView';

/** Metres per second at which the fire of a solar storm rushes in. */
const SPEED = 1400;
const REACH = 12_000;
/** The fire keeps its full heat over this share of its thickness. */
const HOT_SHARE = 0.6;
/** Seconds in which the fire dies down once the storm is over. */
const FADE_SECONDS = 2.2;

/**
 * Drives the look of the solar storms and fire waves of the simulation. The front reaches the
 * ship at the very moment the burning starts, and the fire is gone when it is safe again.
 */
export class StormViews {
  /** Heat at the ship, 0 to 1, for shake and sound. */
  heat = 0;
  /** 0 to 1 while a storm is on its way or raging. */
  menace = 0;
  private hazard: Hazard | null = null;
  private view: SolarStormView | null = null;
  private start = 0;
  private startAlong = 0;

  constructor(
    private readonly world: World,
    private readonly scene: Scene,
    private readonly system: SystemView,
  ) {}

  update(dt: number, ship: Vector3): void {
    const hazard = this.world.hazards.find(
      (entry) => entry instanceof SolarStorm || entry instanceof FireWave,
    );
    if (!hazard && !this.view) return;
    if (hazard && hazard !== this.hazard) this.begin(hazard);
    const { view } = this;
    if (!view) return;
    const front =
      this.hazard instanceof SolarStorm
        ? this.solarFront(this.hazard, view.storm, ship, dt)
        : this.waveFront(view.storm);
    view.progress = clamp(
      (front + view.storm.reach) / (2 * view.storm.reach + 3 * view.storm.thickness),
      0,
      1,
    );
    if (!hazard) view.strength = damp(view.strength, 0, FADE_SECONDS / 2, dt);
    view.update(dt, ship);
    this.heat = view.heat;
    this.system.setShelter(view.shelter);
    this.system.setWave(view.storm.direction, view.front, view.storm.thickness, view.strength);
    this.system.glareScale = 1 + view.flare * 1.6;
  }

  dispose(): void {
    this.view?.dispose();
    this.view = null;
  }

  private begin(hazard: SolarStorm | FireWave | Hazard): void {
    this.dispose();
    this.hazard = hazard;
    let storm: StormShape;
    if (hazard instanceof SolarStorm) {
      const thickness = (SPEED * hazard.plan.burn) / HOT_SHARE;
      storm = {
        direction: hazard.sun.scale(-1),
        center: Vector3.Zero(),
        reach: REACH,
        thickness,
      };
    } else if (hazard instanceof FireWave) {
      storm = {
        direction: hazard.direction,
        center: Vector3.Zero(),
        reach: REACH,
        thickness: hazard.depth,
      };
    } else return;
    const blockers = findShelter(this.world.obstacles.all.values(), this.world.bodies);
    this.view = new SolarStormView(this.scene, storm, blockers);
    this.view.strength = 0;
  }

  private solarFront(storm: SolarStorm, shape: StormShape, ship: Vector3, dt: number): number {
    const { view, world } = this;
    if (!view) return -REACH;
    if (storm.phase === 'warning') {
      const left = storm.phaseEndsAt - world.time;
      this.startAlong = Vector3.Dot(ship, shape.direction);
      this.start = storm.phaseEndsAt;
      view.strength = 1;
      this.menace = clamp(1 - left / storm.plan.warning, 0, 1) * 0.6;
      return this.startAlong - SPEED * left;
    }
    this.menace = damp(this.menace, storm.phase === 'burning' ? 1 : 0, 0.8, dt);
    if (storm.phase === 'calm') view.strength = damp(view.strength, 0, FADE_SECONDS / 3, dt);
    if (view.strength < 0.01) return -REACH;
    return this.startAlong + SPEED * (world.time - this.start);
  }

  private waveFront(shape: StormShape): number {
    const { hazard, view, world } = this;
    if (!(hazard instanceof FireWave) || !view) return -REACH;
    if (hazard.isActive) view.strength = 1;
    const { player } = world;
    const lead = player ? hazard.leadOf(player.position) : REACH;
    this.menace = hazard.isActive ? clamp(1 - lead / 3500, 0, 1) : 0;
    return Vector3.Dot(hazard.front, shape.direction);
  }
}
