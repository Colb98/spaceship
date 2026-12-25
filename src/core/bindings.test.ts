import { describe, expect, it } from 'vitest';

import {
  ACTION_IDS,
  codeOf,
  conflictsOf,
  DEFAULT_BINDINGS,
  isBindable,
  keyLabel,
  parseBindings,
} from './bindings';

describe('key bindings', () => {
  it('starts without conflicts and only with keys the browser leaves alone', () => {
    expect(conflictsOf(DEFAULT_BINDINGS).size).toBe(0);
    for (const id of ACTION_IDS) expect(isBindable(DEFAULT_BINDINGS[id]), id).toBe(true);
  });

  it('finds actions that share a key, seen from both sides', () => {
    const conflicts = conflictsOf({ ...DEFAULT_BINDINGS, dodge: 'KeyR' });
    expect([...conflicts.keys()].sort()).toEqual(['ability1', 'dodge']);
    expect(conflicts.get('dodge')).toEqual(['ability1']);
  });

  it('treats both Shift keys as one', () => {
    expect(codeOf({ code: 'ShiftRight' })).toBe('Shift');
    expect(codeOf({ code: 'AltLeft' })).toBe('Alt');
    expect(codeOf({ code: 'KeyS' })).toBe('KeyS');
  });

  it('refuses keys that would leave the game', () => {
    for (const code of ['Escape', 'Control', 'Meta', 'F5', 'F11', '']) {
      expect(isBindable(code), code).toBe(false);
    }
  });

  it('repairs what storage gives back', () => {
    expect(parseBindings(null)).toEqual(DEFAULT_BINDINGS);
    const mended = parseBindings({ dodge: 'KeyV', boost: 'F5', roll: 'KeyZ', interact: 7 });
    expect(mended).toEqual({ ...DEFAULT_BINDINGS, dodge: 'KeyV' });
  });

  it('labels keys by what is printed on them', () => {
    expect(keyLabel('KeyW')).toBe('W');
    expect(keyLabel('Digit3')).toBe('3');
    expect(keyLabel('ArrowUp')).toBe('↑');
    expect(keyLabel('NumpadAdd')).toBe('Num Add');
    expect(keyLabel('PageDown')).toBe('Page Down');
    // A French keyboard.
    expect(keyLabel('KeyW', new Map([['KeyW', 'z']]))).toBe('Z');
  });
});
