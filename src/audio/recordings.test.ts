import { describe, expect, it } from 'vitest';

import { ENDING_THEME, ENDLESS_THEME, MENU_THEME, placeAt, THEMES } from './Music';
import {
  effectNames,
  effectUrls,
  loopNames,
  loopUrl,
  repeatOf,
  trackNames,
  trackUrl,
} from './recordings';
import { INSTRUMENTS, LOOPS, SOUNDS, themesOf } from './sounds';

const CHAPTERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** Everything that may play a sound, as text. */
const code = Object.entries(
  import.meta.glob<string>(['./*.ts', './layers/*.ts', '../game/*.ts'], {
    eager: true,
    query: '?raw',
    import: 'default',
  }),
)
  .filter(([path]) => !path.endsWith('.test.ts') && !path.endsWith('/sounds.ts'))
  .map(([, text]) => text)
  .join('\n');

describe('recordings', () => {
  it.each(SOUNDS)('%s has a recording', (name) => {
    expect(effectUrls(name).length).toBeGreaterThan(0);
  });

  it.each([...SOUNDS, ...LOOPS])('%s is played by somebody', (name) => {
    expect(code).toContain(`'${name}'`);
  });

  it('has no recording that nothing plays', () => {
    expect(effectNames().filter((name) => !SOUNDS.some((known) => known === name))).toEqual([]);
    expect(loopNames().filter((name) => !LOOPS.some((known) => known === name))).toEqual([]);
    const used = new Set(
      [MENU_THEME, ENDLESS_THEME, ENDING_THEME, ...Object.values(THEMES)].flatMap(
        ({ travel, fight, boss }) => [travel, fight, boss],
      ),
    );
    expect(trackNames().filter((name) => !used.has(name))).toEqual([]);
  });

  it('gives every sound, loop and track a name of its own', () => {
    // Loops and tracks share the list of lengths, sounds and loops the memory of the engine.
    const names = [...SOUNDS, ...LOOPS, ...trackNames()];
    expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
  });

  it.each(LOOPS)('%s is there and knows how it repeats', (name) => {
    expect(loopUrl(name)).toBeDefined();
    expect(repeatOf(name).seconds).toBeGreaterThan(3);
  });

  it.each([MENU_THEME, ENDLESS_THEME, ENDING_THEME, ...CHAPTERS.map((number) => THEMES[number])])(
    'every place has three tracks (%#)',
    (theme) => {
      expect(theme).toBeDefined();
      for (const name of theme ? [theme.travel, theme.fight, theme.boss] : []) {
        expect(trackUrl(name), name).toBeDefined();
        expect(repeatOf(name).seconds, name).toBeGreaterThan(45);
      }
    },
  );
});

describe('themes', () => {
  it('loads a theme of its own for every chapter after the first', () => {
    expect(themesOf(1)).toEqual(['core']);
    for (const chapter of CHAPTERS.slice(1, -1)) expect(themesOf(chapter)).toHaveLength(2);
  });

  it('brings back everything for Eclipse and the endless mode', () => {
    expect(themesOf(10)).toContain('ice');
    expect(themesOf(4, true)).toContain('endless');
  });

  it('counts the red warning among the instruments that nothing muffles', () => {
    expect(INSTRUMENTS.has('warning')).toBe(true);
  });
});

describe('placeAt', () => {
  const { loopAt, seconds } = repeatOf('hunter');

  it('plays the beginning only once', () => {
    expect(placeAt('hunter', 2)).toBe(2);
    expect(placeAt('hunter', loopAt + seconds + 3)).toBeCloseTo(loopAt + 3);
  });

  it('stays in the part that repeats', () => {
    for (let elapsed = loopAt; elapsed < 1000; elapsed += 37.7) {
      expect(placeAt('hunter', elapsed)).toBeGreaterThanOrEqual(loopAt);
      expect(placeAt('hunter', elapsed)).toBeLessThan(loopAt + seconds);
    }
  });
});
