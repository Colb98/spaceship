import { describe, expect, it } from 'vitest';

import { easierAfter, tipFor } from './defeat';

describe('after a defeat', () => {
  it('offers an easier flight after three of them, as long as there is one', () => {
    expect(easierAfter(2, 'hard')).toBeNull();
    expect(easierAfter(3, 'hard')).toBe('normal');
    expect(easierAfter(5, 'normal')).toBe('easy');
    expect(easierAfter(9, 'easy')).toBeNull();
  });

  it('gives another tip each time, and points at the workshop when there is money', () => {
    expect(tipFor('hull', 1)).not.toEqual(tipFor('hull', 2));
    expect(tipFor('hull', 2, true).en).toContain('workshop');
    expect(tipFor('collision', 1, true)).toEqual(tipFor('collision', 1));
  });
});
