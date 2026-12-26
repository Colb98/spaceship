import type { Camera } from '@babylonjs/core/Cameras/camera';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { HudAim, HudCover, HudMarker, HudState, HudZone, RadarContact } from '@/contracts/hud';
import { PartState, SHIP_PARTS } from '@/contracts/parts';
import type { ShipPartId } from '@/contracts/parts';
import type { Language, Text } from '@/contracts/text';
import { leadPointToRef } from '@/gameplay/ballistics';
import { Boss } from '@/gameplay/enemies/Boss';
import { LeviathanSegment } from '@/gameplay/enemies/LeviathanSegment';
import { Mirage, WardenMirror } from '@/gameplay/enemies/PrismWarden';
import { TempestTwin } from '@/gameplay/enemies/TempestTwins';
import type { Entity } from '@/gameplay/Entity';
import { clamp, forwardToRef, rotationErrorToRef, unrotateToRef } from '@/gameplay/mathUtils';
import { asksForShots } from '@/gameplay/Mission';
import type { Mission } from '@/gameplay/Mission';
import { Station } from '@/gameplay/Station';
import { isHidden } from '@/gameplay/Visibility';
import { hasWeakSpots, OPEN_ARMOUR } from '@/gameplay/weakSpots';
import type { SpotTracker, TrackedSpot } from '@/view/SpotTracker';

import { coverOf } from './covers';
import { statusesOf } from './statuses';
import { ENTITY_NAMES, nameOfZone } from './names';

const RADAR_RANGE = 2600;
const TWINS_NAME: Text = { vi: 'Tempest Twins', en: 'Tempest Twins' };
/** Enemies further away than this get no marker of their own. */
const MARKER_RANGE = 3200;
const EDGE_MARGIN = 42;
/** Brackets in space are never smaller than this, CSS pixels. */
const LEAST_FRAME = 13;
/** The mark of a large enemy hovers this far above its middle: share of its radius, of the view. */
const ABOVE = { hull: 0.72, pixels: 30, view: 0.32 } as const;
/** A covered part is named from this strength on, and until the sign has faded. */
const COVER_FROM = 0.04;
/** Seconds for which the reason is given, for each kind of part. After that the lock says it. */
const REASON_SECONDS = 9;
/** Seconds for which it is given again after a wasted shot. */
const REMINDER_SECONDS = 2.5;
/** On the radar, but too many of them to give each one a marker. */
const UNMARKED: ReadonlySet<string> = new Set([
  'alien_mine',
  'boss_leviathan_body',
  'boss_leviathan_tail',
  'ice_chunk',
  'slag_ball',
]);
/** Walls and flying rocks: neither friend nor foe, so they are no contacts for the radar. */
const SCENERY: ReadonlySet<string> = new Set(['alien_plate', 'boulder']);

/** Fills one HudState object per frame from the simulation, as seen through the camera. */
export class HudStateBuilder {
  readonly state: HudState;
  /** Points out where a storm or a beam cannot reach the ship. */
  showsCover = true;
  private readonly markers: HudMarker[] = [];
  private readonly radar: RadarContact[] = [];
  private readonly viewProjection = new Matrix();
  private readonly cameraForward = new Vector3();
  private width = 1;
  private height = 1;
  /** Used again in every frame. */
  private readonly leadPoint = { x: 0, y: 0, isOnTarget: false };
  private readonly aim: HudAim = { x: 0, y: 0, radius: 0, label: '', isLeft: false };
  private readonly cover: HudCover = { x: 0, y: 0, label: '', reason: '', strength: 0 };
  /** Seconds for which each reason was on screen. */
  private readonly told = new Map<string, number>();
  private lastWasted = 0;
  private wastedAt = -Infinity;
  private lastTime = 0;

  constructor(
    private readonly mission: Mission,
    private readonly camera: Camera,
    public language: Language,
    private readonly spots: SpotTracker | null = null,
  ) {
    this.state = createHudState(this.markers, this.radar);
  }

  /** `width` and `height` are the size of the HUD in CSS pixels. */
  update(width: number, height: number, wallet: { scrap: number; cores: number }): HudState {
    this.width = width;
    this.height = height;
    this.viewProjection.copyFrom(this.camera.getTransformationMatrix());
    this.camera.getDirectionToRef(Vector3.LeftHandedForwardReadOnly, this.cameraForward);
    this.updateShip(wallet);
    this.updateMarkers();
    this.updateRadar();
    this.updateTarget();
    this.updateAim();
    this.updateMission();
    return this.state;
  }

