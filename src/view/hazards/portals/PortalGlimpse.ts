import type { Camera } from '@babylonjs/core/Cameras/camera';
import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera';
import { Constants } from '@babylonjs/core/Engines/constants';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';

import { forwardToRef, rotateToRef } from '@/gameplay/mathUtils';
import { carryPointToRef } from '@/gameplay/PortalSystem';
import type { PortalMouth } from '@/gameplay/PortalSystem';
import type { ObstacleField } from '@/gameplay/ObstacleField';

import type { RockBodies } from '../RockBodies';

/** Hulls further from the exit than this are left out. */
const REACH = 2200;
/** The same for rocks, and the distance from which on a coarse shape is enough. */
const ROCK_REACH = 4200;
const COARSE_FROM = 1300;
/** Rocks that would look smaller than this, radius by distance, are left out. */
const SMALLEST_ROCK = 0.0017;
/** Seconds between two searches for things near the exit. */
const SEARCH_PAUSE = 0.4;
/** Only for the cameras of glimpses: the main camera has no such bit. */
export const GLIMPSE_LAYER = 0x10000000;
/** Clips this far in front of the exit, so that a hull in the doorway is not cut off. */
const DOORWAY = 0.6;
/** Points on the border of the opening that decide which part of the picture it fills. */
const CORNERS = 8;

/**
 * The ships, machines and rocks around the far mouth of a portal, seen from where the camera
 * would stand over there. The picture only covers the part of the view that the opening fills,
 * and has a clear background: the surface of the portal draws the sky behind it.
 */
export class PortalGlimpse {
  readonly texture: RenderTargetTexture;
  /** From a point in front of the camera of the game to the place in the picture. */
  readonly matrix = new Matrix();
  private readonly camera: TargetCamera;
  /** The camera keeps this object, so every glimpse needs its own. */
  private readonly projection = new Matrix();
  private nextSearch = 0;
  private watched: PortalMouth | null = null;
  private isAttached = false;

  constructor(
    private readonly scene: Scene,
    private readonly viewer: Camera,
    size: number,
    samples: number,
    /** Fine shapes for the rocks near the exit, coarse ones for the others. */
    private readonly rocks: readonly [RockBodies, RockBodies],
    /** Meshes with a shader of their own that shows light, and rocks: they need the right eye. */
    private readonly lit: () => readonly ShaderMaterial[],
    private readonly isShown: (mesh: AbstractMesh) => boolean,
  ) {
    this.camera = new TargetCamera('portalCamera', Vector3.Zero(), scene, false);
    this.camera.rotationQuaternion = new Quaternion();
    this.camera.layerMask = 0x0fffffff | GLIMPSE_LAYER;
    this.camera.minZ = viewer.minZ;
    this.camera.maxZ = viewer.maxZ;
    this.texture = new RenderTargetTexture('portalGlimpse', size, scene, {
      generateMipMaps: false,
      type: Constants.TEXTURETYPE_HALF_FLOAT,
      samplingMode: Constants.TEXTURE_BILINEAR_SAMPLINGMODE,
    });
    this.texture.samples = samples;
    this.texture.clearColor = new Color4(0, 0, 0, 0);
    this.texture.activeCamera = this.camera;
    this.texture.ignoreCameraViewport = true;
    this.texture.renderList = [];
    this.texture.onBeforeRenderObservable.add(() => {
      for (const material of this.lit()) material.setVector3('eye', this.camera.globalPosition);
    });
    this.texture.onAfterRenderObservable.add(() => {
      for (const material of this.lit()) material.setVector3('eye', this.viewer.globalPosition);
    });
  }

