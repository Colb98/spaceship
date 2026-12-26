import { PartState } from '@/contracts/parts';
import type { HudMarker, HudState, HudZone, RadarContact } from '@/contracts/hud';

import { getLanguage } from '../i18n';

/** Moments of the simulated flight, in the order they play. */
export const FLIGHT_STAGES = [
  'cruise',
  'combat',
  'damage',
  'lowfuel',
  'boss',
  'canopy',
  'broken',
  'dock',
] as const;
export type FlightStage = (typeof FLIGHT_STAGES)[number];

const STAGE_SECONDS = 9;

/** The longest list of keys that a flight can have. */
const KEY_LINES = [
  'dock',
  'repairKit',
  'firePrimary',
  'fireSecondary',
  'boost',
  'dodge',
  'throttle',
  'strafe',
  'roll',
  'ability1',
  'ability2',
  'nextTarget',
  'pulse',
  'lookBack',
  'keyList',
];
/** Moments with an undamaged ship. */
const CALM_STAGES: readonly FlightStage[] = ['cruise'];

/** Contacts of the fake battle, on circles around the ship. */
const ORBITS = [
  { id: 1, kind: 'enemy', angle: 0.2, speed: 0.22, height: 0.1, range: 0.42 },
  { id: 2, kind: 'enemy', angle: 0.75, speed: -0.17, height: -0.25, range: 0.62 },
  { id: 3, kind: 'elite', angle: -0.6, speed: 0.13, height: 0.35, range: 0.7 },
  { id: 4, kind: 'enemy', angle: 2.4, speed: 0.1, height: 0.2, range: 0.55 },
  { id: 5, kind: 'enemy', angle: 3.6, speed: -0.12, height: -0.4, range: 0.8 },
  { id: 6, kind: 'pickup', angle: 0.45, speed: 0.02, height: -0.12, range: 0.3 },
  { id: 7, kind: 'pickup', angle: 0.5, speed: 0.02, height: -0.18, range: 0.33 },
  { id: 8, kind: 'ally', angle: -0.3, speed: 0.05, height: -0.05, range: 0.35 },
  { id: 9, kind: 'station', angle: -0.42, speed: 0.004, height: 0.16, range: 0.95 },
  { id: 10, kind: 'objective', angle: 1.35, speed: 0.01, height: 0.05, range: 0.9 },
  { id: 11, kind: 'target', angle: 0.3, speed: 0.01, height: 0.3, range: 0.8 },
  { id: 12, kind: 'cover', angle: -1.9, speed: 0.02, height: 0.1, range: 0.25 },
] as const satisfies readonly {
  id: number;
  kind: HudMarker['kind'];
  angle: number;
  speed: number;
  height: number;
  range: number;
}[];

const pick = (vi: string, en: string): string => (getLanguage() === 'vi' ? vi : en);

/** State of an intact ship in quiet space. */
export function createHudState(): HudState {
  return {
    speed: 118,
    maxSpeed: 150,
    boostSpeed: 360,
    throttle: 0.78,
    isBoosting: false,
    fuel: 0.82,
    heat: 0,
    isOverheated: false,
    dodgeReadiness: 1,
    parts: {
      wingL: PartState.Intact,
      wingR: PartState.Intact,
      engineL: PartState.Intact,
      engineR: PartState.Intact,
      canopy: PartState.Intact,
      weapons: PartState.Intact,
      hull: PartState.Intact,
    },
    shield: 1,
    repairKits: 2,
    shipPitch: 0,
    shipYaw: 0,
    shipRoll: 0,
    primaryWeapon: 'pulseCannon',
    ammo: 'thermal',
    secondaryWeapon: 'homingMissile',
    secondaryAmmo: 12,
    lockProgress: 0,
    abilities: [
      { id: 'emp', readiness: 1, isActive: false },
      { id: 'shieldBurst', readiness: 0.4, isActive: false },
    ],
    markers: [],
    leadPoint: null,
    targetZones: [],
    targetName: null,
    radar: [],
    objective: null,
    bonusObjective: null,
    countdown: null,
    boss: null,
    message: null,
    prompt: null,
    scrap: 1240,
    cores: 3,
  };
}

/** Plays a made-up battle, so every part of the HUD can be looked at without the game. */
export class FakeFlight {
  readonly state = createHudState();
  private time = 0;
  private stageTime = 0;
  private stage: FlightStage;

  /** With `fixed` the flight stays in one moment, otherwise it goes through all of them. */
  constructor(private readonly fixed: FlightStage | null) {
    this.stage = fixed ?? 'cruise';
  }