  private text(text: Text): string {
    return text[this.language];
  }

  private updateShip(wallet: { scrap: number; cores: number }): void {
    const { state } = this;
    const { player } = this.mission;
    const { flight, loadout, parts } = player;
    state.speed = player.velocity.length();
    state.maxSpeed = flight.stats.maxSpeed;
    state.boostSpeed = flight.stats.boostSpeed;
    state.throttle = flight.throttle;
    state.isBoosting = flight.isBoosting;
    state.fuel = flight.fuel / flight.stats.fuelCapacity;
    state.heat = player.heat;
    state.isOverheated = player.isOverheated;
    state.dodgeReadiness = 1 - flight.dodgeCooldown / flight.stats.dodgeCooldown;
    for (const part of SHIP_PARTS) state.parts[part] = parts.stateOf(part);
    state.shield = clamp(parts.shield / Math.max(1, parts.shieldSpec?.capacity ?? 1), 0, 1);
    state.repairKits = player.repairKits;
    rotationErrorToRef(flight.aim, player.rotation, error);
    state.shipPitch = error.x;
    state.shipYaw = error.y;
    state.shipRoll = error.z;
    state.primaryWeapon = loadout.primary.id;
    state.ammo = loadout.primary.ammo ?? 'standard';
    state.secondaryWeapon = loadout.secondary.id;
    state.secondaryAmmo = player.secondaryAmmo;
    state.lockProgress = player.targeting.lockProgress;
    state.abilities = player.abilities.map(({ id, readiness, isActive }) => ({
      id,
      readiness,
      isActive,
    }));
    state.scrap = wallet.scrap + player.scrap;
    state.cores = wallet.cores + player.cores;
    state.prompt = player.docking
      ? player.docking.phase === 'service'
        ? 'undock'
        : null
      : player.dockable
        ? 'dock'
        : null;
  }

  private updateMarkers(): void {
    const { mission, markers } = this;
    const { player, world } = mission;
    markers.length = 0;
    const marked = new Set<Entity>();
    for (const entry of mission.markers) {
      const { target, label, spot } = entry;
      if (entry.kind === 'cover' && !(this.showsCover && label)) continue;
      const isPlace = target instanceof Vector3;
      if (!isPlace) {
        // An enemy that is only pointed out keeps the sign of an enemy.
        if (!target.isAlive || (entry.kind === 'target' && target.faction === 'alien')) continue;
        marked.add(target);
      }
      const isLit = entry.cue === 'light';
      const kind = asksForShots(entry) ? 'target' : isLit ? 'lightGoal' : entry.kind;
      const place = isPlace ? target : (spot?.position ?? target.position);
      const marker = this.project(place, kind);
      if (kind === 'target' && !isPlace) marker.frame = this.frameOf(target);
      marker.id = isPlace ? -1 - markers.length : target.id;
      marker.isTargeted = !isPlace && target.id === player.targetId;
      if (label) marker.label = this.text(label);
      if (!isPlace) this.liftAbove(marker, target);
      markers.push(marker);
    }
    for (const entity of world.entities) {
      if (!entity.isAlive || entity === player || marked.has(entity)) continue;
      if (entity.faction !== 'alien' || UNMARKED.has(entity.kind)) continue;
      if (isHidden(world, entity)) continue;
      const isTargeted = entity.id === player.targetId;
      const distance = Vector3.Distance(entity.position, player.position);
      if (distance > MARKER_RANGE && !isTargeted) continue;
      const marker = this.project(entity.position, entity.boundingRadius > 40 ? 'elite' : 'enemy');
      marker.id = entity.id;
      marker.isTargeted = isTargeted;
      this.liftAbove(marker, entity);
      markers.push(marker);
    }
    for (const pickup of world.pickups.active.values()) {
      if (pickup.kind === 'scrap') continue;
      const marker = this.project(pickup.position, 'pickup');
      marker.id = pickup.id;
      markers.push(marker);
    }
    // Red arrows for attacks from outside the view: the one use of that colour in the HUD.
    for (const { id, shape } of world.telegraphs.active) {
      const origin = shape.kind === 'sphere' ? shape.center : shape.origin;
      const marker = this.project(origin, 'danger');
      if (marker.isOnScreen) continue;
      marker.id = -10_000 - id;
      markers.push(marker);
    }
  }

