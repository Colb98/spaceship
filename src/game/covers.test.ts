import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { Broodmother } from '@/gameplay/enemies/Broodmother';
import { Cruiser } from '@/gameplay/enemies/Cruiser';
import { CrownAnchor } from '@/gameplay/enemies/CrownAnchor';
import { Eclipse } from '@/gameplay/enemies/Eclipse';
import { ForgeTitan } from '@/gameplay/enemies/ForgeTitan';
import { Frigate } from '@/gameplay/enemies/Frigate';
import { Jammer } from '@/gameplay/enemies/Jammer';
import { Leviathan } from '@/gameplay/enemies/Leviathan';
import { LightningRod } from '@/gameplay/enemies/LightningRod';
import { Mycelion } from '@/gameplay/enemies/Mycelion';
import { PrismWarden } from '@/gameplay/enemies/PrismWarden';
import { RiftAnchor } from '@/gameplay/enemies/RiftAnchor';
import { Riftweaver } from '@/gameplay/enemies/Riftweaver';
import { COOLERS, Smelter } from '@/gameplay/enemies/Smelter';
import { SporeNest } from '@/gameplay/enemies/SporeNest';
import { weakSpotsToRef } from '@/gameplay/weakSpots';
import { World } from '@/gameplay/World';

import { coverOf } from './covers';
import { nameOfZone, ZONE_NAMES } from './names';

const world = new World('covers');
const LARGE_ENEMIES = [
  new Frigate(),
  new Jammer(Vector3.Zero()),
  new Smelter(Vector3.Zero()),
  new SporeNest(world, Vector3.Zero()),
  new LightningRod(),
  new RiftAnchor({ toughness: 100, isOpen: false }),
  new CrownAnchor({ toughness: 100 }),
  new Cruiser(),
  new Broodmother(),
  new Leviathan(),
  new ForgeTitan(),
  new Mycelion(world, Vector3.Zero()),
  new PrismWarden(),
  new Riftweaver(),
  new Eclipse(),
];

describe('signs on covered parts', () => {
  it('say for every vital part that is shut what has to go first, and never the general line', () => {
    const general = coverOf(new Frigate(), 'nothing').en;
    for (const enemy of LARGE_ENEMIES) {
      const spots = weakSpotsToRef(enemy, []);
      const shut = spots.filter(({ isOpen, isVeiled }) => !isOpen || isVeiled);
      const vital = shut.filter(({ isVital }) => isVital);
      // With nothing open, the parts themselves have to explain it.
      const asked = spots.some(({ isOpen }) => isOpen) ? vital : shut;
      expect(asked.length, enemy.kind).toBeGreaterThan(0);
      for (const { part } of asked) {
        expect(coverOf(enemy, part).en, `${enemy.kind}/${part}`).not.toBe(general);
      }
    }
  });

  it('changes with the fight', () => {
    const smelter = new Smelter(Vector3.Zero());
    expect(coverOf(smelter, 'furnace').en).toContain('radiators');
    for (const id of COOLERS) smelter.parts.setArmour(id, 1);
    expect(coverOf(smelter, 'furnace').en).toContain('sunshade');
    expect(coverOf(smelter, 'cooler_2').en).toContain('sunshade');
  });

  it('has a name for every part that is marked', () => {
    expect(nameOfZone('bay_2').en).toBe('Hatchery 2');
    for (const enemy of LARGE_ENEMIES) {
      for (const { zone } of weakSpotsToRef(enemy, [])) {
        expect(ZONE_NAMES[zone.replace(/_\d+$/, '')], zone).toBeDefined();
      }
    }
  });
});