  /** Takes the picture through `from` in this frame. */
  show(
    { radius, otherRing }: { radius: number; otherRing: readonly AbstractMesh[] },
    from: PortalMouth,
    to: PortalMouth,
    now: number,
    obstacles: ObstacleField,
  ): void {
    const { camera, viewer } = this;
    // The same view, moved and turned with the space that the portal glues together.
    carryPointToRef(from, to, viewer.globalPosition, camera.position);
    Quaternion.InverseToRef(from.rotation, turn);
    to.rotation.multiplyToRef(turn, turn);
    viewer.getWorldMatrix().decompose(undefined, attitude);
    camera.rotationQuaternion ??= new Quaternion();
    turn.multiplyToRef(attitude, camera.rotationQuaternion);
    this.frame(from, radius);
    viewer.getTransformationMatrix().multiplyToRef(crop, this.matrix);
    viewer.getProjectionMatrix().multiplyToRef(crop, this.projection);
    const view = camera.getViewMatrix(true);
    this.cutAtExit(to, view);
    camera.freezeProjectionMatrix(this.projection);

    if (this.watched !== to || now >= this.nextSearch || now < this.nextSearch - 1) {
      this.nextSearch = now + SEARCH_PAUSE;
      this.watched = to;
      this.search(to, otherRing, obstacles);
    }
    this.attach(true);
  }

  hide(): void {
    this.watched = null;
    this.attach(false);
  }

  /** Runs the pass while shaders compile. */
  warmUp(): void {
    this.attach(true);
  }

  dispose(): void {
    this.attach(false);
    this.texture.dispose();
    for (const rocks of this.rocks) rocks.dispose();
    this.camera.dispose();
  }

  private attach(isNeeded: boolean): void {
    if (isNeeded === this.isAttached) return;
    this.isAttached = isNeeded;
    const { customRenderTargets } = this.viewer;
    if (isNeeded) customRenderTargets.push(this.texture);
    else customRenderTargets.splice(customRenderTargets.indexOf(this.texture), 1);
  }

  private search(exit: PortalMouth, ring: readonly AbstractMesh[], obstacles: ObstacleField): void {
    const list = this.texture.renderList;
    if (!list) return;
    list.length = 0;
    for (const mesh of this.scene.meshes) {
      if (!this.isShown(mesh) || ring.includes(mesh)) continue;
      const { boundingSphere } = mesh.getBoundingInfo();
      const gap = Vector3.Distance(boundingSphere.centerWorld, exit.position);
      if (gap - boundingSphere.radiusWorld < REACH) list.push(mesh);
    }
    for (const name of LIGHTS) {
      const mesh = this.scene.getMeshByName(name);
      if (mesh) list.push(mesh);
    }
    this.findRocks(exit, obstacles);
    for (const rocks of this.rocks) {
      for (const mesh of rocks.meshes) if (mesh.isEnabled()) list.push(mesh);
    }
  }

  private findRocks(exit: PortalMouth, obstacles: ObstacleField): void {
    const { position } = this.camera;
    const [fine, coarse] = this.rocks;
    for (const rocks of this.rocks) rocks.begin();
    forwardToRef(exit.rotation, normal);
    exit.position.subtractToRef(position, offset);
    if (Vector3.Dot(offset, normal) < 0) normal.scaleInPlace(-1);
    for (const rock of obstacles.near(exit.position, ROCK_REACH)) {
      if (rock.variant < 0) continue;
      rock.position.subtractToRef(exit.position, offset);
      // Behind the exit nobody looks.
      if (Vector3.Dot(offset, normal) < -rock.radius) continue;
      const distance = offset.length();
      if (rock.radius < distance * SMALLEST_ROCK) continue;
      (distance - rock.radius < COARSE_FROM ? fine : coarse).addObstacle(rock);
    }
    for (const rocks of this.rocks) rocks.end();
  }

