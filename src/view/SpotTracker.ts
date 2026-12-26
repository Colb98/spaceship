import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';
import { Contact, sweepShapes } from '@/gameplay/collision';
import { Boss } from '@/gameplay/enemies/Boss';
import type { Lane } from '@/gameplay/enemies/Boss';
import { LeviathanSegment } from '@/gameplay/enemies/LeviathanSegment';
import { Mirage, PrismWarden, WardenMirror } from '@/gameplay/enemies/PrismWarden';
import type { Entity } from '@/gameplay/Entity';
import { clamp, damp } from '@/gameplay/mathUtils';
import { asksForShots } from '@/gameplay/Mission';
import type { MissionMarker } from '@/gameplay/Mission';
import { isHidden } from '@/gameplay/Visibility';
import { hasWeakSpots, OPEN_ARMOUR, weakSpotsToRef } from '@/gameplay/weakSpots';
import type { WeakSpot } from '@/gameplay/weakSpots';
import type { World } from '@/gameplay/World';

/** Metres from the hull at which parts begin to be marked: a little more than the guns reach. */
const RANGE = 1900;
const FADE_RANGE = 250;
/** Marks at full strength on one enemy. The others stay faint, or a warship would be a garland. */
const MOST_STRONG = 4;
/** Parts whose line of sight is looked at anew in each frame. */
const LOOKS_PER_FRAME = 3;
/** Radians around the crosshair within which a covered part shows that it is shut. */
const COVER_CONE = 0.075;
/** Seconds of looking at a covered part before it answers, and until it is forgotten again. */
const COVER_DELAY = 0.18;
const COVER_HOLD = 0.3;
/** Seconds a part that has just opened keeps calling. */
const CALL_SECONDS = 2.4;
/** Radians around the crosshair in which guns and engines are marked, too. */
const SIDE_CONE = 0.055;
/** Marks closer together than this share of their rings: the better one stays. */
const CROWDED = 0.7;
/** Radius of a small mark, pixels, see `WeakSpotMarks`. */
const LEAST_RING = 13;
/** Large enemies this close to the crosshair are looked at, radians beside their hull. */
const GAZE_CONE = 0.06;
/** Seconds without any part in sight before an arrow shows the way round. */
const LOST_SECONDS = 0.5;
/** Seconds for which a part stays in focus when the crosshair or a wreck slips past. */
const HOLD_SECONDS = 0.14;
/** Girth of the brackets around something harmless, as a share of its bounds. */
const TASK_GIRTH = 0.85;
/** A shot at one side of a thing counts from this many radii of that side on. */
const TASK_NEAR = 1.7;
/** A frame is late by no more than this, seconds. */
const LONGEST_STEP = 0.1;

/** A weak spot as the pilot sees it: what the marks in space and the HUD are drawn from. */
export interface TrackedSpot extends WeakSpot {
  entity: Entity;
  state: PartState;
  /** 0 to 1: fades in when the part comes into play, out when it is gone. */
  presence: number;
  /** 1 in plain sight, 0 behind the hull or a rock. */
  sight: number;
  /** 1 while the crosshair is on it. */
  focus: number;
  /** On the way to the end of the enemy, or the only thing that can be hit at all. */
  isKey: boolean;
  /** 1 for the few that matter now, less for the rest. */
  weight: number;
  /** Seconds since it opened, for the pulse. Infinity when that was before anybody looked. */
  openFor: number;
  /** 1 right after a shot that counted, then falling. */
  hit: number;
  /** Metres from the camera. */
  distance: number;
  /** Radians between it and the crosshair, minus half of its own size. */
  angle: number;
  /** No enemy: the mission asks to shoot it, see `Mission.markTarget`. */
  isTask: boolean;
}

interface Entry extends TrackedSpot {
  isInSight: boolean;
  isWanted: boolean;
  lastFrame: number;
}

/** Around the hull this way, and one of the open parts comes into view. */
export interface WayRound {
  /** At the edge of the hull as the camera sees it. */
  readonly at: Vector3;
  /** Along the picture, unit length. */
  readonly direction: Vector3;
  strength: number;
}

/**
 * Watches the parts of the large enemies that matter now: which can be hit, which are in sight,
 * which one the crosshair is on. It decides what deserves a mark; others only draw.
 */
