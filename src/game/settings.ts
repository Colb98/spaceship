import { DEFAULT_SETTINGS } from '@/ui';
import type { GameSettings } from '@/ui';

const STORAGE_KEY = 'spaceship.settings';

/** Settings belong to this computer, not to the save game. */
export function loadSettings(): GameSettings {
  try {
    const text = window.localStorage.getItem(STORAGE_KEY);
    if (text === null) return { ...DEFAULT_SETTINGS };
    const saved: unknown = JSON.parse(text);
    if (typeof saved !== 'object' || saved === null) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...saved };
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
