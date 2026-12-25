import {
  AMMO_IDS,
  CHAPTER_UNLOCKS,
  HULLS,
  pay,
  PRIMARY_IDS,
  SECONDARY_IDS,
  UPGRADE_IDS,
  upgradePrice,
} from '@/gameplay/progression';
import type { Hangar, Price } from '@/gameplay/progression';
import type { AbilityId } from '@/gameplay/abilities';

import { isChapterFinished, upgradeCap } from './campaign';
import type { SaveData } from './save';

export const ABILITY_IDS: readonly AbilityId[] = [
  'emp',
  'shieldBurst',
  'decoy',
  'escortDrone',
  'overdrive',
];

export type ItemKind = 'hull' | 'primary' | 'secondary' | 'ammo' | 'ability' | 'paint' | 'neon';

/** Prices of everything that is not there from the start. */
const PRICES: Readonly<Record<string, Price>> = {
  gatlingRail: { scrap: 260, cores: 0 },
  shieldBurst: { scrap: 240, cores: 0 },
  rocketSwarm: { scrap: 380, cores: 0 },
  decoy: { scrap: 300, cores: 0 },
  plasmaScatter: { scrap: 480, cores: 1 },
  thermal: { scrap: 420, cores: 0 },
  gunship: { scrap: 850, cores: 2 },
  gravityMine: { scrap: 520, cores: 1 },
  beamLaser: { scrap: 750, cores: 2 },
  piercing: { scrap: 600, cores: 1 },
  heavyTorpedo: { scrap: 760, cores: 2 },
  escortDrone: { scrap: 640, cores: 1 },
  vanguard: { scrap: 1250, cores: 3 },
  arc: { scrap: 800, cores: 1 },
  riftLance: { scrap: 1400, cores: 3 },
  ion: { scrap: 900, cores: 2 },
  overdrive: { scrap: 1200, cores: 2 },
};
const COLOUR_PRICE: Price = { scrap: 60, cores: 0 };

export function priceOf(id: string): Price {
  return PRICES[id] ?? COLOUR_PRICE;
}

/** Chapter whose boss brings an item into the workshop, or 0 when it is there from the start. */
export function chapterOf(id: string): number {
  for (const [chapter, ids] of Object.entries(CHAPTER_UNLOCKS)) {
    if (ids.includes(id)) return Number(chapter);
  }
  return 0;
}

export function isForSale(save: SaveData, id: string): boolean {
  const chapter = chapterOf(id);
  return chapter === 0 || isChapterFinished(save, chapter);
}

export function buyItem(save: SaveData, id: string): boolean {
  const { hangar } = save;
  if (hangar.owned.includes(id) || !isForSale(save, id) || !pay(hangar, priceOf(id))) return false;
  hangar.owned.push(id);
  return true;
}

/** Whether the workshop has something useful the player could pay for right now. */
export function hasAffordable(save: SaveData): boolean {
  const { hangar } = save;
  const canPay = ({ scrap, cores }: Price): boolean =>
    hangar.scrap >= scrap && hangar.cores >= cores;
  const cap = upgradeCap(save);
  return (
    UPGRADE_IDS.some((id) => {
      const level = hangar.upgrades[id];
      return level < cap && canPay(upgradePrice(level));
    }) ||
    Object.entries(PRICES).some(
      ([id, price]) => !hangar.owned.includes(id) && isForSale(save, id) && canPay(price),
    )
  );
}

/** Fits an owned item. `slot` chooses between the two ability keys. */
export function equipItem(hangar: Hangar, kind: ItemKind, id: string, slot: 0 | 1 = 0): boolean {
  if (!hangar.owned.includes(id)) return false;
  switch (kind) {
    case 'hull':
      hangar.hull = HULLS.find((known) => known === id) ?? hangar.hull;
      break;
    case 'primary':
      hangar.primary = PRIMARY_IDS.find((known) => known === id) ?? hangar.primary;
      break;
    case 'secondary':
      hangar.secondary = SECONDARY_IDS.find((known) => known === id) ?? hangar.secondary;
      break;
    case 'ammo':
      hangar.ammo = AMMO_IDS.find((known) => known === id) ?? hangar.ammo;
      break;
    case 'ability':
      equipAbility(hangar, id, slot);
      break;
    case 'paint':
      hangar.paint = id;
      break;
    case 'neon':
      hangar.neon = id;
      break;
  }
  return true;
}

function equipAbility(hangar: Hangar, id: string, slot: 0 | 1): void {
  const ability = ABILITY_IDS.find((known) => known === id);
  if (!ability) return;
  const [first = null, second = null] = hangar.abilities;
  const slots: [AbilityId | null, AbilityId | null] = [first, second];
  // Fitting it in the other slot swaps the two instead of having it twice.
  const old = slots.indexOf(ability);
  if (old >= 0) slots[old as 0 | 1] = slots[slot];
  slots[slot] = ability;
  hangar.abilities = slots.filter((entry) => entry !== null);
}
