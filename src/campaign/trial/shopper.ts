import { UPGRADE_IDS, buyUpgrade, upgradePrice } from '@/gameplay/progression';
import type { Hangar, Price, UpgradeId } from '@/gameplay/progression';

import { upgradeCap } from '../campaign';
import type { SaveData } from '../save';
import { buyItem, equipItem, isForSale, priceOf } from '../shop';
import type { ItemKind } from '../shop';

/** What somebody wants from the workshop besides better ship parts, best first. */
export interface Taste {
  /** Weapons, ammunition, abilities and hulls. The first ones that are for sale get bought. */
  wishes: readonly { kind: ItemKind; id: string; slot?: 0 | 1 }[];
  /** Parts from the one that is improved first to the last. */
  parts: readonly UpgradeId[];
}

const PARTS = ['hull', 'reactor', 'engine', 'wings', 'cockpit'] as const;

/** Buys the new things that suit, and otherwise keeps all parts on about the same level. */
const SENSIBLE: Taste = {
  wishes: [
    { kind: 'ability', id: 'shieldBurst', slot: 1 },
    { kind: 'primary', id: 'gatlingRail' },
    { kind: 'ammo', id: 'thermal' },
    { kind: 'hull', id: 'gunship' },
    { kind: 'primary', id: 'beamLaser' },
    { kind: 'hull', id: 'vanguard' },
    { kind: 'primary', id: 'riftLance' },
    { kind: 'ability', id: 'overdrive', slot: 0 },
  ],
  parts: PARTS,
};

/** Buys everything there is as soon as it is there. */
const COLLECTOR: Taste = {
  wishes: [
    { kind: 'ability', id: 'shieldBurst', slot: 1 },
    { kind: 'primary', id: 'gatlingRail' },
    { kind: 'secondary', id: 'rocketSwarm' },
    { kind: 'ability', id: 'decoy', slot: 0 },
    { kind: 'primary', id: 'plasmaScatter' },
    { kind: 'ammo', id: 'thermal' },
    { kind: 'hull', id: 'gunship' },
    { kind: 'secondary', id: 'gravityMine' },
    { kind: 'primary', id: 'beamLaser' },
    { kind: 'ammo', id: 'piercing' },
    { kind: 'secondary', id: 'heavyTorpedo' },
    { kind: 'ability', id: 'escortDrone', slot: 0 },
    { kind: 'hull', id: 'vanguard' },
    { kind: 'ammo', id: 'arc' },
    { kind: 'primary', id: 'riftLance' },
    { kind: 'ammo', id: 'ion' },
    { kind: 'ability', id: 'overdrive', slot: 0 },
  ],
  parts: PARTS,
};

/** Buys parts only: the plainest way through the campaign. */
const THRIFTY: Taste = {
  wishes: [{ kind: 'ability', id: 'shieldBurst', slot: 1 }],
  parts: PARTS,
};

export const TASTES = { sensible: SENSIBLE, collector: COLLECTOR, thrifty: THRIFTY } as const;
export type TasteId = keyof typeof TASTES;

export interface Purchase {
  id: string;
  price: Price;
}

/** Visits the workshop: buys what the taste asks for until the money is gone, and fits it. */
export function goShopping(save: SaveData, taste: Taste): Purchase[] {
  const bought: Purchase[] = [];
  const { hangar } = save;
  for (;;) {
    const wish = taste.wishes.find(({ id }) => !hangar.owned.includes(id) && isForSale(save, id));
    // A new thing comes first, but not before the ship is up to the job.
    const part = weakestPart(hangar, taste.parts, upgradeCap(save));
    const isBehind = part !== null && hangar.upgrades[part] < upgradeCap(save) - 1;
    if (wish && !isBehind) {
      if (!buyItem(save, wish.id)) break;
      bought.push({ id: wish.id, price: priceOf(wish.id) });
      equipItem(hangar, wish.kind, wish.id, wish.slot);
      continue;
    }
    if (!part) break;
    const price = upgradePrice(hangar.upgrades[part]);
    if (!buyUpgrade(hangar, part, upgradeCap(save))) break;
    bought.push({ id: part, price });
  }
  return bought;
}

function weakestPart(hangar: Hangar, order: readonly UpgradeId[], cap: number): UpgradeId | null {
  let weakest: UpgradeId | null = null;
  for (const id of order) {
    if (hangar.upgrades[id] >= cap) continue;
    if (!weakest || hangar.upgrades[id] < hangar.upgrades[weakest]) weakest = id;
  }
  return weakest;
}

/** Mean level of the ship parts. */
export function meanLevel({ upgrades }: Hangar): number {
  return UPGRADE_IDS.reduce((sum, id) => sum + upgrades[id], 0) / UPGRADE_IDS.length;
}
