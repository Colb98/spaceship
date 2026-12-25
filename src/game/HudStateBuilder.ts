import type { Camera } from '@babylonjs/core/Cameras/camera';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { HudMarker, HudState, HudZone, RadarContact } from '@/contracts/hud';
import { PartState, SHIP_PARTS } from '@/contracts/parts';
import type { ShipPartId } from '@/contracts/parts';
import type { Language, Text } from '@/contracts/text';
import { leadPointToRef } from '@/gameplay/ballistics';
import { Boss } from '@/gameplay/enemies/Boss';
import { Mirage } from '@/gameplay/enemies/PrismWarden';
import { TempestTwin } from '@/gameplay/enemies/TempestTwins';
import type { Entity } from '@/gameplay/Entity';
import { clamp, forwardToRef, rotationErrorToRef, unrotateToRef } from '@/gameplay/mathUtils';
import type { Mission } from '@/gameplay/Mission';
import { Station } from '@/gameplay/Station';
import { isHidden } from '@/gameplay/Visibility';

import { statusesOf } from './statuses';
import { ENTITY_NAMES, ZONE_NAMES } from './names';

const RADAR_RANGE = 2600;
const TWINS_NAME: Text = { vi: 'Tempest Twins', en: 'Tempest Twins' };
/** Enemies further away than this get no marker of their own. */
const MARKER_RANGE = 3200;
const EDGE_MARGIN = 42;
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
  private readonly markers: HudMarker[] = [];
  private readonly radar: RadarContact[] = [];
  private readonly viewProjection = new Matrix();
  private readonly cameraForward = new Vector3();
  private width = 1;
  private height = 1;

  constructor(
    private readonly mission: Mission,
    private readonly camera: Camera,
    public language: Language,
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
    for (const { target, kind, label } of mission.markers) {
      const isPlace = target instanceof Vector3;
      if (!isPlace) {
        if (!target.isAlive) continue;
        marked.add(target);
      }
      const marker = this.project(isPlace ? target : target.position, kind);
      marker.id = isPlace ? -1 - markers.length : target.id;
      marker.isTargeted = !isPlace && target.id === player.targetId;
      if (label) marker.label = this.text(label);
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
      const kind: RadarContact['kind'] =
        // The images of the Prism Warden must not give themselves away on the radar.
        entity instanceof Boss || entity instanceof Mirage
          ? 'boss'
          : entity.faction === 'alien' || UNMARKED.has(entity.kind)
            ? entity.boundingRadius > 40
              ? 'elite'
              : entity.kind === 'alien_mine'
                ? 'danger'
                : 'enemy'
            : entity instanceof Station
              ? 'station'
              : 'ally';
      const distance = Vector3.Distance(entity.position, player.position);
      if (distance > RADAR_RANGE && kind !== 'boss' && kind !== 'station') continue;
      add(entity.id, kind, entity.position);
    }
    for (const { target, kind } of mission.markers) {
      if (target instanceof Vector3) add(-1 - radar.length, kind, target);
    }
  }

  private updateTarget(): void {
    const { state, mission } = this;
    const { player, world } = mission;
    const target = world.entity(player.targetId);
    state.leadPoint = null;
    state.targetName = null;
    state.targetZones = NO_ZONES;
    if (!target?.isAlive) return;
    const name = ENTITY_NAMES[target.kind];
    state.targetName = name ? this.text(name) : target.kind;
    if (!(target instanceof Boss) && !(target instanceof Mirage))
      state.targetZones = this.zones(target);
    const speed =
      player.loadout.primary.speed +
      Math.max(0, Vector3.Dot(player.velocity, forwardToRef(player.flight.heading, offset)));
    const distance = Vector3.Distance(target.position, player.position);
    if (distance > speed * player.loadout.primary.life || target.boundingRadius > 40) return;
    if (!leadPointToRef(player.position, speed, target.position, target.velocity, lead)) return;
    const marker = this.project(lead, 'enemy');
    if (marker.isOnScreen) state.leadPoint = { x: marker.x, y: marker.y };
  }

  private zones(entity: Entity): HudZone[] {
    const zones: HudZone[] = [];
    for (const id of entity.parts.ids()) {
      // The shell of a large ship cannot be broken: showing it would only confuse.
      if (id === 'hull' && (entity.boundingRadius > 40 || UNMARKED.has(entity.kind))) continue;
      if (id === 'door') continue;
      const name = ZONE_NAMES[id.replace(/_\d+$/, '')];
      const number = /_(\d+)$/.exec(id)?.[1];
      zones.push({
        id,
        label: `${name ? this.text(name) : id}${number ? ` ${number}` : ''}`,
        state: entity.parts.stateOf(id),
        isExposed: entity.parts.armourOf(id) < 0.5,
      });
    }
    return zones;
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

const NO_ZONES: readonly HudZone[] = [];
const error = new Vector3();
const offset = new Vector3();
const lead = new Vector3();
const ndc = new Vector3();