export class SpotTracker {
  readonly spots: readonly TrackedSpot[];
  /** What a shot fired now is meant for, or null. */
  focus: TrackedSpot | null = null;
  /** A part under the crosshair that nothing gets through to yet, or null. */
  covered: TrackedSpot | null = null;
  /** 0 to 1: how clearly to say that `covered` is shut. */
  coverage = 0;
  /** The way in to a weak spot inside of a boss, or null. */
  lane: Lane | null = null;
  laneOwner: Boss | null = null;
  readonly wayRound: WayRound = { at: new Vector3(), direction: new Vector3(), strength: 0 };
  /** Shots of the player that counted, and those that armour has stopped. */
  hits = 0;
  wasted = 0;
  /** The last enemy that shrugged a shot off, 0 for none. */
  wastedOn = 0;

  /** Marks of the mission. Those that ask for shots get the same brackets as parts of a boss. */
  markers: readonly MissionMarker[] = [];

  private readonly entries: Entry[] = [];
  private readonly spare: Entry[] = [];
  private readonly found: WeakSpot[] = [];
  private frame = 0;
  private cursor = 0;
  private lostFor = 0;
  private held: Entry | null = null;
  private heldFor = 0;
  private shutFor = 0;
  private readonly unsubscribe: () => void;

  constructor(private readonly world: World) {
    this.spots = this.entries;
    this.unsubscribe = world.events.on('hit', ({ targetId, part, sourceId, damage, position }) => {
      const { player } = world;
      if (!player || sourceId !== player.id || damage === 'collision') return;
      const target = world.entity(targetId);
      const task = target && this.taskOf(target);
      if (task) {
        const reach = task.spot ? task.spot.radius * TASK_NEAR : Infinity;
        if (Vector3.Distance(position, task.spot?.position ?? position) > reach) return;
        this.hits++;
        const entry = this.find(target, 'hull');
        if (entry) entry.hit = 1;
        return;
      }
      if (target?.faction !== 'alien' && !(target instanceof LeviathanSegment)) return;
      if (part === undefined) return;
      const { parts } = target;
      if (parts.shield === Infinity || parts.armourOf(part) > OPEN_ARMOUR) {
        this.wasted++;
        this.wastedOn = targetId;
        return;
      }
      this.hits++;
      const entry = this.find(target, part);
      if (entry) entry.hit = 1;
    });
  }

  /**
   * `eye` and `ahead` are the camera, `pixel` the width of one at a metre, `blend` the place
   * between two simulation steps.
   */
  update(eye: Vector3, ahead: Vector3, pixel: number, blend: number, dt: number): void {
    const { world, entries } = this;
    this.frame++;
    this.lane = null;
    const seconds = Math.min(dt, LONGEST_STEP);
    for (const entity of world.entities) {
      if (this.matters(entity, eye, ahead)) this.collect(entity, blend);
    }
    for (const marker of this.markers) this.collectTask(marker, blend);

    let shut: Entry | null = null;
    let closest = COVER_CONE;
    this.holdFocus(seconds);
    for (let i = entries.length - 1; i >= 0; i--) {
      const entry = entries[i];
      if (!entry) continue;
      const isGone = entry.lastFrame !== this.frame;
      entry.position.subtractToRef(eye, way);
      entry.distance = Math.max(way.length(), 1);
      const cos = clamp(Vector3.Dot(way, ahead) / entry.distance, -1, 1);
      entry.angle = Math.max(0, Math.acos(cos) - (entry.radius * 0.5) / entry.distance);
      const isNear = clamp((RANGE + FADE_RANGE - entry.distance) / FADE_RANGE, 0, 1);
      const wanted = isGone || !entry.isOpen ? 0 : isNear;
      entry.presence = damp(entry.presence, wanted, isGone ? 0.08 : 0.14, seconds);
      entry.sight = damp(entry.sight, entry.isInSight ? 1 : 0, 0.12, seconds);
      entry.hit = Math.max(0, entry.hit - seconds / 0.22);
      entry.openFor += seconds;
      if (isGone && entry.presence < 0.02) {
        entries.splice(i, 1);
        this.spare.push(entry);
        continue;
      }
      entry.focus = damp(entry.focus, entry === this.focus ? 1 : 0, 0.05, seconds);
      if (isGone || entry.isOpen || !entry.isWanted || entry.angle >= closest) continue;
      closest = entry.angle;
      shut = entry;
    }
    // What can be shot comes first: the pilot who aims at that needs no other sign.
    this.holdCover(this.focus ? null : shut, seconds);
    this.weigh(eye, pixel, seconds);
    this.look(eye);
    this.findWayRound(eye, ahead, seconds);
  }

  dispose(): void {
    this.unsubscribe();
  }

