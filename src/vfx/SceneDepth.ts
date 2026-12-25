import type { Camera } from '@babylonjs/core/Cameras/camera';
import { Constants } from '@babylonjs/core/Engines/constants';
import type { Material } from '@babylonjs/core/Materials/material';
import type { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { DepthRenderer } from '@babylonjs/core/Rendering/depthRenderer';
import '@babylonjs/core/Rendering/depthRendererSceneComponent';
import type { Scene } from '@babylonjs/core/scene';

/**
 * Distance of the scene along the view axis in metres, 0 where there is nothing. Smoke fades
 * where it meets a hull, warnings glow where they cut through rock.
 */
export class SceneDepth {
  readonly renderer: DepthRenderer;
  readonly texture: RenderTargetTexture;
  private readonly hidden: Material[] = [];
  private readonly stop: () => void;
  /** Meshes whose shader places the vertices itself, with a material that does the same here. */
  private readonly shaped = new Set<AbstractMesh>();
  /** Those of them that count all the time: they are few and cheap. */
  private readonly standing = new Set<AbstractMesh>();
  /** Only while something needs them: rocks in fog. They cost a draw call per shape. */
  hasShaped = false;

  constructor(
    scene: Scene,
    private readonly camera: Camera,
    /**
     * Chooses the meshes that count. Shaders that place their vertices themselves would leave
     * huge wrong shapes in the picture and cut smoke along straight lines.
     */
    isSolid?: (mesh: AbstractMesh) => boolean,
  ) {
    const engine = scene.getEngine();
    this.renderer = scene.enableDepthRenderer(
      camera,
      false,
      true,
      Constants.TEXTURE_NEAREST_SAMPLINGMODE,
      true,
    );
    this.texture = this.renderer.getDepthMap();
    if (isSolid) {
      this.texture.renderListPredicate = (mesh) =>
        this.shaped.has(mesh) ? this.hasShaped || this.standing.has(mesh) : isSolid(mesh);
    }
    const resized = engine.onResizeObservable.add(() => {
      this.texture.resize({ width: engine.getRenderWidth(), height: engine.getRenderHeight() });
    });
    // The depth renderer skips materials without depth writing, which is what hiding means here.
    const before = this.texture.onBeforeRenderObservable.add(() => {
      for (const material of this.hidden) material.disableDepthWrite = true;
    });
    const after = this.texture.onAfterRenderObservable.add(() => {
      for (const material of this.hidden) material.disableDepthWrite = false;
    });
    this.stop = () => {
      engine.onResizeObservable.remove(resized);
      this.texture.onBeforeRenderObservable.remove(before);
      this.texture.onAfterRenderObservable.remove(after);
    };
  }

  /**
   * Takes in meshes that `isSolid` has to leave out because their shader moves the vertices.
   * `material` has to put them in the same places and write the distance along the view axis.
   * `isStanding` keeps them in the map whatever `hasShaped` says.
   */
  addShaped(meshes: readonly AbstractMesh[], material: Material, isStanding = false): void {
    for (const mesh of meshes) {
      this.shaped.add(mesh);
      if (isStanding) this.standing.add(mesh);
    }
    this.renderer.setMaterialForRendering([...meshes], material);
  }

  /** Leaves out an opaque material whose shader moves the vertices itself. */
  hide(material: Material): void {
    this.hidden.push(material);
  }

  dispose(): void {
    this.stop();
    this.camera.getScene().disableDepthRenderer(this.camera);
  }
}
