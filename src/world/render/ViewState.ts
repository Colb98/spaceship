import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

/** What the shaders need to know about the camera. Filled once per rendered frame. */
export class ViewState {
  readonly eye = new Vector3();
  readonly right = new Vector3();
  readonly up = new Vector3();
  readonly forward = new Vector3();
  /** `right` and `up` stretched to the edges of the picture at distance 1. */
  readonly rayRight = new Vector3();
  readonly rayUp = new Vector3();
  /** Tangents of half the field of view. */
  tanX = 1;
  tanY = 1;
  /** Angular size of one pixel in radians. */
  pixel = 0.001;
  /** Height of the picture in pixels at distance 1, to turn sizes into pixels. */
  pixelsPerUnit = 900;
  /** Seconds since the system was created. */
  time = 0;

  read(camera: Camera, engine: AbstractEngine): void {
    const world = camera.getWorldMatrix();
    this.eye.copyFrom(camera.globalPosition);
    Vector3.TransformNormalToRef(Vector3.RightReadOnly, world, this.right);
    Vector3.TransformNormalToRef(Vector3.UpReadOnly, world, this.up);
    Vector3.TransformNormalToRef(Vector3.LeftHandedForwardReadOnly, world, this.forward);
    this.tanY = Math.tan(camera.fov / 2);
    this.tanX = this.tanY * engine.getAspectRatio(camera);
    this.right.scaleToRef(this.tanX, this.rayRight);
    this.up.scaleToRef(this.tanY, this.rayUp);
    const height = engine.getRenderHeight();
    this.pixel = (2 * this.tanY) / height;
    this.pixelsPerUnit = height / (2 * this.tanY);
  }
}
