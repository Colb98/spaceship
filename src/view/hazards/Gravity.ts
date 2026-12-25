import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { TurningGravity } from '@/gameplay/hazards/TurningGravity';
import { clamp, damp, smoothstep } from '@/gameplay/mathUtils';
import { mouthAt } from '@/gameplay/PortalSystem';
import { FallingDust } from '@/vfx/FallingDust';
import type { QualityLevel } from '@/vfx/RenderPipeline';
import type { GravityWell } from '@/world/gen/places/portal';
import { GravityWellView } from '@/world/render/places/GravityWellView';

import { placeOf } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';

/** Seconds before a turn from which on the arrowheads fly. */
const NOTICE = 4;
/** Pull at which the marks at the ship are at their brightest, metres per second squared. */
const FULL_PULL = 70;
/** Places of the marks around the ship, metres. */
const MARKS = [10, 12.2, 14.4] as const;
const DENSITY: Readonly<Record<QualityLevel, number>> = { low: 0.4, medium: 0.7, high: 1 };
const WELL_REACH = 620;

/**
 * Gravity that turns. Everything loose falls with the pull. Before it turns, arrowheads of
 * light run ahead through the whole place, and marks at the ship count down to the moment.
 */
export class Gravity implements HazardView {
  private readonly dust: FallingDust;
  private readonly source: GravityWell = {
    position: new Vector3(),
    core: 17,
    reach: WELL_REACH,
    strength: 1,
  };
  private readonly well: GravityWellView | null;
  private presence = 0;
  private notice = 0;
  private wellPower = 0;
  private lastTurn = -1;

  constructor(private readonly context: HazardContext) {
    const { vfx, window, quality } = context;
    this.dust = new FallingDust(vfx.frame, DENSITY[quality]);
    this.well = window
      ? new GravityWellView(vfx.frame.scene, this.source, window, new Color3(0.45, 0.75, 1))
      : null;
    if (this.well) this.well.strength = 0;
  }

  update(now: number, dt: number, blend: number): void {
    const { world, vfx, kit } = this.context;
    let gravity: TurningGravity | null = null;
    for (const hazard of world.hazards) {
      if (hazard instanceof TurningGravity && hazard.isActive) gravity = hazard;
    }
    const { eye } = kit.frame;
    pull.setAll(0);
    let wanted = 0;
    if (gravity) {
      gravity.pullAtToRef(eye, pull);
      // Also shows while nothing pulls: dust that hangs still says that the turn is under way.
      const reach = Vector3.Distance(eye, gravity.center) / gravity.radius;
      wanted = clamp((1.05 - reach) / 0.2, 0, 1);
      if (!gravity.turn && gravity.pull.lengthSquared() < 1) wanted *= 0.35;
    }
    this.presence = damp(this.presence, wanted, 0.5, dt);
    this.dust.update(pull, this.presence, dt);

    const turn = gravity?.turn ?? null;
    const left = turn ? turn.startsAt - now : -1;
    const isComing = turn !== null && left > 0 && turn.strength > 1;
    this.notice = damp(this.notice, isComing ? wanted : 0, isComing ? 0.25 : 0.12, dt);
    const haste = turn ? smoothstep(NOTICE, 0, left) : 0;
    if (turn) {
      if (turn.well) turn.well.subtractToRef(eye, next).normalize();
      else next.copyFrom(turn.direction);
    }
    this.dust.announce(next, this.notice * (0.4 + 0.9 * haste), haste, dt);
    this.showMarks(gravity, haste, now, blend);
    this.showWell(gravity, dt);

    // The moment itself is felt: the pull lets go of the ship and takes hold from elsewhere.
    if (turn && left <= 0 && this.lastTurn !== turn.startsAt) {
      this.lastTurn = turn.startsAt;
      if (wanted > 0.1 && turn.strength > 1) {
        vfx.jolt({ shake: 0.45, aberration: 0.5, rush: 0.25, direction: next });
        kit.distortion?.shock(vfx.birth, eye, kit.frame.eyeVelocity, 200, 12, 0.9, 0.5, 0.2);
      }
    }
  }

