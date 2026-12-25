import { afterEach, describe, expect, it } from 'vitest';

import { SHIP_PARTS } from '@/contracts/parts';
import { PLAYER_WEAPONS } from '@/gameplay/weapons';

import { en } from './en';
import { formatTime, hasText, onLanguageChange, setLanguage, t, tId } from './index';
import { vi as vietnamese } from './vi';

const english: Readonly<Record<string, string>> = en;
const placeholders = (text: string): string[] => (text.match(/\{\w+\}/g) ?? []).sort();

afterEach(() => {
  setLanguage('vi');
});

describe('texts', () => {
  it('has the same placeholders in both languages and nothing empty', () => {
    for (const [key, text] of Object.entries(vietnamese)) {
      expect(text.trim(), key).not.toBe('');
      expect(english[key]?.trim(), key).not.toBe('');
      expect(placeholders(english[key] ?? ''), key).toEqual(placeholders(text));
    }
  });

  it('writes Vietnamese with composed letters, which the font needs', () => {
    for (const [key, text] of Object.entries(vietnamese)) {
      expect(text, key).toBe(text.normalize('NFC'));
    }
  });

  it('names every weapon and ship part of the game', () => {
    for (const weapon of Object.values(PLAYER_WEAPONS)) {
      expect(hasText('weapon', weapon.id), weapon.id).toBe(true);
    }
    for (const part of SHIP_PARTS) expect(hasText('part', part), part).toBe(true);
  });

  it('names all fifty missions', () => {
    for (let chapter = 1; chapter <= 10; chapter++) {
      for (let mission = 1; mission <= 5; mission++) {
        const id = `${String(chapter)}-${String(mission)}`;
        expect(hasText('mission', id), id).toBe(true);
      }
    }
  });
});

describe('language', () => {
  it('switches at run time and tells the listeners', () => {
    let calls = 0;
    const stop = onLanguageChange(() => calls++);
    expect(t('common.chapter', { n: 3 })).toBe('Chương 3');
    setLanguage('en');
    setLanguage('en');
    expect(t('common.chapter', { n: 3 })).toBe('Chapter 3');
    stop();
    setLanguage('vi');
    expect(calls).toBe(1);
  });

  it('shows an unknown id as it is', () => {
    expect(tId('weapon', 'potatoGun')).toBe('potatoGun');
  });

  it('formats times', () => {
    expect(formatTime(65)).toBe('1:05');
    expect(formatTime(-2)).toBe('0:00');
  });
});