  /** Radius of the brackets in space, 0 while there are none and the display draws its own. */
  private frameOf(entity: Entity): number {
    for (const { entity: owner, presence, girth, distance } of this.spots?.spots ?? NO_SPOTS) {
      if (owner !== entity || presence < 0.5) continue;
      return Math.max(girth * this.pixelsPerMetre(distance), LEAST_FRAME);
    }
    return 0;
  }

  /** What stood in the middle of a large hull would only look like the place to shoot at. */
  private liftAbove(marker: HudMarker, entity: Entity): void {
    if (entity.faction !== 'alien' || !isShownInParts(entity)) return;
    marker.isLarge = true;
    if (!marker.isOnScreen) return;
    const lift = entity.boundingRadius * ABOVE.hull * this.pixelsPerMetre(marker.distance);
    const most = this.height * ABOVE.view;
    marker.y = Math.max(marker.y - Math.min(lift + ABOVE.pixels, most), EDGE_MARGIN);
  }

  private pixelsPerMetre(distance: number): number {
    return this.height / (2 * Math.tan(this.camera.fov / 2) * Math.max(distance, 1));
  }

  private project(position: Vector3, kind: HudMarker['kind']): HudMarker {
    const { width, height } = this;
    position.subtractToRef(this.camera.globalPosition, offset);
    const isAhead = Vector3.Dot(offset, this.cameraForward) > 0;
    Vector3.TransformCoordinatesToRef(position, this.viewProjection, ndc);
    // Behind the camera the picture is mirrored: flip it back to point the arrow correctly.
    const nx = isAhead ? ndc.x : -ndc.x;
    const ny = isAhead ? ndc.y : -ndc.y;
    const sx = (nx * 0.5 + 0.5) * width;
    const sy = (0.5 - ny * 0.5) * height;
    const isOnScreen =
      isAhead &&
      sx > EDGE_MARGIN &&
      sx < width - EDGE_MARGIN &&
      sy > EDGE_MARGIN &&
      sy < height - EDGE_MARGIN;
    return {
      id: 0,
      kind,
      x: sx,
      y: sy,
      isOnScreen,
      edgeAngle: Math.atan2(-ny * height, nx * width),
      distance: Vector3.Distance(position, this.mission.player.position),
      isTargeted: false,
    };
  }

  private updateRadar(): void {
    const { radar, mission } = this;
    const { player, world } = mission;
    radar.length = 0;
    if (player.disrupted > 0) return;
    const add = (id: number, kind: RadarContact['kind'], position: Vector3): void => {
      position.subtractToRef(player.position, offset);
      unrotateToRef(offset, player.flight.aim, offset);
      const distance = offset.length();
      // Things beyond the range stick to the rim, so the way to them stays visible.
      const scale = 1 / Math.max(RADAR_RANGE, distance);
      radar.push({ id, kind, x: offset.x * scale, y: offset.y * scale, z: offset.z * scale });
    };
    for (const entity of world.entities) {
      if (!entity.isAlive || entity === player || isHidden(world, entity)) continue;
      if (SCENERY.has(entity.kind)) continue;
      const kind = this.radarKindOf(entity);
      const distance = Vector3.Distance(entity.position, player.position);
      if (distance > RADAR_RANGE && kind !== 'boss' && kind !== 'station') continue;
      add(entity.id, kind, entity.position);
    }
    for (const marker of mission.markers) {
      const { target, kind } = marker;
      if (kind === 'cover' && !(this.showsCover && marker.label)) continue;
      const isShot = asksForShots(marker);
      if (target instanceof Vector3) add(-1 - radar.length, isShot ? 'target' : kind, target);
    }
  }

  private radarKindOf(entity: Entity): RadarContact['kind'] {
    // The images of the Prism Warden must not give themselves away on the radar.
    if (entity instanceof Boss || entity instanceof Mirage) return 'boss';
    if (entity.faction === 'alien' || UNMARKED.has(entity.kind)) {
      if (entity.boundingRadius > 40) return 'elite';
      return entity.kind === 'alien_mine' ? 'danger' : 'enemy';
    }
    for (const marker of this.mission.markers) {
      if (marker.target === entity && asksForShots(marker)) return 'target';
    }
    return entity instanceof Station ? 'station' : 'ally';
  }

