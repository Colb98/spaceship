import { ABILITIES } from '@/gameplay/abilities';
import type { Difficulty } from '@/gameplay/CombatDirector';
import {
  AMMO_IDS,
  createHangar,
  HULLS,
  MAX_LEVEL,
  PRIMARY_IDS,
  SECONDARY_IDS,
  UPGRADE_IDS,
} from '@/gameplay/progression';
import type { Hangar } from '@/gameplay/progression';

const STORAGE_KEY = 'spaceship.save';
/** 2: the endless mode keeps score and wave; before there was only the highest wave. */
const VERSION = 2;

/** Everything that survives closing the game, except the settings of this computer. */
export interface SaveData {
  version: number;
  difficulty: Difficulty;
  hangar: Hangar;
  /** Best result by mission id. A mission is finished when it has at least one star. */
  stars: Record<string, number>;
  /** Seconds of the fastest win by mission id. Saves of older versions have none. */
  times: Record<string, number>;
  endless: EndlessRecord;
}

/** What the endless mode remembers. */
export interface EndlessRecord {
  bestScore: number;
  /** Most waves beaten in one run. */
  bestWave: number;
  runs: number;
  lastScore: number;
  lastWave: number;
}

const NO_RECORD: Readonly<EndlessRecord> = {
  bestScore: 0,
  bestWave: 0,
  runs: 0,
  lastScore: 0,
  lastWave: 0,
};

export function createSave(difficulty: Difficulty = 'normal'): SaveData {
  return {
    version: VERSION,
    difficulty,
    hangar: createHangar(),
    stars: {},
    times: {},
    endless: { ...NO_RECORD },
  };
}

export function loadSave(): SaveData | null {
  let text: string | null = null;
  try {
    text = window.localStorage.getItem(STORAGE_KEY);
    return text === null ? null : parseSave(text);
  } catch {
    // Private windows may refuse storage: the game then runs without saving. A save that cannot
    // be read is put aside before the next one is written over it.
    if (text !== null) window.localStorage.setItem(`${STORAGE_KEY}.unreadable`, text);
    return null;
  }
}

export function storeSave(save: SaveData): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

/** Text that carries a save to another computer. */
export function exportSave(save: SaveData): string {
  return btoa(encodeURIComponent(JSON.stringify(save)));
}

export function importSave(code: string): SaveData | null {
  try {
    return parseSave(decodeURIComponent(atob(code.trim())));
  } catch {
    return null;
  }
}

/**
 * Reads a save and fills gaps left by older versions. What makes no sense, for example an item
 * that no longer exists, is left out. Returns null when it is not a save.
 */
export function parseSave(text: string): SaveData | null {
  const data: unknown = JSON.parse(text);
  if (typeof data !== 'object' || data === null || !('hangar' in data)) return null;
  const { endlessBest = 0, ...saved } = data as Partial<SaveData> & { endlessBest?: number };
  const fresh = createSave();
  return {
    version: VERSION,
    difficulty: oneOf(['easy', 'normal', 'hard'] as const, saved.difficulty, fresh.difficulty),
    hangar: parseHangar(saved.hangar ?? {}),
    stars: parseStars(saved.stars),
    times: parseTimes(saved.times),
    endless: parseRecord({ ...NO_RECORD, bestWave: endlessBest, ...saved.endless }),
  };
}

function parseHangar(saved: Partial<Hangar>): Hangar {
  const fresh = createHangar();
  const bought = Array.isArray(saved.owned)
    ? saved.owned.filter((id) => typeof id === 'string')
    : [];
  const owned = [...new Set([...fresh.owned, ...bought])];
  const isOwned = (id: unknown): boolean => typeof id === 'string' && owned.includes(id);
  const abilities = Array.isArray(saved.abilities)
    ? saved.abilities.filter((id) => isOwned(id) && id in ABILITIES)
    : [];
  const upgrades = { ...fresh.upgrades };
  for (const id of UPGRADE_IDS) {
    upgrades[id] = Math.min(MAX_LEVEL, Math.max(1, Math.round(amount(saved.upgrades?.[id], 1))));
  }
  const fitted = <T extends string>(ids: readonly T[], id: T | undefined, plain: T): T =>
    isOwned(id) ? oneOf(ids, id, plain) : plain;
  return {
    scrap: Math.round(amount(saved.scrap, 0)),
    cores: Math.round(amount(saved.cores, 0)),
    hull: fitted(HULLS, saved.hull, fresh.hull),
    primary: fitted(PRIMARY_IDS, saved.primary, fresh.primary),
    secondary: fitted(SECONDARY_IDS, saved.secondary, fresh.secondary),
    ammo: fitted(AMMO_IDS, saved.ammo, fresh.ammo),
    abilities: abilities.length > 0 ? abilities.slice(0, 2) : fresh.abilities,
    upgrades,
    owned,
    paint: isOwned(saved.paint) ? (saved.paint ?? fresh.paint) : fresh.paint,
    neon: isOwned(saved.neon) ? (saved.neon ?? fresh.neon) : fresh.neon,
  };
}

function parseStars(saved: unknown): Record<string, number> {
  return parseMissions(saved, (stars) => Math.min(3, Math.round(stars)));
}

function parseTimes(saved: unknown): Record<string, number> {
  return parseMissions(saved, (seconds) => seconds);
}

/** One positive number for each mission. */
function parseMissions(saved: unknown, read: (value: number) => number): Record<string, number> {
  if (typeof saved !== 'object' || saved === null) return {};
  return Object.fromEntries(
    Object.entries(saved)
      .filter(([id, value]) => /^\d+-[1-5]$/.test(id) && amount(value, 0) > 0)
      .map(([id, value]) => [id, read(amount(value, 0))]),
  );
}

function parseRecord(saved: EndlessRecord): EndlessRecord {
  return Object.fromEntries(
    Object.keys(NO_RECORD).map((key) => [key, amount(saved[key as keyof EndlessRecord], 0)]),
  ) as unknown as EndlessRecord;
}

/** A number that is not negative, or the default. */
function amount(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function oneOf<T extends string>(ids: readonly T[], id: unknown, fallback: T): T {
  return ids.find((known) => known === id) ?? fallback;
}