  /** Works out the part of the picture that the opening fills, and stretches it to the whole. */
  private frame({ position, rotation }: PortalMouth, radius: number): void {
    const view = this.viewer.getTransformationMatrix();
    let [left, right, low, high] = [1, -1, 1, -1];
    for (let i = 0; i < CORNERS; i++) {
      const angle = (i / CORNERS) * Math.PI * 2;
      // Around the circle, not on it, so that no arc between two corners sticks out.
      const reach = radius * 1.16;
      corner.set(Math.cos(angle) * reach, Math.sin(angle) * reach, 0);
      rotateToRef(corner, rotation, corner).addInPlace(position);
      const { m } = view;
      const w = corner.x * at(m, 3) + corner.y * at(m, 7) + corner.z * at(m, 11) + at(m, 15);
      if (w < this.viewer.minZ) {
        // Partly behind the camera: it fills the view or nearly so.
        [left, right, low, high] = [-1, 1, -1, 1];
        break;
      }
      const x = corner.x * at(m, 0) + corner.y * at(m, 4) + corner.z * at(m, 8) + at(m, 12);
      const y = corner.x * at(m, 1) + corner.y * at(m, 5) + corner.z * at(m, 9) + at(m, 13);
      left = Math.min(left, x / w);
      right = Math.max(right, x / w);
      low = Math.min(low, y / w);
      high = Math.max(high, y / w);
    }
    // A little more than needed: the surface bends the picture.
    const [x0, x1] = widen(left, right);
    const [y0, y1] = widen(low, high);
    const sx = 2 / (x1 - x0);
    const sy = 2 / (y1 - y0);
    Matrix.IdentityToRef(crop);
    crop.setRowFromFloats(0, sx, 0, 0, 0);
    crop.setRowFromFloats(1, 0, sy, 0, 0);
    crop.setRowFromFloats(3, (-(x1 + x0) / 2) * sx, (-(y1 + y0) / 2) * sy, 0, 1);
  }

  /**
   * Makes the exit the near plane of the picture: whatever stands between the camera and the
   * exit over there is not on the way through the portal (Lengyel, oblique view frustum).
   */
  private cutAtExit(exit: PortalMouth, view: Matrix): void {
    const { camera, projection } = this;
    forwardToRef(exit.rotation, normal);
    exit.position.subtractToRef(camera.position, offset);
    let gap = Vector3.Dot(offset, normal);
    if (gap < 0) {
      normal.scaleInPlace(-1);
      gap = -gap;
    }
    // In the doorway itself there is nothing left to cut off.
    if (gap < 4) return;
    Vector3.TransformNormalToRef(normal, view, offset);
    const { x: cx, y: cy, z: cz } = offset;
    const cw = DOORWAY - gap;
    projection.invertToRef(inverse);
    const i = inverse.m;
    const p = projection.m;
    // The plane as the clip space sees it tells which corner lies opposite.
    const clipX = at(i, 0) * cx + at(i, 1) * cy + at(i, 2) * cz + at(i, 3) * cw;
    const clipY = at(i, 4) * cx + at(i, 5) * cy + at(i, 6) * cz + at(i, 7) * cw;
    const [qx, qy] = [Math.sign(clipX), Math.sign(clipY)];
    const farthest = (k: number): number =>
      qx * at(i, k) + qy * at(i, 4 + k) + at(i, 8 + k) + at(i, 12 + k);
    const scale = 2 / (cx * farthest(0) + cy * farthest(1) + cz * farthest(2) + cw * farthest(3));
    if (!Number.isFinite(scale)) return;
    // Only the column for the depth changes.
    [cx, cy, cz, cw].forEach((value, row) => {
      const w = at(p, row * 4 + 3);
      projection.setRowFromFloats(row, at(p, row * 4), at(p, row * 4 + 1), value * scale - w, w);
    });
  }
}

/** Batches of light that belong into the picture: shots on their way out of the portal. */
const LIGHTS = ['projectiles'] as const;

function at(m: ArrayLike<number>, index: number): number {
  return m[index] ?? 0;
}

/** Border of the picture along one axis, never beyond the view and never without width. */
function widen(from: number, to: number): [number, number] {
  const more = (to - from) * 0.06 + 0.02;
  const low = Math.max(-1.08, from - more);
  const high = Math.min(1.08, to + more);
  return high - low > 0.02 ? [low, high] : [-1, 1];
}

const crop = new Matrix();
const inverse = new Matrix();
const turn = new Quaternion();
const attitude = new Quaternion();
const corner = new Vector3();
const normal = new Vector3();
const offset = new Vector3();
