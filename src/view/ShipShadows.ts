import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import type { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';

import type { EntityView } from './EntityViews';
import { HullMaterial } from './materials/HullMaterial';
import type { ModelPart } from './ModelLibrary';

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
  /** Parts that throw a shadow right now, by view. Null: the view was not close enough so far. */
  private readonly casters = new Map<EntityView, Set<ModelPart> | null>();
  private readonly position = new Vector3();
  private readonly away = new Vector3();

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
    this.casters.set(view, null);
  }

  remove(view: EntityView): void {
    for (const part of this.casters.get(view) ?? []) this.setCasting(part, false);
    this.casters.delete(view);
  }

  update(center: Vector3): void {
    this.light.direction.scaleToRef(-DEPTH / 2, this.position).addInPlace(center);
    this.light.position.copyFrom(this.position);
    for (const [view, known] of this.casters) {
      const reach = view.model.radius + REACH + DEPTH / 2;
      const isNear = Vector3.DistanceSquared(view.model.root.position, center) < reach * reach;
      if (!isNear && !known?.size) continue;
      const casting = known ?? this.receive(view);
      // A boss is hundreds of metres long, the lit square 92: most of its parts are never in it.
      for (const part of view.model.parts.values()) {
        const radius = part.radius * view.model.root.scaling.x;
        const isCasting = isNear && this.isAboveShip(part.node, radius, center);
        if (casting.has(part) === isCasting) continue;
        if (isCasting) casting.add(part);
        else casting.delete(part);
        this.setCasting(part, isCasting);
      }
    }
  }

  dispose(): void {
    this.generator.dispose();
  }

  /** Whether the light passes the part on its way to the square around the ship. */
  private isAboveShip(node: TransformNode, radius: number, center: Vector3): boolean {
    const { away, light } = this;
    node.getAbsolutePosition().subtractToRef(center, away);
    const along = Vector3.Dot(away, light.direction);
    if (Math.abs(along) > DEPTH / 2 + radius) return false;
    const reach = REACH * Math.SQRT2 + radius;
    return away.lengthSquared() - along * along < reach * reach;
  }

  private receive(view: EntityView): Set<ModelPart> {
    for (const part of view.model.parts.values()) {
      for (const { sourceMesh } of part.meshes) {
        if (sourceMesh.material instanceof HullMaterial) sourceMesh.receiveShadows = true;
      }
    }
    const casting = new Set<ModelPart>();
    this.casters.set(view, casting);
    return casting;
  }

  private setCasting(part: ModelPart, isCasting: boolean): void {
    for (const mesh of part.meshes) {
      // Glass would throw the shadow of a wall.
      if (!(mesh.sourceMesh.material instanceof HullMaterial)) continue;
      if (isCasting) this.generator.addShadowCaster(mesh, false);
      else this.generator.removeShadowCaster(mesh, false);
    }
  }
}
