import type { GameEvents } from '@/contracts/events';
import type { Telegraph } from '@/contracts/telegraph';

/** A group of effects that runs inside the frame of the `VfxDirector`, see `addLayer`. */
export interface VfxLayer {
  /** After the frame data is known and before the particles are uploaded. `dt` is simulation time. */
  update(blend: number, dt: number): void;
  /** Draws one invisible instance of everything, so that its shaders compile while loading. */
  warmUp(): void;
  /** Returns true when the layer shows this attack itself, instead of the usual fire. */
  onLanding?(telegraph: Telegraph): boolean;
  /** Returns true when the layer shows this death itself. It then has to call `burstHull`. */
  onExplosion?(event: GameEvents['explosion']): boolean;
  /** Returns true when the layer shows this hit itself. The pilot still feels it. */
  onHit?(event: GameEvents['hit']): boolean;
  /** Returns true when the layer shows itself how this shield goes up or down. */
  onShield?(event: GameEvents['shieldChanged']): boolean;
  /** Returns true when the layer draws this beam itself. */
  onBeam?(event: GameEvents['beamFired']): boolean;
  dispose(): void;
}
