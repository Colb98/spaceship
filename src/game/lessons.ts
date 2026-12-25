const STORAGE_KEY = 'spaceship.lessons';

/** Which controls were explained already. Belongs to the person at this computer, not to a save. */
export function loadLessons(): Set<string> {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]');
    return new Set(Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

export function storeLessons(taught: ReadonlySet<string>): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...taught]));
  } catch {
    // Without storage the hints come again next time.
  }
}
