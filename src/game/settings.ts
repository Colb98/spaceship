import { parseBindings } from '@/core/bindings';
import { DEFAULT_SETTINGS } from '@/ui/viewModels';
import type { GameSettings } from '@/ui/viewModels';

const STORAGE_KEY = 'spaceship.settings';

/** Smallest and largest value of every number in the settings. */
const RANGES: Readonly<Partial<Record<keyof GameSettings, readonly [number, number]>>> = {
  sensitivity: [0.2, 3],
  padSensitivity: [0.3, 2],
  padDeadZone: [0.02, 0.4],
  rumble: [0, 1],
  agility: [0.7, 1.4],
  cameraDistance: [0.8, 1.5],
  aimAssist: [0, 1],
  shake: [0, 1],
  volumeMaster: [0, 1],
  volumeMusic: [0, 1],
  volumeEffects: [0, 1],
};

const CHOICES: Readonly<Partial<Record<keyof GameSettings, readonly string[]>>> = {
  language: ['vi', 'en'],
  difficulty: ['easy', 'normal', 'hard'],
  quality: ['low', 'medium', 'high'],
  dangerColour: ['red', 'yellow', 'white'],
};

/**
 * Reads settings from storage, also those of older or newer versions. A value that makes no
 * sense is replaced by the default instead of breaking the game later on.
 */
export function parseSettings(saved: unknown): GameSettings {
  if (typeof saved !== 'object' || saved === null) return { ...DEFAULT_SETTINGS };
  const known = saved as Partial<Record<keyof GameSettings, unknown>>;
  const settings: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof GameSettings)[]) {
    const value = known[key];
    if (key === 'bindings') settings[key] = parseBindings(value);
    else if (typeof value !== typeof DEFAULT_SETTINGS[key]) continue;
    else if (typeof value === 'number') {
      const [least, most] = RANGES[key] ?? [-Infinity, Infinity];
      if (Number.isFinite(value)) settings[key] = Math.min(most, Math.max(least, value));
    } else if (typeof value === 'string') {
      if (CHOICES[key]?.includes(value)) settings[key] = value;
    } else settings[key] = value;
  }
  return settings as unknown as GameSettings;
}

/** Settings belong to this computer, not to the save game. */
export function loadSettings(): GameSettings {
  try {
    const text = window.localStorage.getItem(STORAGE_KEY);
    return parseSettings(text === null ? null : JSON.parse(text));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function storeSettings(settings: Readonly<GameSettings>): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Without storage the settings last until the game is closed.
  }
}
