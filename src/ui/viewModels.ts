import type { PartState, ShipPartId } from '@/contracts/parts';
import { DEFAULT_BINDINGS } from '@/core/bindings';
import type { Bindings } from '@/core/bindings';

import type { Language, LocalText } from './i18n';

/*
 * What the menus show. The game fills these plain objects and passes callbacks; the menus never
 * read game state. Names of things that have an id come from the language files; texts that
 * belong to one mission or chapter are passed as LocalText.
 */

// Star map and missions ---------------------------------------------------------------------

export type MissionType =
  | 'patrol'
  | 'chase'
  | 'defend'
  | 'assault'
  | 'escort'
  | 'scan'
  | 'rescue'
  | 'hunt'
  | 'sabotage'
  | 'outrun'
  | 'salvage'
  | 'tunnel'
  | 'boss'
  | 'mines'
  | 'gate'
  | 'dock';

export type Progress = 'locked' | 'open' | 'done';

export interface MissionView {
  /** Chapter and number, `3-2`. Also the key of its name. */
  id: string;
  type: MissionType;
  progress: Progress;
  /** 0 to 3. */
  stars: number;
  /** Fastest win, or null when there is none or it was won before times were kept. */
  bestSeconds?: number | null;
}

/** Something a boss leaves behind for the player. */
export interface Unlock {
  kind: 'weapon' | 'ammo' | 'ability' | 'hull' | 'mode' | 'level';
  id: string;
}

export interface SystemView {
  /** Chapter number, 1 to 10. */
  chapter: number;
  /** Key of its name and picture, `heliosReach`. */
  id: string;
  progress: Progress;
  missions: readonly MissionView[];
  /** The player has got as far as its boss, so the name of it is no secret any more. */
  isBossKnown: boolean;
  unlocks: readonly Unlock[];
}

export interface StarMapView {
  scrap: number;
  cores: number;
  /** Key shards found, 0 to 9. */
  keyShards: number;
  systems: readonly SystemView[];
  /** Chapter shown first. */
  selectedChapter: number;
  /** The workshop has something the player can pay for. */
  canBuy?: boolean;
  /** Records of the endless mode, or null while it is closed. */
  endless?: { bestScore: number; bestWave: number } | null;
}

export interface StarMapActions {
  onOpenMission: (missionId: string) => void;
  onWorkshop: () => void;
  onEndless?: () => void;
  onBack: () => void;
}

export interface Reward {
  scrap: number;
  cores: number;
}

export interface BriefingView {
  mission: MissionView;
  systemId: string;
  chapter: number;
  /** Who gives the briefing. */
  speaker: string;
  story: LocalText;
  objective: LocalText;
  bonus: LocalText | null;
  /** Names of enemies to expect, and whether they are new to the player. */
  threats: readonly { name: LocalText | string; isNew: boolean }[];
  stations: { fuel: boolean; repair: boolean };
  /** What each of the three stars asks for. */
  starGoals: readonly LocalText[];
  reward: Reward;
  loadout: LoadoutView;
}

export interface BriefingActions {
  onLaunch: () => void;
  onWorkshop: () => void;
  onBack: () => void;
}

// Workshop ----------------------------------------------------------------------------------

export interface LoadoutView {
  hull: string;
  primary: string;
  secondary: string;
  ammo: string;
  /** Slot R and slot F. */
  abilities: readonly [string | null, string | null];
}

export type HullId = 'interceptor' | 'gunship' | 'vanguard';
export type UpgradeId = 'engine' | 'wings' | 'hull' | 'cockpit' | 'reactor';

export type StatId =
  | 'speed'
  | 'boost'
  | 'agility'
  | 'armour'
  | 'shield'
  | 'firepower'
  | 'fuel'
  | 'damage'
  | 'rate'
  | 'range'
  | 'cooling'
  | 'radar'
  | 'lockOn'
  | 'blast'
  | 'stock'
  | 'duration'
  | 'recharge';

/** A property for comparing items, 0 to 1 on a scale shared by all items of its kind. */
export interface Stat {
  id: StatId;
  value: number;
  /** Value of what the ship has now, when that is something else. */
  current?: number;
}

export interface Price {
  scrap: number;
  cores: number;
}

export type Ownership =
  | { kind: 'locked'; systemId: string }
  | { kind: 'forSale'; price: Price }
  | { kind: 'owned' }
  | { kind: 'equipped'; slot?: 0 | 1 };

/** A hull, weapon, kind of ammunition or ability. */
export interface ShopItem {
  id: string;
  ownership: Ownership;
  stats: readonly Stat[];
}

