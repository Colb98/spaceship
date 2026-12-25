import { describe, expect, it } from 'vitest';

import { DEFAULT_BINDINGS } from '@/core/bindings';
import { DEFAULT_SETTINGS } from '@/ui/viewModels';

import { parseSettings } from './settings';

describe('settings', () => {
  it('fills in what an older version did not know', () => {
    const settings = parseSettings({ language: 'vi', difficulty: 'hard', volumeMusic: 0.2 });
    expect(settings).toEqual({
      ...DEFAULT_SETTINGS,
      language: 'vi',
      difficulty: 'hard',
      volumeMusic: 0.2,
    });
  });

  it('replaces nonsense and keeps numbers within their sliders', () => {
    const settings = parseSettings({
      language: 'klingon',
      quality: 3,
      sensitivity: 99,
      padDeadZone: Number.NaN,
      shake: '1',
      invertPitch: 'yes',
      bindings: { dodge: 'Escape', boost: 'KeyB' },
      somethingElse: true,
    });
    expect(settings).toEqual({
      ...DEFAULT_SETTINGS,
      sensitivity: 3,
      bindings: { ...DEFAULT_BINDINGS, boost: 'KeyB' },
    });
    expect(parseSettings('hello')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
});