  warmUp(): void {
    this.dust.warmUp();
    if (!this.well) return;
    this.well.strength = 0.001;
    this.well.update(0, Vector3.ZeroReadOnly);
  }

  dispose(): void {
    this.dust.dispose();
    this.well?.dispose();
  }

  /** Chevrons beside the ship: cold ones for the pull of now, gold ones for the one to come. */
  private showMarks(
    gravity: TurningGravity | null,
    haste: number,
    now: number,
    blend: number,
  ): void {
    const { world, kit } = this.context;
    const { player } = world;
    if (!gravity || !player?.isAlive || player.docking) return;
    placeOf(player, blend, ship);
    kit.frame.eye.subtractToRef(ship, toEye).normalize();
    gravity.pullAtToRef(ship, pull);
    const strength = pull.length();
    if (strength > 4) {
      pull.scaleInPlace(1 / strength);
      const run = (now * (0.7 + strength * 0.012)) % 1;
      for (const [i, place] of MARKS.entries()) {
        // They run outwards one after the other, faster the stronger it pulls.
        const wave = 0.35 + 0.65 * Math.max(0, Math.cos((run - i / 3) * Math.PI * 2)) ** 2;
        this.chevron(pull, place, NOW, Math.min(1, strength / FULL_PULL) * 2.6 * wave);
      }
    }
    if (this.notice < 0.02) return;
    const { turn } = gravity;
    if (!turn) return;
    if (turn.well) turn.well.subtractToRef(ship, next).normalize();
    for (const [i, place] of MARKS.entries()) {
      // One more for every third of the time that has passed, and all of them beat at the end.
      const filled = clamp(haste * 3 - i, 0, 1);
      const beat = haste > 0.75 ? 0.65 + 0.35 * Math.sin(now * 26) : 1;
      this.chevron(next, place + 1, SOON, this.notice * (0.5 + 3.6 * filled * beat));
    }
  }

  private chevron(direction: Vector3, distance: number, color: Color3, power: number): void {
    const { threads } = this.context.volumes;
    Vector3.CrossToRef(direction, toEye, side);
    // Seen from the front or the back an arrow is a cross; fade it before it gets there.
    const across = side.length();
    if (across < 0.05) return;
    side.scaleInPlace(1.75 / across);
    const shown = power * Math.min(1, across * 2.2);
    direction.scaleToRef(distance, tip).addInPlace(ship);
    for (const sign of [-1, 1]) {
      side.scaleToRef(sign, end).addInPlace(tip);
      direction.scaleAndAddToRef(-1.05, end);
      threads.style(MARK_WIDTH, 0, 0, 0, 1000).add(tip, end, color, shown);
    }
  }

  /** A place that everything falls into: the sky bends around it. */
  private showWell(gravity: TurningGravity | null, dt: number): void {
    const { well } = this;
    if (!well) return;
    const place = gravity?.well ?? null;
    const wanted = place && gravity ? clamp(gravity.pull.length() / 50, 0, 1) : 0;
    this.wellPower = damp(this.wellPower, wanted, 0.7, dt);
    if (place) {
      this.source.position.copyFrom(place);
      // In the middle of a rift there is already something to see.
      const isRift = mouthAt(this.context.world, place, 30) !== null;
      well.hasLens = !isRift;
      this.source.core = isRift ? 40 : 17;
    }
    well.strength = this.wellPower < 0.01 ? 0 : this.wellPower;
    well.update(dt, this.context.kit.frame.eye);
  }
}

const NOW = new Color3(0.3, 0.85, 1);
const SOON = new Color3(1, 0.72, 0.28);
const MARK_WIDTH = 0.045;
const pull = new Vector3();
const next = new Vector3(0, -1, 0);
const ship = new Vector3();
const toEye = new Vector3();
const side = new Vector3();
const tip = new Vector3();
const end = new Vector3();