  /** Bosses always do, others while the pilot is busy with them. */
  private matters(entity: Entity, eye: Vector3, ahead: Vector3): boolean {
    // Asleep, dead for the moment, or out of this world: there is nothing to say about its parts.
    if (!entity.isAlive || entity.isUntouchable || entity.shapes.length === 0) return false;
    const { player } = this.world;
    if (!player?.isAlive || isHidden(this.world, entity)) return false;
    const gap = Vector3.Distance(entity.position, player.position) - entity.boundingRadius;
    if (gap > RANGE) return false;
    entity.position.subtractToRef(eye, way);
    const distance = Math.max(way.length(), 1);
    const angle = Math.acos(clamp(Vector3.Dot(way, ahead) / distance, -1, 1));
    return (
      angle < GAZE_CONE + (entity.boundingRadius * 0.8) / distance ||
      entity instanceof Boss ||
      // Its images must not give themselves away by what is missing.
      entity instanceof Mirage ||
      entity instanceof LeviathanSegment ||
      entity instanceof WardenMirror ||
      entity.id === player.targetId ||
      entity === player.assist.focus?.entity
    );
  }

  private find(entity: Entity, part: string): Entry | undefined {
    for (const entry of this.entries) {
      if (entry.entity === entity && entry.part === part) return entry;
    }
    return undefined;
  }

  /** A crosshair that only sweeps across the hull does not ask anything. */
  private holdCover(shut: Entry | null, seconds: number): void {
    if (shut) {
      this.shutFor = Math.min(this.shutFor + seconds, COVER_DELAY + COVER_HOLD);
      if (this.shutFor >= COVER_DELAY) this.covered = shut;
    } else {
      this.shutFor = this.focus ? 0 : Math.max(0, this.shutFor - seconds);
      const isOver = this.shutFor <= 0 || this.covered?.isOpen === true;
      if (isOver || this.entries.every((entry) => entry !== this.covered)) this.covered = null;
    }
    this.coverage = damp(this.coverage, this.covered ? 1 : 0, 0.1, seconds);
  }

  /** The guns look past every edge again and again: what is said about it must not flicker. */
  private holdFocus(seconds: number): void {
    const aimed = this.aimedAt();
    if (aimed?.lastFrame === this.frame && aimed.isInSight) {
      this.focus = this.held = aimed;
      this.heldFor = 0;
      return;
    }
    this.heldFor += seconds;
    const isGone = this.held?.lastFrame !== this.frame || !this.held.isOpen;
    if (isGone || this.heldFor > HOLD_SECONDS) this.held = null;
    this.focus = this.held;
  }

  /** What the guns are bent onto. Small enemies as a whole: there the closest part is meant. */
  private aimedAt(): Entry | null {
    const focus = this.world.player?.assist.focus;
    if (!focus) return null;
    if (focus.part !== null) return this.find(focus.entity, focus.part) ?? null;
    let closest: Entry | null = null;
    for (const entry of this.entries) {
      if (entry.entity !== focus.entity || !entry.isOpen) continue;
      if (!closest || entry.angle < closest.angle) closest = entry;
    }
    return closest;
  }

  private collect(entity: Entity, blend: number): void {
    Vector3.LerpToRef(entity.previousPosition, entity.position, blend, place);
    Quaternion.SlerpToRef(entity.previousRotation, entity.rotation, blend, turn);
    if (entity instanceof Boss && !this.lane) {
      this.lane = entity.wayIn;
      this.laneOwner = entity;
    }
    if (entity instanceof WardenMirror) {
      // A plate without parts. It gives way while a beam bends on it.
      whole.position.copyFrom(place);
      whole.radius = whole.girth = MIRROR_RADIUS;
      whole.isOpen = entity.lit > 0;
      this.track(entity, whole, false);
      return;
    }
    const spots = weakSpotsToRef(entity, this.found, place, turn);
    for (const spot of spots) spot.isOpen &&= !spot.isVeiled;
    let hasKey = false;
    for (const { isOpen, isKey } of spots) hasKey ||= isOpen && isKey;
    // With nothing else to shoot at every shut part is worth a word, otherwise only the heart.
    for (const spot of spots) {
      const isWanted = spot.isVital || !hasKey;
      // The way to hurt the Warden are its mirrors: its prisms are never more than an extra.
      const isPrism = entity instanceof PrismWarden || entity instanceof Mirage;
      spot.isKey ||= !hasKey && !isPrism;
      this.track(entity, spot, isWanted);
    }
  }

