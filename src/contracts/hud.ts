import type { PartState, ShipPartId } from './parts';

/** Something the HUD marks in the world. Screen positions are in CSS pixels. */
export interface HudMarker {
  id: number;
  kind:
    | 'enemy'
    | 'elite'
    | 'boss'
    /** A place to fly to. */
    | 'objective'
    /** Something harmless that has to be shot. */
    | 'target'
    /** What the light of a lighthouse has to reach. Shots do nothing to it. */
    | 'lightGoal'
    /** A place where a storm or a beam cannot reach the ship. */
    | 'cover'
    | 'station'
    | 'pickup'
    | 'ally'
    | 'danger';
  x: number;
  y: number;
  /** False when behind the camera or outside the frame: draw an arrow at the edge instead. */
  isOnScreen: boolean;
  /** Direction from the screen centre for the edge arrow, radians, 0 right, clockwise. */
  edgeAngle: number;
  /** Metres. */
  distance: number;
  isTargeted: boolean;
  label?: string;
  /** Has parts of its own to aim at: the mark stands above it and frames nothing. */
  isLarge?: boolean;
  /** Gold brackets in space are around it already, this many CSS pixels wide from the middle. */
  frame?: number;
}

/** One dot on the radar, in the frame of the pilot: x right, y up, z ahead, from -1 to 1. */
export interface RadarContact {
  id: number;
  kind: HudMarker['kind'];
  x: number;
  y: number;
  z: number;
}

/** Condition of a named part of the target or boss. */
export interface HudZone {
  id: string;
  label: string;
  state: PartState;
  /** Shot at this right now is worthwhile: open core, weak spot. */
  isExposed: boolean;
  /** Nothing gets through to it yet. */
  isShut?: boolean;
  /** The crosshair is on it. */
  isAimed?: boolean;
}

/** The part of a large enemy that the next shot is meant for. */
export interface HudAim {
  x: number;
  y: number;
  /** Of the ring around it, CSS pixels. */
  radius: number;
  label: string;
  /** On the left there is room for the name, on the right stands something else. */
  isLeft: boolean;
}

/** A part under the crosshair that armour still covers. */
export interface HudCover {
  x: number;
  y: number;
  label: string;
  /** What has to go first, in a few words. Empty once that was said often enough. */
  reason: string;
  /** 0 to 1. */
  strength: number;
}

export interface HudAbility {
  /** Icon and name key, for example `emp`. */
  id: string;
  /** 0 just used, 1 ready. */
  readiness: number;
  isActive: boolean;
}

export interface HudMessage {
  /** Portrait and name key, for example `commander`. */
  speaker: string;
  text: string;
}

/** One of several jobs of an objective. */
export interface HudJob {
  /** What to do there: fly to it, shoot at it, or only wait. */
  cue: 'fly' | 'shoot' | 'wait';
  text: string;
  /** For example `1/3`. */
  count: string;
  isDone: boolean;
}

/** Short sign about the situation of the ship, for example `shade`. */
export interface HudStatus {
  /** Text key, `status.<id>`. */
  id: string;
  /** Safe, needs attention, or a rule of the place that is simply good to know. */
  tone: 'good' | 'alert' | 'info';
  /** 0 to 1 when something runs out or fills up, otherwise null. */
  level: number | null;
}

/** The list of keys at the right edge: which lines apply now, and which are in use. */
export interface HudKeys {
  /** Ids of lines, from top to bottom, for example `boost`. */
  lines: readonly string[];
  /** Lines whose control was used since the last frame. */
  used: ReadonlySet<string>;
}

/**
 * Everything the HUD shows, refreshed every frame by the game and only read by the HUD.
 * There is deliberately no health number: ship condition is `parts` and `shield` only.
 */
export interface HudState {
  /** Metres per second. */
  speed: number;
  /** Ends of the speed scale: full throttle and full boost. Left out, the base hull is used. */
  maxSpeed?: number;
  boostSpeed?: number;
  throttle: number;
  isBoosting: boolean;
  /** 0 to 1. */
  fuel: number;
  heat: number;
  isOverheated: boolean;
  /** 0 just dodged, 1 ready. */
  dodgeReadiness: number;

  parts: Record<ShipPartId, PartState>;
  /** 0 to 1. */
  shield: number;
  repairKits: number;
  /** Attitude of the ship relative to the camera, radians, for the hologram. */
  shipPitch: number;
  shipYaw: number;
  shipRoll: number;

  primaryWeapon: string;
  /** Kind of ammunition in the primary weapon, for example `thermal`. */
  ammo?: string;
  secondaryWeapon: string;
  secondaryAmmo: number;
  /** 0 to 1 while the missile lock builds up, 1 when locked. */
  lockProgress: number;
  abilities: readonly (HudAbility | null)[];

  markers: readonly HudMarker[];
  /** Where to aim to hit the target, or null. `isOnTarget` when a shot fired now would hit. */
  leadPoint: { x: number; y: number; isOnTarget?: boolean } | null;
  aim?: HudAim | null;
  cover?: HudCover | null;
  /** Shots of the player that counted, and shots that armour has stopped, since the start. */
  hits?: number;
  wasted?: number;
  /** Condition of the selected target, empty when there is none. */
  targetZones: readonly HudZone[];
  targetName: string | null;
  radar: readonly RadarContact[];

  objective: {
    title: string;
    detail: string;
    progress: number | null;
    /** Several jobs at once, each with the sign that its marks in space carry. */
    jobs?: readonly HudJob[];
  } | null;
  bonusObjective: { title: string; isDone: boolean; isFailed: boolean } | null;
  /** Seconds left, or null when the mission has no clock. */
  countdown: number | null;
  boss: { name: string; phase: number; phases: number; zones: readonly HudZone[] } | null;
  message: HudMessage | null;
  /** Signs under the crosshair, most important first. */
  statuses?: readonly HudStatus[];
  /** Text key of a short action hint, for example `dock`. */
  prompt: string | null;
  /** One line that explains a control in the moment it is needed. Signs are written `{dodge}`. */
  hint?: string | null;
  /** The view goes backwards: the crosshair means nothing now. */
  isLookingBack?: boolean;
  /** Left out, the list of keys is hidden. */
  keys?: HudKeys | null;
  scrap: number;
  cores: number;
}
