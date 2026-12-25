import { describe, expect, it } from 'vitest';

import { createSave } from './save';
import { buyItem, chapterOf, equipItem, isForSale, priceOf } from './shop';

describe('workshop', () => {
  it('sells an item only after its chapter, once, and for its price', () => {
    const save = createSave();
    save.hangar.scrap = 1000;
    expect(chapterOf('gatlingRail')).toBe(1);
    expect(buyItem(save, 'gatlingRail')).toBe(false);
    save.stars['1-5'] = 1;
    expect(isForSale(save, 'gatlingRail')).toBe(true);
    expect(buyItem(save, 'gatlingRail')).toBe(true);
    expect(save.hangar.scrap).toBe(1000 - priceOf('gatlingRail').scrap);
    expect(buyItem(save, 'gatlingRail')).toBe(false);
  });

  it('fits only what is owned, and swaps abilities between the slots', () => {
    const { hangar } = createSave();
    expect(equipItem(hangar, 'primary', 'gatlingRail')).toBe(false);
    expect(hangar.primary).toBe('pulseCannon');
    hangar.owned.push('decoy');
    expect(equipItem(hangar, 'ability', 'decoy', 1)).toBe(true);
    expect(hangar.abilities).toEqual(['emp', 'decoy']);
    equipItem(hangar, 'ability', 'decoy', 0);
    expect(hangar.abilities).toEqual(['decoy', 'emp']);
  });
});