  update(dt: number, width: number, height: number): void {
    this.time += dt;
    this.stageTime += dt;
    if (!this.fixed && this.stageTime > STAGE_SECONDS) {
      this.stageTime = 0;
      const next = (FLIGHT_STAGES.indexOf(this.stage) + 1) % FLIGHT_STAGES.length;
      this.stage = FLIGHT_STAGES[next] ?? 'cruise';
    }
    this.fly(width, height);
    this.play(this.stage);
    this.useKeys(this.stage);
  }

  /** Taps one control after the other, so every line of the list is seen lit. */
  private useKeys(stage: FlightStage): void {
    const { state, time } = this;
    const lines = KEY_LINES.filter(
      (id) =>
        (id !== 'dock' || stage === 'dock') && (id !== 'repairKit' || !CALM_STAGES.includes(stage)),
    );
    const isSame = lines.length === state.keys?.lines.length;
    const isTapped = time % 0.8 < 0.05;
    const id = lines[Math.floor(time / 0.8) % lines.length] ?? '';
    state.keys = {
      lines: isSame && state.keys ? state.keys.lines : lines,
      used: new Set(isTapped ? [id] : []),
    };
  }

  private fly(width: number, height: number): void {
    const { state, time } = this;
    state.shipRoll = Math.sin(time * 0.7) * 0.5;
    state.shipYaw = Math.sin(time * 0.43) * 0.3;
    state.shipPitch = Math.sin(time * 0.57) * 0.2;

    const markers: HudMarker[] = [];
    const radar: RadarContact[] = [];
    for (const orbit of ORBITS) {
      const angle = orbit.angle + Math.sin(time * orbit.speed * 2) * 0.6;
      const x = Math.sin(angle) * orbit.range;
      const z = Math.cos(angle) * orbit.range;
      radar.push({ id: orbit.id, kind: orbit.kind, x, y: orbit.height, z });
      const screenX = width / 2 + (x / Math.max(0.12, z)) * height * 0.72;
      const screenY = height / 2 - (orbit.height / Math.max(0.12, z)) * height * 0.72;
      const isOnScreen =
        z > 0.1 && screenX > 30 && screenX < width - 30 && screenY > 30 && screenY < height - 30;
      markers.push({
        id: orbit.id,
        kind: orbit.kind,
        x: screenX,
        y: screenY,
        isOnScreen,
        edgeAngle: Math.atan2(z > 0 ? screenY - height / 2 : 0.3 - orbit.height, x),
        distance: orbit.range * 2600 + Math.sin(time) * 40,
        isTargeted: orbit.id === 1,
        ...(orbit.kind === 'station' ? { label: pick('Trạm nhiên liệu', 'Fuel station') } : {}),
        ...(orbit.kind === 'objective' ? { label: pick('Tín hiệu lạ', 'Strange signal') } : {}),
        ...(orbit.kind === 'target' ? { label: pick('Bắn chốt', 'Shoot the clamp') } : {}),
        ...(orbit.kind === 'cover' ? { label: pick('Nấp vào đây', 'Take cover') } : {}),
      });
    }
    state.markers = markers;
    state.radar = radar;
    const target = markers[0];
    state.leadPoint = target?.isOnScreen
      ? { x: target.x + 46, y: target.y - 18, isOnTarget: Math.sin(time * 2) > 0 }
      : null;
    // A part of the boss that is open, and after a while the core that is not.
    const isShut = Math.sin(time * 0.6) < 0;
    const at = { x: width * 0.56, y: height * 0.44 };
    state.aim = isShut
      ? null
      : { ...at, radius: 44, label: pick('Khoang ấp 2', 'Hatchery 2'), isLeft: false };
    state.cover = isShut
      ? {
          ...at,
          label: pick('Lõi', 'Core'),
          reason: pick('Phá bốn khoang ấp trước', 'Destroy the four hatcheries first'),
          strength: 1,
        }
      : null;
    state.hits = isShut ? state.hits : Math.floor(time * 6);
    state.wasted = isShut ? Math.floor(time * 6) : state.wasted;
    state.targetName = 'Interceptor';
    state.targetZones = [
      zone('wing_l', '', PartState.Critical),
      zone('wing_r', '', PartState.Intact),
      zone('engine', '', PartState.Scratched, true),
      zone('hull', '', PartState.Intact),
    ];
  }

