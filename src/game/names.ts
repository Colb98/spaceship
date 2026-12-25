import type { Text } from '@/contracts/text';

/** Names of everything that can be targeted, by entity kind. */
export const ENTITY_NAMES: Readonly<Record<string, Text>> = {
  alien_drone: { vi: 'Drone', en: 'Drone' },
  alien_interceptor: { vi: 'Interceptor', en: 'Interceptor' },
  alien_courier: { vi: 'Tàu đưa tin', en: 'Courier' },
  alien_frigate: { vi: 'Frigate', en: 'Frigate' },
  alien_phantom: { vi: 'Phantom', en: 'Phantom' },
  alien_bomber: { vi: 'Bomber', en: 'Bomber' },
  alien_minelayer: { vi: 'Tàu rải mìn', en: 'Minelayer' },
  alien_mine: { vi: 'Mìn', en: 'Mine' },
  alien_lancer: { vi: 'Lancer', en: 'Lancer' },
  alien_leech: { vi: 'Leech', en: 'Leech' },
  alien_stormcaller: { vi: 'Stormcaller', en: 'Stormcaller' },
  alien_blinker: { vi: 'Blinker', en: 'Blinker' },
  alien_ace: { vi: 'Ace', en: 'Ace' },
  boss_broodmother: { vi: 'Tàu mẹ Broodmother', en: 'The Broodmother' },
};

/** Names of ship zones, without their number. */
export const ZONE_NAMES: Readonly<Record<string, Text>> = {
  hull: { vi: 'Thân', en: 'Hull' },
  core: { vi: 'Lõi', en: 'Core' },
  turret: { vi: 'Tháp pháo', en: 'Turret' },
  engine: { vi: 'Động cơ', en: 'Engine' },
  engine_l: { vi: 'Động cơ trái', en: 'Left engine' },
  engine_r: { vi: 'Động cơ phải', en: 'Right engine' },
  wing_l: { vi: 'Cánh trái', en: 'Left wing' },
  wing_r: { vi: 'Cánh phải', en: 'Right wing' },
  bay: { vi: 'Khoang ấp', en: 'Hatchery' },
  laser: { vi: 'Dàn laser', en: 'Laser' },
  launcher: { vi: 'Bệ phóng', en: 'Launcher' },
  emitter: { vi: 'Máy phát EMP', en: 'EMP emitter' },
  lens: { vi: 'Thấu kính', en: 'Lens' },
  coil: { vi: 'Cuộn sét', en: 'Storm coil' },
  sac: { vi: 'Túi mìn', en: 'Mine sac' },
};
