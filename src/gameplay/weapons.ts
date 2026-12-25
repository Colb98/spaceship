import type { DamageKind } from '@/contracts/surfaces';

/** One kind of gun or launcher. The view picks the projectile look from `id`. */
export interface WeaponDef {
  id: string;
  damageKind: DamageKind;
  damage: number;
  /** Seconds between shots. */
  interval: number;
  /** Metres per second, added to the speed of the shooter. */
  speed: number;
  /** Seconds before the projectile fades. Range is about `speed * life`. */
  life: number;
  /** Collision radius of the projectile. Generous radii make aiming forgiving. */
  radius: number;
  /** Random cone half angle, radians. */
  spread: number;
  pellets: number;
  /** Heat per shot; at 1 the weapon locks until it has cooled down. */
  heat: number;
  /** 0 for a direct hit only. */
  blastRadius: number;
  /** Turn rate towards the target in radians per second, 0 for unguided. */
  homing: number;
}

/** Weapons of the player at upgrade level 1. Damage is per barrel; both wing guns fire together. */
export const PLAYER_WEAPONS = {
  pulseCannon: {
    id: 'pulseCannon',
    damageKind: 'plasma',
    damage: 6,
    interval: 0.115,
    speed: 1150,
    life: 1.15,
    radius: 1.1,
    spread: 0.0025,
    pellets: 1,
    heat: 0.026,
    blastRadius: 0,
    homing: 0,
  },
  gatlingRail: {
    id: 'gatlingRail',
    damageKind: 'kinetic',
    damage: 3,
    interval: 0.05,
    speed: 1500,
    life: 0.85,
    radius: 0.9,
    spread: 0.009,
    pellets: 1,
    heat: 0.0125,
    blastRadius: 0,
    homing: 0,
  },
  plasmaScatter: {
    id: 'plasmaScatter',
    damageKind: 'plasma',
    damage: 6,
    interval: 0.52,
    speed: 820,
    life: 0.55,
    radius: 1.6,
    spread: 0.055,
    pellets: 6,
    heat: 0.11,
    blastRadius: 0,
    homing: 0,
  },
  riftLance: {
    id: 'riftLance',
    damageKind: 'rift',
    damage: 50,
    interval: 0.95,
    speed: 3200,
    life: 0.6,
    radius: 1.8,
    spread: 0,
    pellets: 1,
    heat: 0.24,
    blastRadius: 0,
    homing: 0,
  },
  homingMissile: {
    id: 'homingMissile',
    damageKind: 'explosive',
    damage: 70,
    interval: 0.35,
    speed: 420,
    life: 5,
    radius: 1.4,
    spread: 0.02,
    pellets: 1,
    heat: 0,
    blastRadius: 16,
    homing: 2.6,
  },
} as const satisfies Record<string, WeaponDef>;
