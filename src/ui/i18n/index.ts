import { en } from './en';
import { vi } from './vi';

export type Language = 'vi' | 'en';
export type TextKey = keyof typeof vi;
/** Text that belongs to game data (chapter stories, objectives) and not to the interface. */
export type LocalText = Readonly<Record<Language, string>>;
/** First part of the keys whose second part is an id from the game data. */
export type TextGroup =
  | 'ability'
  | 'abilityInfo'
  | 'ammo'
  | 'ammoInfo'
  | 'hull'
  | 'hullInfo'
  | 'level'
  | 'mission'
  | 'missionType'
  | 'mode'
  | 'neon'
  | 'paint'
  | 'part'
  | 'partState'
  | 'prompt'
  | 'speaker'
  | 'stat'
  | 'status'
  | 'system'
  | 'systemMood'
  | 'systemRule'
  | 'systemTeaser'
  | 'systemUnlock'
  | 'upgrade'
  | 'upgradeInfo'
  | 'weapon'
  | 'weaponInfo';

/** Every language, in the order shown to the player, with its own name. */
export const LANGUAGES: readonly { id: Language; name: string }[] = [
  { id: 'vi', name: 'Tiếng Việt' },
  { id: 'en', name: 'English' },
];

const TEXTS: Readonly<Record<Language, Readonly<Record<string, string>>>> = { vi, en };
const listeners = new Set<() => void>();
let language: Language = 'en';

/** Language in use now. */
export function getLanguage(): Language {
  return language;
}

/** Switches the language at once: everything on screen listens and writes its texts again. */
export function setLanguage(next: Language): void {
  if (next === language) return;
  language = next;
  for (const listener of [...listeners]) listener();
}

/** Calls `listener` after each change of language. Returns the function that stops it. */
export function onLanguageChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Text for a key, with `{name}` replaced from `values`. */
export function t(key: TextKey, values?: Readonly<Record<string, string | number>>): string {
  return fill(TEXTS[language][key] ?? key, values);
}

/** Text for an id of the game data. An unknown id is shown as it is, so it gets noticed. */
export function tId(group: TextGroup, id: string | number): string {
  return TEXTS[language][`${group}.${String(id)}`] ?? String(id);
}

/** Whether there is a text for this id. */
export function hasText(group: TextGroup, id: string): boolean {
  return `${group}.${id}` in TEXTS[language];
}

/** Text of game data in the language in use. */
export function localize(text: LocalText | string): string {
  return typeof text === 'string' ? text : text[language];
}

/** Whole number with the separators of the language. */
export function formatNumber(value: number): string {
  return Math.round(value).toLocaleString(language === 'vi' ? 'vi-VN' : 'en-GB');
}

/** Minutes and seconds, `4:07`. */
export function formatTime(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(whole / 60))}:${String(whole % 60).padStart(2, '0')}`;
}

function fill(text: string, values?: Readonly<Record<string, string | number>>): string {
  if (!values) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => String(values[name] ?? match));
}
