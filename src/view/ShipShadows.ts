import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import type { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { EntityView } from './EntityViews';
import { HullMaterial } from './materials/HullMaterial';

/** Half the side of the square around the ship that has shadows, in metres. */
const REACH = 46;
const DEPTH = 420;
const MAP_SIZE = 2048;

/**
 * Sun shadows around the player: the ship shades itself, and stations and large hulls shade it.
 * Everything further away is too small on screen to miss them.
 */
export class ShipShadows {
  private readonly generator: ShadowGenerator;
  private readonly casters = new Map<EntityView, boolean>();
  private readonly position = new Vector3();

  constructor(private readonly light: DirectionalLight) {
    light.autoUpdateExtends = false;
    light.autoCalcShadowZBounds = false;
    light.orthoLeft = -REACH;
    light.orthoRight = REACH;
    light.orthoTop = REACH;
    light.orthoBottom = -REACH;
    light.shadowMinZ = 1;
    light.shadowMaxZ = DEPTH;
    this.generator = new ShadowGenerator(MAP_SIZE, light);
    this.generator.usePercentageCloserFiltering = true;
    this.generator.bias = 0.0016;
    this.generator.normalBias = 0.018;
    this.generator.transparencyShadow = false;
  }

  add(view: EntityView): void {
    // Light passes through an image: that is how the real one can be told.
    if ('castsShadow' in view.entity && view.entity.castsShadow === false) return;
    this.casters.set(view, false);
  }

  remove(view: EntityView): void {
    this.set(view, false);
    this.casters.delete(view);
  }

  update(center: Vector3): void {
    this.light.direction.scaleToRef(-DEPTH / 2, this.position).addInPlace(center);
    this.light.position.copyFrom(this.position);
    for (const view of this.casters.keys()) {
      const reach = view.model.radius + REACH + DEPTH / 2;
      const isNear = Vector3.DistanceSquared(view.model.root.position, center) < reach * reach;
      this.set(view, isNear);
    }
  }

  dispose(): void {
    this.generator.dispose();
  }

  private set(view: EntityView, isCasting: boolean): void {
    if ((this.casters.get(view) ?? false) === isCasting) return;
    this.casters.set(view, isCasting);
    for (const part of view.model.parts.values()) {
      for (const mesh of part.meshes) {
        // Glass would throw the shadow of a wall.
        if (!(mesh.sourceMesh.material instanceof HullMaterial)) continue;
        mesh.sourceMesh.receiveShadows = true;
        if (isCasting) this.generator.addShadowCaster(mesh, false);
        else this.generator.removeShadowCaster(mesh, false);
      }
    }
  }
}