  private play(stage: FlightStage): void {
    const { state, time } = this;
    const { parts } = state;
    const isFighting = stage !== 'cruise' && stage !== 'dock';
    state.objective = {
      title: pick('Bảo vệ trạm nhiên liệu Kepler', 'Protect fuel station Kepler'),
      detail: pick('Hạ 12 tàu địch, còn 7', 'Destroy 12 enemy ships, 7 left'),
      progress: 0.42,
    };
    state.bonusObjective = {
      title: pick('Không để cánh nào bị hỏng', 'Do not lose a wing'),
      isDone: false,
      isFailed: parts.wingL === PartState.Broken || parts.wingR === PartState.Broken,
    };
    state.countdown = null;
    state.boss = null;
    state.message = null;
    state.prompt = null;
    state.isBoosting = false;
    state.isOverheated = false;
    state.speed = 118 + Math.sin(time * 0.5) * 12;
    state.fuel = 0.82;
    state.shield = 1;
    state.heat = isFighting ? 0.35 + 0.35 * Math.sin(time * 1.4) : 0;
    state.lockProgress = isFighting ? (time * 0.4) % 1.5 : 0;
    state.dodgeReadiness = Math.min(1, (time * 0.5) % 2);
    for (const part of Object.keys(parts) as (keyof typeof parts)[]) parts[part] = PartState.Intact;

    if (isFighting) {
      state.markers = [
        ...state.markers,
        {
          id: 90,
          kind: 'danger',
          x: 0,
          y: 0,
          isOnScreen: false,
          edgeAngle: 2.6 + Math.sin(time * 0.4) * 0.4,
          distance: 900,
          isTargeted: false,
        },
      ];
    }
    switch (stage) {
      case 'cruise':
        state.message = {
          speaker: 'commander',
          text: pick(
            'Vành đai đá phía trước còn nguyên tín hiệu cầu cứu. Giữ ga vừa phải, quét từng cụm một.',
            'The distress signal still comes from the belt ahead. Keep your speed moderate and sweep it cluster by cluster.',
          ),
        };
        break;
      case 'combat':
        state.isBoosting = true;
        state.speed = 330;
        state.shield = 0.55;
        parts.wingR = PartState.Scratched;
        break;
      case 'damage':
        parts.wingL = PartState.Critical;
        parts.engineR = PartState.Scratched;
        parts.weapons = PartState.Broken;
        parts.hull = PartState.Critical;
        state.shield = 0.18;
        state.isOverheated = true;
        state.heat = 0.8;
        break;
      case 'lowfuel':
        state.fuel = 0.12;
        state.shield = 0.8;
        parts.engineL = PartState.Broken;
        state.countdown = 24;
        state.message = {
          speaker: 'engineer',
          text: pick(
            'Động cơ trái tắt hẳn rồi! Còn chút nhiên liệu thì để dành, quay về trạm đi.',
            'The left engine is gone! Save what fuel you have and head for the station.',
          ),
        };
        break;
      case 'boss':
        state.boss = createFakeBoss();
        state.targetName = 'Broodmother';
        state.objective = {
          title: pick('Hạ Broodmother', 'Destroy the Broodmother'),
          detail: pick(
            'Phá các khoang ấp để cửa lõi mở ra',
            'Break the bays to open the core door',
          ),
          progress: null,
        };
        parts.wingR = PartState.Critical;
        parts.canopy = PartState.Scratched;
        state.shield = 0.4;
        state.message = {
          speaker: 'alien',
          text: pick(
            'Các ngươi mang ánh sáng tới tổ của ta. Ánh sáng ấy sẽ tắt.',
            'You bring light into our nest. That light will go out.',
          ),
        };
        break;
      case 'canopy':
        parts.canopy = PartState.Critical;
        parts.wingL = PartState.Scratched;
        state.shield = 0;
        state.countdown = 95;
        break;
      case 'broken':
        parts.canopy = PartState.Broken;
        parts.wingL = PartState.Broken;
        parts.engineR = PartState.Critical;
        state.shield = 0;
        break;
      case 'dock':
        state.speed = 32;
        state.throttle = 0.2;
        state.prompt = 'dock';
        state.fuel = 0.31;
        parts.wingL = PartState.Scratched;
        break;
    }
  }
}

function createFakeBoss(): NonNullable<HudState['boss']> {
  const bay = pick('Khoang ấp', 'Bay');
  return {
    name: 'Broodmother',
    phase: 2,
    phases: 3,
    zones: [
      zone('bay_1', `${bay} 1`, PartState.Broken),
      { ...zone('bay_2', `${bay} 2`, PartState.Critical, true), isAimed: true },
      zone('bay_3', `${bay} 3`, PartState.Scratched, true),
      zone('bay_4', `${bay} 4`, PartState.Intact, true),
      zone('laser', 'Laser', PartState.Broken),
      zone('launcher', pick('Bệ phóng', 'Launcher'), PartState.Scratched, true),
      zone('emitter', pick('Máy phát EMP', 'EMP emitter'), PartState.Intact, true),
      { ...zone('core', pick('Lõi', 'Core'), PartState.Intact), isShut: true },
      { ...zone('door', pick('Cửa lõi', 'Core door'), PartState.Critical), isShut: true },
    ],
  };
}

function zone(id: string, label: string, state: PartState, isExposed = false): HudZone {
  return { id, label, state, isExposed };
}