  /** Enemies with parts have marks of their own, on what can be hurt. */
  private isTask(marker: MissionMarker): marker is MissionMarker & { target: Entity } {
    const { target } = marker;
    return !(target instanceof Vector3) && asksForShots(marker) && !hasWeakSpots(target);
  }

  private taskOf(entity: Entity): MissionMarker | undefined {
    return this.markers.find((marker) => marker.target === entity && this.isTask(marker));
  }

  private collectTask(marker: MissionMarker, blend: number): void {
    if (!this.isTask(marker) || !marker.target.isAlive) return;
    const { target, spot } = marker;
    if (spot) whole.position.copyFrom(spot.position);
    else Vector3.LerpToRef(target.previousPosition, target.position, blend, whole.position);
    whole.radius = spot?.radius ?? target.boundingRadius;
    whole.girth = spot?.radius ?? target.boundingRadius * TASK_GIRTH;
    whole.isOpen = true;
    this.track(target, whole, false, true);
  }

  private track(entity: Entity, spot: WeakSpot, isWanted: boolean, isTask = false): void {
    let entry = this.find(entity, spot.part);
    if (!entry) {
      entry = this.spare.pop() ?? createEntry();
      Object.assign(entry, FRESH);
      entry.entity = entity;
      entry.isOpen = spot.isOpen;
      this.entries.push(entry);
    }
    if (spot.isOpen && !entry.isOpen) entry.openFor = 0;
    entry.position.copyFrom(spot.position);
    entry.part = spot.part;
    entry.zone = spot.zone;
    entry.radius = spot.radius;
    entry.girth = spot.girth;
    entry.isOpen = spot.isOpen;
    entry.softness = spot.softness;
    entry.isVital = spot.isVital;
    entry.isKey = spot.isKey;
    entry.isWanted = isWanted;
    entry.isTask = isTask;
    entry.state = entity.parts.stateOf(spot.part);
    entry.lastFrame = this.frame;
  }

  /** The few best targets of each enemy stand out, the rest steps back. */
  private weigh(eye: Vector3, pixel: number, seconds: number): void {
    for (const entry of this.entries) {
      let better = 0;
      let isCrowded = false;
      if (entry.isOpen) {
        const mine = rankOf(entry);
        entry.position.subtractToRef(eye, way).scaleInPlace(1 / entry.distance);
        for (const other of this.entries) {
          if (other === entry || !other.isOpen || !isSameFoe(other.entity, entry.entity)) continue;
          if (rankOf(other) >= mine) continue;
          better++;
          other.position.subtractToRef(entry.position, side);
          const along = Vector3.Dot(side, way);
          const gap = Math.sqrt(Math.max(side.lengthSquared() - along * along, 0));
          const rings = ringOf(entry, pixel) + ringOf(other, pixel);
          isCrowded ||= gap < rings * CROWDED;
        }
      }
      const isCalling = entry.isKey && (entry.openFor < CALL_SECONDS || this.coverage > 0.5);
      let wanted = 1;
      if (entry.focus < 0.5) {
        if (isCrowded) wanted = entry.isKey ? 0.2 : 0;
        else if (!entry.isKey) wanted = entry.angle < SIDE_CONE ? 0.45 : 0;
        else if (!isCalling) wanted = better < MOST_STRONG ? 0.85 : 0.35;
      }
      entry.weight = damp(entry.weight, wanted, 0.18, seconds);
    }
  }

  /** Takes turns: the hull and the rocks in between change slowly enough for that. */
  private look(eye: Vector3): void {
    const { entries, world } = this;
    for (let i = 0; i < Math.min(LOOKS_PER_FRAME, entries.length); i++) {
      this.cursor = (this.cursor + 1) % entries.length;
      const entry = entries[this.cursor];
      if (!entry) continue;
      const { entity, part, position, radius } = entry;
      entry.isInSight = true;
      if (sweepShapes(eye, position, 0, entity.shapes, entity, contact)) {
        const isOwn = contact.part === part || part === 'hull';
        // The very edge of the hull in front of a part still leaves something of it to hit.
        const isClose = Vector3.Distance(contact.point, position) < radius * 1.25;
        if (!isOwn && !isClose) entry.isInSight = false;
      }
      if (entry.isInSight && world.obstacles.sweep(eye, position, 0, contact)) {
        entry.isInSight = false;
      }
    }
  }

