import type { Rng } from '@/core/Rng';
import type { Text } from '@/contracts/text';

import type { FlightStats } from '../FlightModel';
import type { PartSpec, ShieldSpec } from '../PartModel';
import type { PlayerLoadout, PlayerShip } from '../PlayerShip';
import type { WeaponDef } from '../weapons';

export type BoonId =
  | 'firepower'
  | 'coolant'
  | 'warheads'
  | 'plating'
  | 'capacitor'
  | 'engine'
  | 'thrusters'
  | 'tank'
  | 'kits'
  | 'salvage'
  | 'siphon'
  | 'reflexes'
  | 'wingman';

export interface BoonDef {
  id: BoonId;
  name: Text;
  /** What it does, in one line. */
  effect: Text;
  /** Times it can be taken in one run. */
  most: number;
  /** Icon of the interface that stands for it. */
  glyph: string;
}

const t = (vi: string, en: string): Text => ({ vi, en });

/** Gifts of the breaks between the waves. They last until the run is over. */
export const BOONS: Readonly<Record<BoonId, BoonDef>> = {
  firepower: {
    id: 'firepower',
    name: t('Nòng siêu tải', 'Overcharged barrels'),
    effect: t('Súng chính mạnh hơn 18%', 'Primary gun hits 18% harder'),
    most: 5,
    glyph: 'pulseCannon',
  },
  coolant: {
    id: 'coolant',
    name: t('Chất làm mát', 'Coolant'),
    effect: t('Mỗi phát bắn nóng ít hơn 25%', 'Every shot heats the gun 25% less'),
    most: 3,
    glyph: 'overdrive',
  },
  warheads: {
    id: 'warheads',
    name: t('Đầu đạn dự trữ', 'Spare warheads'),
    effect: t(
      'Thêm 40% đạn vũ khí phụ, và mạnh hơn 15%',
      '40% more secondary shots, each 15% stronger',
    ),
    most: 4,
    glyph: 'homingMissile',
  },
  plating: {
    id: 'plating',
    name: t('Giáp chồng lớp', 'Layered plating'),
    effect: t('Mọi bộ phận chịu ít hơn 12% sát thương', 'Every part takes 12% less damage'),
    most: 5,
    glyph: 'hull',
  },
  capacitor: {
    id: 'capacitor',
    name: t('Tụ khiên', 'Shield capacitor'),
    effect: t('Khiên dày hơn 25% và hồi nhanh hơn', 'Shield 25% larger, and quicker to return'),
    most: 4,
    glyph: 'shieldBurst',
  },
  engine: {
    id: 'engine',
    name: t('Động cơ tinh chỉnh', 'Tuned engines'),
    effect: t('Bay nhanh hơn 9%', 'Fly 9% faster'),
    most: 4,
    glyph: 'engine',
  },
  thrusters: {
    id: 'thrusters',
    name: t('Ống đẩy cạnh', 'Side thrusters'),
    effect: t('Né lại được sớm hơn 22%', 'Dodge again 22% sooner'),
    most: 3,
    glyph: 'wings',
  },
  tank: {
    id: 'tank',
    name: t('Vòi phun tiết kiệm', 'Lean injectors'),
    effect: t('Tăng tốc tốn ít hơn 30% nhiên liệu', 'Boost burns 30% less fuel'),
    most: 3,
    glyph: 'fuel',
  },
  kits: {
    id: 'kits',
    name: t('Hộp sửa chữa', 'Repair locker'),
    effect: t('Thêm hai bộ sửa khẩn cấp', 'Two more emergency repair kits'),
    most: 6,
    glyph: 'repairKit',
  },
  salvage: {
    id: 'salvage',
    name: t('Thợ săn phế liệu', 'Salvage rights'),
    effect: t('Mỗi lần hạ địch được thêm 15% điểm', 'Every kill scores 15% more'),
    most: 4,
    glyph: 'scrap',
  },
  siphon: {
    id: 'siphon',
    name: t('Ống hút năng lượng', 'Siphon'),
    effect: t('Mỗi lần hạ địch nạp lại một phần khiên', 'Every kill refills some of the shield'),
    most: 3,
    glyph: 'reactor',
  },
  reflexes: {
    id: 'reflexes',
    name: t('Phản xạ Ace', 'Ace reflexes'),
    effect: t(
      'Khi thân tàu nguy kịch, thời gian chậm lại 6 giây, mỗi đợt một lần',
      'When the hull turns critical, time slows for 6 seconds, once per wave',
    ),
    most: 1,
    glyph: 'cockpit',
  },
  wingman: {
    id: 'wingman',
    name: t('Đồng đội', 'Wingman'),
    effect: t('Một phi công bạn bay cùng bạn', 'A friendly pilot flies with you'),
    most: 2,
    glyph: 'escort',
  },
};
export const BOON_IDS = Object.keys(BOONS) as BoonId[];

