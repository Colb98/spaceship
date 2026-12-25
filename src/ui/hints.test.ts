import { describe, expect, it } from 'vitest';

import { CHAPTERS } from '@/campaign/campaign';
import { ACTION_IDS } from '@/core/bindings';

import { isHintId } from './hints';
import { en } from './i18n/en';
import { vi } from './i18n/vi';

const signsIn = (text: string): string[] =>
  [...text.matchAll(/\{(\w+)\}/g)].map(([, id]) => id ?? '');

/** Names of keys as somebody would write them into a text by hand. */
const KEY_NAMES =
  /\([WASDQERFTCGX]\)|(?<!\p{L})(?:[WASDQERFTCGX]:|Shift\b|Space\b|(?:[Pp]ress|[Bb]ấm|[Nn]hấn) \p{Lu}(?!\p{L}))/u;

describe('signs for keys', () => {
  it('exist for every action', () => {
    for (const id of ACTION_IDS) expect(isHintId(id), id).toBe(true);
    expect(isHintId('teleport')).toBe(false);
  });

  it('are the same in both languages of a mission text, and all known', () => {
    // The scripts of the missions hold their texts: read them as source.
    const sources = import.meta.glob<string>('../chapters/**/*.ts', {
      eager: true,
      query: '?raw',
      import: 'default',
    });
    let count = 0;
    for (const [file, source] of Object.entries(sources)) {
      for (const [, first = '', second = ''] of source.matchAll(
        /\bt\(\s*'((?:[^'\\]|\\.)*)',\s*['"]((?:[^'"\\]|\\.)*)['"],?\s*\)/g,
      )) {
        expect(signsIn(second), `${file}: ${first}`).toEqual(signsIn(first));
        expect(second, file).not.toMatch(KEY_NAMES);
        expect(first, file).not.toMatch(KEY_NAMES);
        for (const id of signsIn(first)) expect(isHintId(id), `${file}: ${id}`).toBe(true);
        count += signsIn(first).length;
      }
    }
    expect(count).toBeGreaterThan(5);
    expect(Object.keys(CHAPTERS)).toHaveLength(10);
  });

  it('never leaves the name of a key in a text, for keys can be changed', () => {
    for (const [key, text] of [...Object.entries(vi), ...Object.entries(en)]) {
      expect(text, key).not.toMatch(KEY_NAMES);
    }
  });
});
