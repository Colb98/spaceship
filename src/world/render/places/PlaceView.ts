import type { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

/** Light at a point inside a place. `sun` and `sky` are shares from 0 to 1. */
export interface Shelter {
  sun: number;
  sky: number;
  /** Light of the place itself, added to the ship from all sides. */
  glow: Color3;
}

/** A special place of a chapter on screen. */
export interface PlaceView {
  /** Call once per frame. `focus` is the ship of the player. */
  update(dt: number, focus: Vector3): void;
  /** Light at the ship, for `SystemView.setShelter`. */
  readonly shelter?: Readonly<Shelter>;
  dispose(): void;
}
