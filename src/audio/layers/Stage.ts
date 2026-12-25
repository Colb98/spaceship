import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import type { Telegraph } from '@/contracts/telegraph';
import { closestOnSegmentToRef } from '@/gameplay/collision';
import type { Hazard } from '@/gameplay/Hazard';
import type { Mission } from '@/gameplay/Mission';
import type { World } from '@/gameplay/World';
import { Roster } from '@/view/hazards/HazardContext';

import type { AudioEngine } from '../AudioEngine';

/**
 * Sounds of one theme. Reads the simulation in every frame and never changes it. The optional
 * methods claim an event: the first layer that returns true has made its sound, and nobody else
 * plays the usual one.
 */
export interface SoundLayer {
  update(dt: number): void;
  onHit?(event: GameEvents['hit']): boolean;
  onBlast?(event: GameEvents['blast']): boolean;
  onBeam?(event: GameEvents['beamFired']): boolean;
  onExplosion?(event: GameEvents['explosion']): boolean;
  onPart?(event: GameEvents['partChanged']): boolean;
  onShield?(event: GameEvents['shieldChanged']): boolean;
}

type Kind<T extends Hazard> = abstract new (...args: never[]) => T;

/** What every layer works with: the mission, the engine, and who is there. */
export class Stage {
  readonly world: World;
  readonly roster: Roster;
  /** How dull the world outside sounds in this frame, 0 to 1. Starts anew in every frame. */
  dullness = 0;
  private readonly unsubscribe: (() => void)[] = [];

  constructor(
    readonly mission: Mission,
    readonly audio: AudioEngine,
  ) {
    this.world = mission.world;
    this.roster = new Roster(mission.world);
  }

  on<K extends keyof GameEvents>(type: K, handler: (event: GameEvents[K]) => void): void {
    this.unsubscribe.push(this.world.events.on(type, handler));
  }

  isPlayer(id: number): boolean {
    return id === this.world.player?.id;
  }

  /** Place of the player, which is where one listens from, give or take the camera. */
  get ear(): Vector3 {
    return this.world.player?.position ?? Vector3.ZeroReadOnly;
  }

  distanceTo(place: Vector3): number {
    return Vector3.Distance(this.ear, place);
  }

  hazard<T extends Hazard>(kind: Kind<T>): T | null {
    for (const hazard of this.world.hazards) if (hazard instanceof kind) return hazard;
    return null;
  }

  nearest<T extends { readonly position: Vector3 }>(things: Iterable<T>): T | null {
    let best: T | null = null;
    let least = Infinity;
    for (const thing of things) {
      const gap = Vector3.DistanceSquared(thing.position, this.ear);
      if (gap >= least) continue;
      least = gap;
      best = thing;
    }
    return best;
  }

  /** Where a line passes the player: a beam is heard there and not at its far muzzle. */
  passing(from: Vector3, to: Vector3): Vector3 {
    return this.passingToRef(from, to, new Vector3());
  }

  passingToRef(from: Vector3, to: Vector3, out: Vector3): Vector3 {
    return closestOnSegmentToRef(this.ear, from, to, out);
  }

  /** The same for the volume of a red warning. */
  place({ shape }: Telegraph): Vector3 {
    if (shape.kind === 'sphere') return shape.center.clone();
    return this.passing(shape.origin, shape.origin.add(shape.direction.scale(shape.length)));
  }

  dull(amount: number): void {
    this.dullness = Math.max(this.dullness, amount);
  }

  dispose(): void {
    for (const off of this.unsubscribe) off();
    this.roster.dispose();
  }
}

/** Remembers one value for each thing and tells when it has changed. */
export class Changes<T> {
  private readonly known = new WeakMap<object, T>();

  /** True when the value is another one than last time. The first time it only learns it. */
  of(owner: object, value: T): boolean {
    const isNew = !this.known.has(owner);
    const before = this.known.get(owner);
    if (isNew || before !== value) this.known.set(owner, value);
    return !isNew && before !== value;
  }
}

/** Notices when a condition begins or ends. */
export class Flip {
  constructor(private isOn = false) {}

  /** 1 when it has just begun, -1 when it has just ended, 0 otherwise. */
  to(isOn: boolean): -1 | 0 | 1 {
    if (isOn === this.isOn) return 0;
    this.isOn = isOn;
    return isOn ? 1 : -1;
  }
}
