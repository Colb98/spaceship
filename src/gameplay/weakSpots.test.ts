import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { Hauler } from './enemies/Hauler';
import { Leviathan } from './enemies/Leviathan';
import { Mycelion } from './enemies/Mycelion';
import { Revenant } from './enemies/Revenant';
import { SiegeGun } from './enemies/SiegeGun';
import { TempestPair } from './enemies/TempestTwins';
import { Storm } from './hazards/Storm';
import { weakSpotsToRef } from './weakSpots';
import type { WeakSpot } from './weakSpots';
import type { Entity } from './Entity';
import { World } from './World';

const partsOf = (entity: Entity, isWanted: (spot: WeakSpot) => boolean): string[] =>
  weakSpotsToRef(entity, [])
    .filter(isWanted)
    .map(({ part }) => part);
const isOpen = (spot: WeakSpot): boolean => spot.isOpen;

describe('weak spots of single enemies', () => {
  it('shows nothing of a ship behind a shield without end', () => {
    const { gale } = new TempestPair(new Storm({ clouds: [] }));
    expect(partsOf(gale, isOpen)).toContain('hull');
    gale.parts.shield = Infinity;
    expect(partsOf(gale, isOpen)).toEqual([]);
  });

  it('points at a thin hull only when no part is left that hurts more', () => {
    const hauler = new Hauler([]);
    expect(partsOf(hauler, isOpen)).not.toContain('hull');
    for (const id of ['pod_1', 'pod_2', 'pod_3', 'engine_l', 'engine_r']) {
      hauler.parts.damage(id, 95);
    }
    // The pods carry some of it on into the hull, which holds.
    expect(partsOf(hauler, isOpen)).toEqual(['hull']);

    const gun = new SiegeGun(100);
    expect(partsOf(gun, isOpen)).toEqual(['hull']);
    gun.parts.setArmour('breech', 0);
    expect(partsOf(gun, isOpen)).toEqual(['breech']);
  });

  it('takes the ace apart although he is small', () => {
    const ace = new Revenant();
    expect(partsOf(ace, (spot) => spot.isOpen && spot.isKey).sort()).toEqual([
      'claw',
      'engine',
      'wing_l',
      'wing_r',
    ]);
  });

  it('knows which joint of the serpent a link carries', () => {
    const serpent = new Leviathan();
    const zones = serpent.links.flatMap((link) => weakSpotsToRef(link, []));
    expect(zones.map(({ zone }) => zone)).toEqual(
      [1, 2, 3, 4, 5, 6].map((n) => `joint_${String(n)}`),
    );
    expect(zones.every((spot) => spot.isOpen && spot.softness === 0.5)).toBe(true);
  });

  it('tells that no shot from outside gets to the heart in the stomach', () => {
    const giant = new Mycelion(new World('a'), Vector3.Zero());
    const heart = weakSpotsToRef(giant, []).find(({ part }) => part === 'heart');
    expect(heart?.isVeiled).toBe(true);
  });
});