export interface UpgradeView {
  id: UpgradeId;
  /** 0 to `maxLevel`. */
  level: number;
  maxLevel: number;
  /** Price of the next level, null at the top, or the chapter that opens it. */
  next: Price | { lockedBySystemId: string } | null;
  /** `current` is the present level, `value` the next one. */
  stats: readonly Stat[];
}

export interface ColourOption {
  id: string;
  /** CSS colour. */
  colour: string;
  ownership: Ownership;
}

export interface WorkshopView {
  scrap: number;
  cores: number;
  loadout: LoadoutView;
  hulls: readonly ShopItem[];
  upgrades: readonly UpgradeView[];
  primaries: readonly ShopItem[];
  secondaries: readonly ShopItem[];
  ammo: readonly ShopItem[];
  abilities: readonly ShopItem[];
  paints: readonly ColourOption[];
  neons: readonly ColourOption[];
}

export type ShopTab = 'hull' | 'parts' | 'primary' | 'secondary' | 'ammo' | 'abilities' | 'look';

/** What is bought, fitted or looked at. */
export type ShopTarget =
  | { kind: 'hull' | 'primary' | 'secondary' | 'ammo' | 'ability' | 'paint' | 'neon'; id: string }
  | { kind: 'upgrade'; id: UpgradeId };

export interface WorkshopActions {
  onBuy: (target: ShopTarget) => void;
  /** `slot` is given for abilities only. */
  onEquip: (target: ShopTarget, slot?: 0 | 1) => void;
  /** The item under the cursor, so the 3D ship can show it before it is bought. */
  onPreview: (target: ShopTarget) => void;
  onBack: () => void;
}

// Settings ----------------------------------------------------------------------------------

export type Difficulty = 'easy' | 'normal' | 'hard';
export type GraphicsQuality = 'low' | 'medium' | 'high';
export type DangerColour = 'red' | 'yellow' | 'white';

export interface GameSettings {
  language: Language;
  difficulty: Difficulty;
  quality: GraphicsQuality;
  /** 0.2 to 3, 1 is the designed value. */
  sensitivity: number;
  invertPitch: boolean;
  /** Keys and mouse buttons of the actions. */
  bindings: Bindings;
  /** Controller: 0.3 to 2, 1 is the designed value. */
  padSensitivity: number;
  padInvertPitch: boolean;
  /** Share of the way of a stick that does nothing, 0.02 to 0.4. */
  padDeadZone: number;
  /** Strength of the vibration, 0 to 1. */
  rumble: number;
  /** Explains a control in the moment it is first needed. */
  hints: boolean;
  /** The list of keys at the right edge while flying. */
  keyList: boolean;
  /** Points out the shadows that keep solar storms and the beam of a pulsar off. */
  coverMarks: boolean;
  /** 0.7 to 1.4. */
  agility: number;
  /** 0.8 to 1.5. */
  cameraDistance: number;
  /** 0 to 1. */
  aimAssist: number;
  shake: number;
  flashReduction: boolean;
  dangerColour: DangerColour;
  volumeMaster: number;
  volumeMusic: number;
  volumeEffects: number;
}

export const DEFAULT_SETTINGS: Readonly<GameSettings> = {
  language: 'en',
  difficulty: 'normal',
  quality: 'high',
  sensitivity: 1,
  invertPitch: false,
  bindings: DEFAULT_BINDINGS,
  padSensitivity: 1,
  padInvertPitch: false,
  padDeadZone: 0.14,
  rumble: 0.8,
  hints: true,
  keyList: true,
  coverMarks: true,
  agility: 1,
  cameraDistance: 1,
  aimAssist: 0.5,
  shake: 1,
  flashReduction: false,
  dangerColour: 'red',
  volumeMaster: 0.8,
  volumeMusic: 0.7,
  volumeEffects: 0.9,
};

/** Colour of attack warnings, for the HUD arrows and for the telegraphs in space. */
export const DANGER_COLOURS: Readonly<Record<DangerColour, string>> = {
  red: '#ff2f2f',
  yellow: '#ffe21f',
  white: '#ffffff',
};

export interface SettingsActions {
  /** Called on every change, also while a slider is dragged. */
  onChange: (settings: Readonly<GameSettings>) => void;
  /** Leave both save functions out to hide the save page. */
  onExportSave?: () => string;
  /** Returns false when the code is not a save. */
  onImportSave?: (code: string) => boolean;
  /** Explains all controls once more, from the next flight on. */
  onRepeatHints?: () => void;
  onBack: () => void;
}