export function countOf(boons: readonly BoonId[], id: BoonId): number {
  return boons.filter((boon) => boon === id).length;
}

/** Three different gifts that can still be taken. */
export function offerBoons(rng: Rng, taken: readonly BoonId[], count = 3): BoonId[] {
  const open = BOON_IDS.filter((id) => countOf(taken, id) < BOONS[id].most);
  const offer: BoonId[] = [];
  while (offer.length < count && open.length > 0) {
    offer.push(...open.splice(rng.int(0, open.length - 1), 1));
  }
  return offer;
}

/** The numbers of a ship while a run changes them. */
interface OpenLoadout {
  flight: FlightStats;
  parts: readonly PartSpec[];
  shield: ShieldSpec;
  primary: WeaponDef;
  secondary: WeaponDef;
  secondaryAmmo: number;
}

/**
 * Loadout of a ship with all gifts of a run. Pure: the loadout from the hangar stays as it is.
 * What acts during the fight, such as the siphon, is not part of it.
 */
export function withBoons(base: PlayerLoadout, boons: readonly BoonId[]): PlayerLoadout {
  const times = (id: BoonId): number => countOf(boons, id);
  const shield = 1.25 ** times('capacitor');
  const speed = 1.09 ** times('engine');
  return {
    ...base,
    flight: {
      ...base.flight,
      maxSpeed: base.flight.maxSpeed * speed,
      boostSpeed: base.flight.boostSpeed * speed,
      dodgeCooldown: base.flight.dodgeCooldown * 0.78 ** times('thrusters'),
      boostBurn: base.flight.boostBurn * 0.7 ** times('tank'),
    },
    shield: {
      capacity: base.shield.capacity * shield,
      rechargeDelay: base.shield.rechargeDelay * 0.88 ** times('capacitor'),
      rechargePerSecond: base.shield.rechargePerSecond * shield,
    },
    primary: {
      ...base.primary,
      damage: base.primary.damage * 1.18 ** times('firepower'),
      heat: base.primary.heat * 0.75 ** times('coolant'),
    },
    secondary: {
      ...base.secondary,
      damage: base.secondary.damage * 1.15 ** times('warheads'),
    },
    secondaryAmmo: Math.round(base.secondaryAmmo * (1 + 0.4 * times('warheads'))),
    repairKits: base.repairKits + 2 * times('kits'),
  };
}

/** Factor on the damage a ship takes, from its plating. */
export function platingOf(boons: readonly BoonId[]): number {
  return 0.88 ** countOf(boons, 'plating');
}

/**
 * Gives a flying ship the numbers of `next`. What the pilot has used up stays used up, but a
 * gift that adds supplies adds them at once.
 */
export function refit(ship: PlayerShip, next: PlayerLoadout): void {
  // The ship reads its loadout anew for every shot, so changing it in place is all it takes.
  const open: OpenLoadout = ship.loadout;
  ship.secondaryAmmo += next.secondaryAmmo - open.secondaryAmmo;
  open.primary = next.primary;
  open.secondary = next.secondary;
  open.secondaryAmmo = next.secondaryAmmo;
  Object.assign(open.shield, next.shield);
  Object.assign(open.flight, next.flight);
  const { stats } = ship.flight;
  stats.dodgeCooldown = next.flight.dodgeCooldown;
  stats.boostBurn = next.flight.boostBurn;
  stats.maxSpeed = next.flight.maxSpeed;
  stats.boostSpeed = next.flight.boostSpeed;
}