  private updateTarget(): void {
    const { state, mission } = this;
    const { player, world } = mission;
    const { focus } = player.assist;
    const target = world.entity(player.targetId);
    state.leadPoint = null;
    state.targetName = null;
    state.targetZones = NO_ZONES;
    // What the crosshair is on counts more than what was selected. On a large hull it is the part
    // that is marked, or nothing.
    const isMarked = !focus || !isShownInParts(focus.entity) || this.spots?.focus;
    if (focus && isMarked) this.leadTo(focus.lead, focus.isOnTarget);
    if (!target?.isAlive) return;
    const name = ENTITY_NAMES[target.kind];
    state.targetName = name ? this.text(name) : target.kind;
    if (!(target instanceof Boss) && !(target instanceof Mirage))
      state.targetZones = this.zones(target);
    const speed =
      player.loadout.primary.speed +
      Math.max(0, Vector3.Dot(player.velocity, forwardToRef(player.flight.heading, offset)));
    const distance = Vector3.Distance(target.position, player.position);
    if (focus || hasWeakSpots(target) || target.boundingRadius > 40) return;
    if (distance > speed * player.loadout.primary.life) return;
    if (!leadPointToRef(player.position, speed, target.position, target.velocity, lead)) return;
    this.leadTo(lead, false);
  }

  private leadTo(place: Vector3, isOnTarget: boolean): void {
    const { x, y, isOnScreen } = this.project(place, 'enemy');
    if (isOnScreen) this.state.leadPoint = Object.assign(this.leadPoint, { x, y, isOnTarget });
  }

  /** Name of the part under the crosshair, or why it cannot be hurt yet. */
  private updateAim(): void {
    const { state, spots } = this;
    state.aim = null;
    state.cover = null;
    if (!spots) return;
    state.hits = spots.hits;
    state.wasted = spots.wasted;
    const { time } = this.mission.world;
    const seconds = Math.min(time - this.lastTime, 0.1);
    this.lastTime = time;
    if (spots.wasted > this.lastWasted) this.wastedAt = time;
    this.lastWasted = spots.wasted;
    const { focus, covered } = spots;
    if (focus) {
      const { x, y, isOnScreen } = this.project(focus.position, 'enemy');
      if (!isOnScreen) return;
      const radius = focus.girth * this.pixelsPerMetre(focus.distance);
      // Nobody writes across the lead point.
      const isLeft = (state.leadPoint?.x ?? x) > x + radius * 0.5;
      state.aim = Object.assign(this.aim, { x, y, radius, isLeft, label: this.nameOf(focus) });
      return;
    }
    this.cover.strength = spots.coverage;
    if (spots.coverage < COVER_FROM) return;
    if (covered) {
      const { x, y } = this.project(covered.position, 'enemy');
      const reason = this.reasonFor(covered, time, seconds);
      Object.assign(this.cover, { x, y, reason, label: this.nameOf(covered) });
    }
    state.cover = this.cover;
  }

  /** Said until it was read, and again to whoever goes on shooting at the armour. */
  private reasonFor({ entity, part }: TrackedSpot, time: number, seconds: number): string {
    const cover = coverOf(entity, part);
    const told = this.told.get(cover.en) ?? 0;
    this.told.set(cover.en, told + seconds);
    const isDue = told < REASON_SECONDS || time - this.wastedAt < REMINDER_SECONDS;
    return isDue ? this.text(cover) : '';
  }

  private nameOf({ entity, zone }: TrackedSpot): string {
    // The plates around the Warden are one thing with a name of its own.
    const name = entity instanceof WardenMirror ? ENTITY_NAMES[entity.kind] : undefined;
    return this.text(name ?? nameOfZone(zone));
  }

