import type { Difficulty } from '@/gameplay/CombatDirector';
import { createHangar } from '@/gameplay/progression';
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
    endless: { ...NO_RECORD },
  };
}

export function loadSave(): SaveData | null {
  try {
    const text = window.localStorage.getItem(STORAGE_KEY);
    return text === null ? null : parseSave(text);
  } catch {
    // Private windows may refuse storage: the game then runs without saving.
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

/** Reads a save and fills gaps left by older versions. Returns null when it is not one. */
export function parseSave(text: string): SaveData | null {
  const data: unknown = JSON.parse(text);
  if (typeof data !== 'object' || data === null || !('hangar' in data)) return null;
  const { endlessBest = 0, ...saved } = data as Partial<SaveData> & { endlessBest?: number };
  const fresh = createSave();
  const hangar = { ...fresh.hangar, ...saved.hangar };
  hangar.upgrades = { ...fresh.hangar.upgrades, ...saved.hangar?.upgrades };
  const endless = { ...NO_RECORD, bestWave: endlessBest, ...saved.endless };
  return { ...fresh, ...saved, version: VERSION, hangar, endless };
}
