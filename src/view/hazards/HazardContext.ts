import type { Camera } from '@babylonjs/core/Cameras/camera';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

import type { Entity } from '@/gameplay/Entity';
import { GunFrost } from '@/gameplay/hazards/ColdBreath';
import type { World } from '@/gameplay/World';
import type { ModelInstance } from '@/view/ModelLibrary';
import type { EffectKit } from '@/vfx/EffectKit';
import type { QualityLevel } from '@/vfx/RenderPipeline';
import type { VfxDirector } from '@/vfx/VfxDirector';
import type { VolumeKit } from '@/vfx/VolumeKit';
import type { SkyWindow } from '@/world/render/SkyWindow';

/** What every hazard view works with. */
export interface HazardContext {
  readonly world: World;
  readonly vfx: VfxDirector;
  /** Particles: written once, they live on their own. */
  readonly kit: EffectKit;
  /** Volumes: written anew every frame. */
  readonly volumes: VolumeKit;
  readonly roster: Roster;
  /** Whether the build has a model for this kind of entity. */
  readonly hasModel: (kind: string) => boolean;
  /** A copy of a loaded model for things that are not entities, or null when there is none. */
  readonly createModel: (kind: string) => ModelInstance | null;
  readonly quality: QualityLevel;
  /** Null where nothing needs to be seen from another place, as on test pages. */
  readonly camera: Camera | null;
  /** The sky of the star system as seen from elsewhere, for portals and lenses. */
  readonly window: SkyWindow | null;
  /** Hulls: whatever belongs into the picture behind a portal. */
  readonly isSolid: (mesh: AbstractMesh) => boolean;
}

/** One phenomenon. Reads the simulation every frame and never changes it. */
export interface HazardView {
  /** `now` is the time of the picture, `dt` its distance to the last one in simulation time. */
  update(now: number, dt: number, blend: number): void;
  /** Only for views with batches of their own, see `VfxLayer`. */
  warmUp?(): void;
  dispose?(): void;
}

/** A class of entities, also an abstract one. */
type Kind<T extends Entity> = abstract new (...args: never[]) => T;

/** Living entities sorted by class, so that no view has to search the whole world per frame. */
export class Roster {
  private readonly lists = new Map<Kind<Entity>, Entity[]>();
  private readonly unsubscribe: (() => void)[];

  constructor(private readonly world: World) {
    this.unsubscribe = [
      world.events.on('entitySpawned', ({ entityId }) => {
        const entity = world.entity(entityId);
        if (!entity) return;
        for (const [kind, list] of this.lists) if (entity instanceof kind) list.push(entity);
      }),
      world.events.on('entityRemoved', ({ entityId }) => {
        for (const list of this.lists.values()) {
          const index = list.findIndex(({ id }) => id === entityId);
          if (index >= 0) list.splice(index, 1);
        }
      }),
    ];
  }

  /** The list stays the same object and follows the world. Ask for it once. */
  of<T extends Entity>(kind: Kind<T>): readonly T[] {
    const known = this.lists.get(kind);
    if (known) return known as T[];
    const list = this.world.entities.filter((entity) => entity instanceof kind);
    this.lists.set(kind, list);
    return list as T[];
  }

  dispose(): void {
    for (const stop of this.unsubscribe) stop();
    this.lists.clear();
  }
}

/** Where an entity is in this picture, between two simulation steps. */
export function placeOf(entity: Entity, blend: number, out: Vector3): Vector3 {
  return Vector3.LerpToRef(entity.previousPosition, entity.position, blend, out);
}

export function turnOf(entity: Entity, blend: number, out: Quaternion): Quaternion {
  return Quaternion.SlerpToRef(entity.previousRotation, entity.rotation, blend, out);
}

/** Ice has jammed the guns of the player. The simulation shows it as overheating. */
export function hasGunFrost({ hazards }: World): boolean {
  for (const hazard of hazards) if (hazard instanceof GunFrost && hazard.isActive) return true;
  return false;
}

/** Counts out particles at a steady rate, whatever the frame rate. */
export class Emission {
  private owed = 0;

  /** Number of particles due in this frame. */
  due(perSecond: number, dt: number): number {
    this.owed = Math.min(this.owed + perSecond * dt, 60);
    const count = Math.floor(this.owed);
    this.owed -= count;
    return count;
  }
}
