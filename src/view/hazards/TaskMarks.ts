import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Ring } from '@/gameplay/Derelict';
import { LightBeam } from '@/gameplay/hazards/LightBeam';
import { clamp, damp, smoothstep } from '@/gameplay/mathUtils';
import type { MissionMarker } from '@/gameplay/Mission';
import { ShaftKind } from '@/vfx/LightShafts';
import { RingKind } from '@/vfx/Rings';

import type { HazardContext, HazardView } from './HazardContext';
import { WEAK_GOLD } from './WeakSpotMarks';

/** Rings along a shadow: metres between two of them, and their number. */
const SHADOW = { gap: 46, rings: 4 } as const;
/** From this far on the shadow needs no rings: the sign on the display says enough. */
const SHADOW_RANGE = 1500;
/** Dashes that run along the way that the light should take. */
const DASH = { count: 11, length: 46, radius: 1.7, metresPerSecond: 90 } as const;
/** The dashes end this far in front of their goal, metres. */
const GOAL_GAP = 55;

/** The sign for safety. Nothing else in the game has this green. */
export const COVER_GREEN = new Color3(0.08, 1, 0.42);

/**
 * What the mission asks for, drawn where it is: the shadow that keeps a storm off, the ring to fly
 * through, and the way that a mirror should send the light. What has to be shot gets its gold
 * brackets from `WeakSpotMarks`.
 */
export class TaskMarks implements HazardView {
  /** Turned off by pilots who would rather find cover on their own. */
  showsCover = true;
  private readonly shadow = { place: new Vector3(), axis: new Vector3(0, 0, 1), radius: 0 };
  private cover = 0;
  private astray = 0;

  constructor(
    private readonly context: HazardContext,
    private readonly markers: readonly MissionMarker[],
  ) {}

  update(now: number, dt: number): void {
    this.showCover(now, dt);
    this.showWays();
    this.showLightGoal(now, dt);
  }

  /** The tube of shade behind a rock. It stays for a moment, for its marker comes and goes. */
  private showCover(now: number, dt: number): void {
    const { shadow } = this;
    let isShown = false;
    for (const { kind, target, shadow: found } of this.markers) {
      if (kind !== 'cover' || !found || !(target instanceof Vector3)) continue;
      isShown = this.showsCover;
      if (this.cover < 0.05 || Vector3.Distance(shadow.place, target) > found.radius) {
        shadow.place.copyFrom(target);
        shadow.radius = found.radius;
      } else {
        const share = Math.min(1, dt * 5);
        Vector3.LerpToRef(shadow.place, target, share, shadow.place);
        shadow.radius += (found.radius - shadow.radius) * share;
      }
      shadow.axis.copyFrom(found.axis);
      break;
    }
    this.cover = damp(this.cover, isShown ? 1 : 0, isShown ? 0.25 : 0.5, dt);
    if (this.cover < 0.02) return;
    const { volumes, kit } = this.context;
    const far = Vector3.Distance(kit.frame.eye, shadow.place);
    const near = 1 - smoothstep(SHADOW_RANGE * 0.7, SHADOW_RANGE, far);
    if (near <= 0) return;
    // They drift the way the storm blows: whoever is behind the first one is safe.
    const drift = (now * 0.22) % 1;
    for (let i = 0; i < SHADOW.rings; i++) {
      const along = i + drift;
      const fade = Math.sin((along / SHADOW.rings) * Math.PI);
      shadow.axis.scaleToRef((along - 1) * SHADOW.gap, at).addInPlace(shadow.place);
      const power = this.cover * near * fade * 0.85;
      volumes.rings.add(RingKind.Line, at, shadow.axis, shadow.radius, COVER_GREEN, power, 0.014);
    }
    const beat = 0.8 + 0.2 * Math.sin(now * 3);
    const power = this.cover * near * beat;
    volumes.rings.add(
      RingKind.Dashes,
      shadow.place,
      shadow.axis,
      shadow.radius,
      COVER_GREEN,
      power,
      0.02,
    );
  }

  /** Arrows on the rim of a ring: the task is to fly through it, not up to it. */
  private showWays(): void {
    const { volumes } = this.context;
    for (const { cue, target } of this.markers) {
      if (cue !== 'through' || !(target instanceof Ring) || !target.isAlive) continue;
      const radius = target.radius * 0.9;
      volumes.rings.add(RingKind.Gate, target.position, target.axis, radius, WAY_AMBER, 0.9, 0.02);
    }
  }

  /** Where the mirror should send its light. The dashes run there from the mirror. */
  private showLightGoal(now: number, dt: number): void {
    const { world, volumes } = this.context;
    let light: LightBeam | null = null;
    for (const hazard of world.hazards) if (hazard instanceof LightBeam) light = hazard;
    const mirror = light?.isActive ? light.astray : null;
    const goal = mirror?.lightGoal ?? null;
    let isAsked = false;
    for (const { target } of this.markers) isAsked ||= target === mirror;
    this.astray = damp(this.astray, goal && isAsked ? 1 : 0, 0.3, dt);
    if (!mirror || !goal || this.astray < 0.02) return;
    goal.subtractToRef(mirror.position, way);
    const length = way.length() - GOAL_GAP;
    way.normalize();
    const gap = length / DASH.count;
    const run = ((now * DASH.metresPerSecond) / gap) % 1;
    for (let i = 0; i < DASH.count; i++) {
      const along = (i + run) * gap;
      const share = along / length;
      const power = this.astray * smoothstep(0, 0.08, share) * smoothstep(1, 0.94, share);
      way.scaleToRef(along, at).addInPlace(mirror.position);
      const { radius } = DASH;
      volumes.shafts.add(
        ShaftKind.Ray,
        at,
        way,
        Math.min(DASH.length, clamp(length - along, 1, DASH.length)),
        radius,
        radius,
        WEAK_GOLD,
        power * 2.6,
        0,
        i * 0.7,
      );
    }
    way.scaleToRef(length, at).addInPlace(mirror.position);
    const { rings } = volumes;
    rings.add(RingKind.Inwards, at, way, 62, WEAK_GOLD, this.astray * 0.8, 0.016, (now * 0.5) % 1);
    rings.add(RingKind.Iris, at, way, 40, WEAK_GOLD, this.astray * 0.7, 0.02, 0.6);
  }
}

const WAY_AMBER = new Color3(1, 0.72, 0.3);
const at = new Vector3();
const way = new Vector3();
