import { describe, expect, it } from 'vitest';

import { MENU_THEME, placeAt, THEMES } from './Music';
import { effectNames, effectUrls, loopUrl, repeatOf, trackNames, trackUrl } from './recordings';
import { LOOPS, SOUNDS } from './sounds';

const CHAPTERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

describe('recordings', () => {
  it.each(SOUNDS)('%s has a recording', (name) => {
    expect(effectUrls(name).length).toBeGreaterThan(0);
  });

  it('has no recording that nothing plays', () => {
    expect(effectNames().filter((name) => !(SOUNDS as readonly string[]).includes(name))).toEqual(
      [],
    );
    const used = new Set(
      [MENU_THEME, ...Object.values(THEMES)].flatMap(({ travel, fight, boss }) => [
        travel,
        fight,
        boss,
      ]),
    );
    expect(trackNames().filter((name) => !used.has(name))).toEqual([]);
  });

  it.each(LOOPS)('%s is there and knows how it repeats', (name) => {
    expect(loopUrl(name)).toBeDefined();
    expect(repeatOf(name).seconds).toBeGreaterThan(3);
  });

  it.each([MENU_THEME, ...CHAPTERS.map((chapter) => THEMES[chapter])])(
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