  /** All open parts on the far side: which way round is the shortest? */
  private findWayRound(eye: Vector3, ahead: Vector3, seconds: number): void {
    const { wayRound, entries } = this;
    let best: Entry | null = null;
    let bestTurn = -Infinity;
    let isAnyInSight = false;
    const entity = this.engaged();
    for (const entry of entries) {
      if (entry.entity !== entity || !entry.isOpen || !entry.isKey) continue;
      if (entry.lastFrame !== this.frame) continue;
      isAnyInSight ||= entry.isInSight;
      entry.position.subtractToRef(entity.position, side);
      eye.subtractToRef(entity.position, way);
      const turned = Vector3.Dot(side, way) / Math.max(side.length() * way.length(), 1);
      if (turned <= bestTurn) continue;
      bestTurn = turned;
      best = entry;
    }
    const isLost = best !== null && !isAnyInSight && entity !== null;
    this.lostFor = isLost ? this.lostFor + seconds : 0;
    const isShown = this.lostFor > LOST_SECONDS && this.lane === null;
    wayRound.strength = damp(wayRound.strength, isShown ? 1 : 0, 0.15, seconds);
    if (!best || !entity) return;
    // Along the picture, from the middle of the hull towards the part behind it.
    best.position.subtractToRef(entity.position, side);
    ahead.scaleAndAddToRef(-Vector3.Dot(side, ahead), side);
    if (side.lengthSquared() < 1) side.copyFrom(wayRound.direction);
    if (side.lengthSquared() < 1e-3) Vector3.CrossToRef(ahead, Vector3.UpReadOnly, side);
    side.normalize();
    Vector3.LerpToRef(wayRound.direction, side, wayRound.strength < 0.1 ? 1 : 0.1, way);
    if (way.lengthSquared() > 0.01) wayRound.direction.copyFrom(way.normalize());
    // From outside to where the hull begins, in the plane of its middle.
    const { boundingRadius, shapes } = entity;
    wayRound.direction.scaleToRef(boundingRadius * 1.05, way).addInPlace(entity.position);
    if (sweepShapes(way, entity.position, boundingRadius * 0.06, shapes, entity, contact)) {
      wayRound.at.copyFrom(contact.point);
    } else {
      wayRound.direction.scaleToRef(boundingRadius * 0.5, wayRound.at).addInPlace(entity.position);
    }
  }

  /** The enemy the pilot is dealing with. */
  private engaged(): Entity | null {
    const { player } = this.world;
    const target = player?.assist.focus?.entity ?? this.world.entity(player?.targetId ?? 0);
    for (const { entity } of this.entries) if (entity === target) return entity;
    let closest: Entry | null = null;
    for (const entry of this.entries) {
      if (entry.entity instanceof Boss) return entry.entity;
      if (entry.isTask) continue;
      if (!closest || entry.angle < closest.angle) closest = entry;
    }
    return closest?.entity ?? null;
  }
}

/** Smaller is better: in sight, on the way to the heart, close to the crosshair, near. */
const rankOf = ({ isInSight, isKey, focus, angle, distance }: Entry): number =>
  (isInSight ? 0 : 4) + (isKey ? 0 : 2) - focus * 8 + angle + distance / 4000;

/** Radius of the mark on a part, metres. */
const ringOf = ({ girth, distance }: Entry, pixel: number): number =>
  Math.max(girth * 1.15, LEAST_RING * pixel * distance);

/** The links of the Leviathan and the mirrors of the Warden are one enemy with it. */
const isSameFoe = (a: Entity, b: Entity): boolean =>
  a === b || (isLimb(a) && isLimb(b)) || (a instanceof Boss && isLimb(b));

const isLimb = (entity: Entity): boolean =>
  entity instanceof LeviathanSegment || entity instanceof WardenMirror;

const FRESH = {
  presence: 0,
  sight: 0,
  focus: 0,
  weight: 0,
  openFor: 0,
  hit: 0,
  isInSight: true,
} as const;

const createEntry = (): Entry => ({
  ...whole,
  ...FRESH,
  position: new Vector3(),
  entity: null as unknown as Entity,
  state: PartState.Intact,
  distance: 0,
  angle: 0,
  isWanted: false,
  isTask: false,
  lastFrame: 0,
});

/** Metres, a plate of the Warden. */
const MIRROR_RADIUS = 30;

/** Something without parts, marked as one: a plate of the Warden, or a target of the mission. */
const whole: WeakSpot = {
  part: 'hull',
  zone: 'hull',
  position: new Vector3(),
  radius: MIRROR_RADIUS,
  girth: MIRROR_RADIUS,
  isOpen: true,
  isVeiled: false,
  softness: 1,
  isVital: true,
  isKey: true,
};

const contact = new Contact();
const place = new Vector3();
const turn = new Quaternion();
const way = new Vector3();
const side = new Vector3();