  private zones(entity: Entity): HudZone[] {
    const zones: HudZone[] = [];
    for (const id of entity.parts.ids()) {
      // The shell of a large ship cannot be broken: showing it would only confuse.
      if (id === 'hull' && (entity.boundingRadius > 40 || UNMARKED.has(entity.kind))) continue;
      if (id === 'door') continue;
      const spot = this.spotOf(entity, id);
      const state = entity.parts.stateOf(id);
      const isSoft = !entity.isUntouchable && entity.parts.armourOf(id) <= OPEN_ARMOUR;
      const isExposed = state !== PartState.Broken && (spot?.isOpen ?? isSoft);
      zones.push({
        id,
        label: this.text(nameOfZone(id)),
        state,
        isExposed,
        isShut: state !== PartState.Broken && !isExposed,
        isAimed: spot !== null && spot === this.spots?.focus,
      });
    }
    return zones;
  }

  /** The mark that belongs to a segment of the panel. The joints of the Leviathan are far away. */
  private spotOf(entity: Entity, zone: string): TrackedSpot | null {
    for (const spot of this.spots?.spots ?? NO_SPOTS) {
      const isSame = spot.entity === entity || spot.entity instanceof LeviathanSegment;
      if (isSame && spot.zone === zone) return spot;
    }
    return null;
  }

  /** Two ships, one panel: the hull of each, and which of them the shield leaves open. */
  private twinPanel(twins: readonly TempestTwin[]): HudState['boss'] {
    const zones = twins.map((twin): HudZone => {
      const name = ENTITY_NAMES[twin.kind];
      return {
        id: twin.kind,
        label: name ? this.text(name) : twin.kind,
        state: twin.isDown ? PartState.Broken : twin.parts.stateOf('hull'),
        isExposed: !twin.isShielded && !twin.isDown,
        isShut: twin.isShielded,
        isAimed: this.spots?.focus?.entity === twin,
      };
    });
    const phase = Math.max(1, ...twins.map((twin) => twin.phase));
    return { name: this.text(TWINS_NAME), phase, phases: 3, zones };
  }

  private updateMission(): void {
    const { state, mission } = this;
    const { objective, message, def, world } = mission;
    state.objective = objective && {
      title: this.text(objective.title),
      detail: this.text(objective.detail),
      progress: objective.progress?.() ?? null,
      jobs: objective.jobs.map((job) => ({ ...job, text: this.text(job.text) })),
    };
    state.bonusObjective = {
      title: this.text(def.bonus),
      isDone: mission.bonusDone && !mission.bonusFailed,
      isFailed: mission.bonusFailed,
    };
    state.countdown = mission.deadline === null ? null : Math.max(0, mission.deadline - world.time);
    state.message = message && { speaker: message.speaker, text: this.text(message.text) };
    state.statuses = statusesOf(world);
    state.boss = null;
    const twins = world.entities.filter((entity) => entity instanceof TempestTwin);
    if (twins.length > 0) {
      state.boss = this.twinPanel(twins);
      return;
    }
    for (const entity of world.entities) {
      if (!(entity instanceof Boss) || !entity.isAlive) continue;
      const name = ENTITY_NAMES[entity.kind];
      state.boss = {
        name: name ? this.text(name) : entity.kind,
        phase: Math.max(1, entity.phase),
        phases: entity.phases,
        zones: this.zones(entity),
      };
    }
  }
}

function createHudState(markers: HudMarker[], radar: RadarContact[]): HudState {
  const parts = Object.fromEntries(SHIP_PARTS.map((part) => [part, 0])) as Record<ShipPartId, 0>;
  return {
    speed: 0,
    throttle: 0,
    isBoosting: false,
    fuel: 1,
    heat: 0,
    isOverheated: false,
    dodgeReadiness: 1,
    parts,
    shield: 1,
    repairKits: 0,
    shipPitch: 0,
    shipYaw: 0,
    shipRoll: 0,
    primaryWeapon: '',
    secondaryWeapon: '',
    secondaryAmmo: 0,
    lockProgress: 0,
    abilities: [],
    markers,
    leadPoint: null,
    targetZones: [],
    targetName: null,
    radar,
    objective: null,
    bonusObjective: null,
    countdown: null,
    boss: null,
    message: null,
    prompt: null,
    scrap: 0,
    cores: 0,
  };
}

const isShownInParts = (entity: Entity): boolean => entity.isSectioned || hasWeakSpots(entity);
const NO_ZONES: readonly HudZone[] = [];
const NO_SPOTS: readonly TrackedSpot[] = [];
const error = new Vector3();
const offset = new Vector3();
const lead = new Vector3();
const ndc = new Vector3();
