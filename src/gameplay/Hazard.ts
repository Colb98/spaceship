import type { World } from './World';

/** Something about a place that acts on ships: storms, gravity, spore clouds, portals. */
export interface Hazard {
  /** Selects the look, for example `solarStorm`. */
  readonly kind: string;
  /** False once it is over: the world then drops it. */
  isActive: boolean;
  step(world: World, dt: number): void;
}
