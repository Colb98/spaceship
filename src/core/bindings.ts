/*
 * Which key does what. Pure data and functions: the InputController reads keys by it, the
 * settings change it, and every prompt on screen gets its label from here.
 */

/** Everything a key or a mouse button can be set to. Aiming always belongs to the mouse. */
export const ACTION_IDS = [
  'firePrimary',
  'fireSecondary',
  'throttleUp',
  'throttleDown',
  'strafeLeft',
  'strafeRight',
  'rollLeft',
  'rollRight',
  'boost',
  'dodge',
  'ability1',
  'ability2',
  'nextTarget',
  'interact',
  'repairKit',
  'lookBack',
  'pause',
  'keyList',
] as const;
export type ActionId = (typeof ACTION_IDS)[number];

/** Key code (`KeyboardEvent.code`, both sides of a pair as one) or `Mouse0` to `Mouse4`. */
export type Bindings = Readonly<Record<ActionId, string>>;

export const DEFAULT_BINDINGS: Bindings = {
  firePrimary: 'Mouse0',
  fireSecondary: 'Mouse2',
  throttleUp: 'KeyW',
  throttleDown: 'KeyS',
  strafeLeft: 'KeyA',
  strafeRight: 'KeyD',
  rollLeft: 'KeyQ',
  rollRight: 'KeyE',
  boost: 'Shift',
  dodge: 'Space',
  ability1: 'KeyR',
  ability2: 'KeyF',
  nextTarget: 'KeyT',
  interact: 'KeyG',
  repairKit: 'KeyX',
  lookBack: 'KeyC',
  pause: 'KeyP',
  keyList: 'KeyH',
};

/** Left and right Shift, Alt and so on count as one key. */
export function codeOf(event: { code: string }): string {
  return event.code.replace(/^(Shift|Alt|Control|Meta)(Left|Right)$/, '$1');
}

/**
 * Keys the browser or the system would answer to. Control is among them: together with the W of
 * the throttle it closes the tab in the middle of a fight.
 */
const RESERVED = /^(Escape|Control|Meta|ContextMenu|PrintScreen|F\d+|Lang\d|Convert|NonConvert|)$/;

export function isBindable(code: string): boolean {
  return !RESERVED.test(code);
}

/** Actions that share a key with another one, each with the actions it clashes with. */
export function conflictsOf(bindings: Bindings): ReadonlyMap<ActionId, readonly ActionId[]> {
  const conflicts = new Map<ActionId, readonly ActionId[]>();
  for (const id of ACTION_IDS) {
    const others = ACTION_IDS.filter((other) => other !== id && bindings[other] === bindings[id]);
    if (others.length > 0) conflicts.set(id, others);
  }
  return conflicts;
}

/** Reads bindings from storage. Whatever is missing or no longer allowed gets its default. */
export function parseBindings(saved: unknown): Bindings {
  const known: Partial<Record<string, unknown>> =
    typeof saved === 'object' && saved !== null ? { ...saved } : {};
  return Object.fromEntries(
    ACTION_IDS.map((id) => {
      const code = known[id];
      return [id, typeof code === 'string' && isBindable(code) ? code : DEFAULT_BINDINGS[id]];
    }),
  ) as Record<ActionId, string>;
}

const LABELS: Readonly<Record<string, string>> = {
  Space: 'Space',
  Shift: 'Shift',
  Alt: 'Alt',
  Tab: 'Tab',
  Enter: 'Enter',
  Backspace: '⌫',
  CapsLock: 'Caps',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Backquote: '`',
  Comma: ',',
  Period: '.',
  Slash: '/',
};

/** What is printed on a key. `layout` is that of the keyboard in use, where the browser tells it. */
export function keyLabel(code: string, layout?: ReadonlyMap<string, string> | null): string {
  const printed = layout?.get(code);
  if (printed && printed.trim() !== '') return printed.toUpperCase();
  return (
    LABELS[code] ??
    code
      .replace(/^(Key|Digit)/, '')
      .replace(/^Numpad/, 'Num ')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
  );
}
