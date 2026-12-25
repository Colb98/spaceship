import type { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector4 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { InstancedMesh } from '@babylonjs/core/Meshes/instancedMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';

import type { PortalMouth } from '@/gameplay/PortalSystem';
import { HULL_STATE_KIND } from '@/view/materials/HullMaterial';
import type { HullMaterial } from '@/view/materials/HullMaterial';
import { HullTextures } from '@/view/materials/HullTextures';
import type { ModelInstance } from '@/view/ModelLibrary';
import { createPortalRing, MODEL_RADIUS } from '@/world/render/places/PortalView';

/** The solid ring around one mouth of a built portal. */
export interface PortalRing {
  /** `glow` is the strength of its lights, 0 asleep and 1 open. */
  place(mouth: PortalMouth, radius: number, glow: number): void;
  readonly meshes: readonly AbstractMesh[];
  dispose(): void;
}

/**
 * Rings of the built portals: the model of the library when the build has one, otherwise a ring
 * that is put together here once and copied for every mouth.
 */
export class PortalRings {
  private own: { mesh: Mesh; material: HullMaterial; textures: HullTextures } | null = null;

  constructor(
    private readonly scene: Scene,
    private readonly color: Color3,
    private readonly createModel: (kind: string) => ModelInstance | null,
  ) {}

  update(now: number): void {
    if (this.own) this.own.material.time = now;
  }

  create(): PortalRing {
    const model = this.createModel('prop_portal');
    return model ? new ModelRing(model) : new BuiltRing(this.ownMesh());
  }

  dispose(): void {
    if (!this.own) return;
    this.own.mesh.dispose();
    this.own.material.dispose();
    this.own.textures.dispose();
    this.own = null;
  }

  private ownMesh(): Mesh {
    if (!this.own) {
      const textures = new HullTextures(this.scene);
      const { mesh, material } = createPortalRing(this.scene, textures, this.color);
      mesh.isVisible = false;
      this.own = { mesh, material, textures };
    }
    return this.own.mesh;
  }
}

class ModelRing implements PortalRing {
  readonly meshes: readonly AbstractMesh[];

  constructor(private readonly model: ModelInstance) {
    this.meshes = model.root.getChildMeshes();
  }

  place({ position, rotation }: PortalMouth, radius: number, glow: number): void {
    const { root, parts } = this.model;
    root.position.copyFrom(position);
    root.rotationQuaternion ??= new Quaternion();
    root.rotationQuaternion.copyFrom(rotation);
    root.scaling.setAll(radius);
    for (const part of parts.values()) part.setStripGlow(0.08 + 1.1 * glow);
  }

  dispose(): void {
    this.model.dispose();
  }
}

class BuiltRing implements PortalRing {
  readonly meshes: readonly AbstractMesh[];
  private readonly body: InstancedMesh;
  /** Damage, seed, brightness of the strips, brightness of the engines. */
  private readonly hull = new Vector4(0, 0.5, 1, 1);

  constructor(source: Mesh) {
    this.body = source.createInstance('portalRing');
    this.body.instancedBuffers[HULL_STATE_KIND] = this.hull;
    this.body.isPickable = false;
    this.body.rotationQuaternion = new Quaternion();
    this.meshes = [this.body];
  }

  place({ position, rotation }: PortalMouth, radius: number, glow: number): void {
    const { body } = this;
    body.position.copyFrom(position);
    body.rotationQuaternion?.copyFrom(rotation);
    body.scaling.setAll(radius / MODEL_RADIUS);
    this.hull.z = 0.03 + 0.6 * glow;
  }

  dispose(): void {
    this.body.dispose();
  }
}