// Other menus -------------------------------------------------------------------------------

export interface DifficultyActions {
  onChoose: (difficulty: Difficulty) => void;
  onBack: () => void;
}

export interface TitleView {
  /** The mission that Continue goes to, or null before the first campaign. */
  continueMission: { systemId: string; chapter: number; missionId: string } | null;
  /** There is a campaign to lose, even when nothing is left to continue with. */
  hasCampaign?: boolean;
  isEndlessOpen: boolean;
  /** Records of the endless mode, once there are any. */
  endlessBest?: { score: number; waves: number } | null;
  version: string;
}

export interface TitleActions {
  onContinue: () => void;
  onNewGame: () => void;
  onStarMap: () => void;
  onEndless: () => void;
  onSettings: () => void;
  onCredits: () => void;
}

export interface PauseView {
  missionId: string;
  objective: LocalText;
  detail: LocalText | null;
  parts: Readonly<Record<ShipPartId, PartState>>;
}

export interface PauseActions {
  onResume: () => void;
  onRestart: () => void;
  onSettings: () => void;
  onLeave: () => void;
}

export interface ResultView {
  mission: MissionView;
  systemId: string;
  chapter: number;
  seconds: number;
  isBestTime: boolean;
  kills: number;
  /** 0 to 1. */
  accuracy: number;
  partsBroken: number;
  stars: readonly { goal: LocalText; isEarned: boolean }[];
  reward: Reward;
  unlocks: readonly Unlock[];
  hasNext: boolean;
  /** The workshop has something the player can pay for. */
  canBuy?: boolean;
}

export interface ResultActions {
  onNext: () => void;
  onWorkshop: () => void;
  onStarMap: () => void;
  onReplay: () => void;
}

export type DefeatCause = 'hull' | 'collision' | 'heavyAttack' | 'objective' | 'time';

export interface GameOverView {
  missionId: string;
  systemId: string;
  cause: DefeatCause;
  /** What exactly went wrong, in place of the general words for the cause. */
  reason?: LocalText | null;
  /** Advice for the next attempt. May hold signs for keys, `{dodge}`. */
  tip: LocalText | null;
  /** Offered after several defeats: the difficulty one step down. */
  easier?: Difficulty | null;
  /** The workshop has something the player can pay for. */
  canBuy?: boolean;
  hasCheckpoint: boolean;
  parts: Readonly<Record<ShipPartId, PartState>>;
}

export interface GameOverActions {
  onRetry: () => void;
  onRestart: () => void;
  /** Flies again with the difficulty that was on offer. */
  onEasier?: () => void;
  onWorkshop: () => void;
  onStarMap: () => void;
}

// Endless mode ------------------------------------------------------------------------------

/** One of the gifts on offer. */
export interface BoonOption {
  id: string;
  name: LocalText;
  effect: LocalText;
  /** Icon that stands for it. */
  glyph: string;
  /** Times it was taken in this run, and how often it can be taken at all. */
  taken: number;
  most: number;
}

export interface BoonView {
  /** Where the run is, for example "Wave 7 beaten". */
  place: LocalText;
  title: LocalText;
  options: readonly BoonOption[];
}

export interface BoonActions {
  onChoose: (id: string) => void;
}

export interface EndlessView {
  /** Star system of the first jump. */
  systemId: string;
  bestScore: number;
  bestWave: number;
  runs: number;
  lastScore: number;
  lastWave: number;
  loadout: LoadoutView;
}

export interface EndlessActions {
  onLaunch: () => void;
  onWorkshop: () => void;
  onBack: () => void;
}

export interface EndlessOverView {
  /** Star system the run ended in. */
  systemId: string;
  score: number;
  waves: number;
  kills: number;
  seconds: number;
  scrap: number;
  isBestScore: boolean;
  isBestWave: boolean;
  boons: readonly { name: LocalText; glyph: string; count: number }[];
}

export interface EndlessOverActions {
  onAgain: () => void;
  onWorkshop: () => void;
  onStarMap: () => void;
}

export interface CreditsView {
  sections: readonly { title: LocalText; lines: readonly string[] }[];
}

export interface LoadingView {
  /** System being jumped to, or null for the first start of the game. */
  systemId: string | null;
  /** What it is for: decides on the picture. `endless` for a run of the endless mode. */
  missionId?: string;
  /** 0 to 1. */
  progress: number;
  /** Which tip to show; any whole number. */
  tip: number;
}
