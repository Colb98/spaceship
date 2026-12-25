import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Ace } from '@/gameplay/enemies/Ace';
import type { AceTrick } from '@/gameplay/enemies/Ace';
import { Blinker } from '@/gameplay/enemies/Blinker';
import { Bomber } from '@/gameplay/enemies/Bomber';
import type { EnemyShip } from '@/gameplay/enemies/EnemyShip';
import { Lancer } from '@/gameplay/enemies/Lancer';
import { Leech } from '@/gameplay/enemies/Leech';
import { Minelayer } from '@/gameplay/enemies/Minelayer';
import { Phantom } from '@/gameplay/enemies/Phantom';
import { createStormPair } from '@/gameplay/enemies/Stormcaller';
import { FOES } from '@/gameplay/endless/waves';
import type { FoeGroup, FoeKind } from '@/gameplay/endless/waves';
import type { Mission } from '@/gameplay/Mission';

const TRICKS: readonly AceTrick[] = ['emp', 'decoy', 'shieldBurst', 'overdrive'];

/** Units of one kind around a place. */
const CREATE: Readonly<Record<FoeKind, (m: Mission, units: number, at: Vector3) => EnemyShip[]>> = {
  drones: (m, units, at) => {
    return Array.from({ length: units }, (_, i) =>
      m.drones(FOES.drones.ships, at.add(at.normalizeToNew().scale(i * 160))),
    ).flat();
  },
  interceptors: (m, units, at) => m.interceptors(units, at),
  leeches: (m, units, at) => m.squad(units * FOES.leeches.ships, () => new Leech(), at),
  phantoms: (m, units, at) => m.squad(units, () => new Phantom(), at),
  bombers: (m, units, at) => m.squad(units, () => new Bomber(), at),
  lancers: (m, units, at) => m.squad(units, () => new Lancer(), at),
  minelayers: (m, units, at) => m.squad(units, () => new Minelayer(), at),
  stormcallers: (m, units, at) => {
    const ships = Array.from({ length: units }, () => createStormPair()).flat();
    return m.squad(ships.length, () => ships.shift() ?? new Blinker(), at);
  },
  blinkers: (m, units, at) => m.squad(units, () => new Blinker(), at),
  frigate: (m, _units, at) => [m.frigate(at)],
  aces: (m, units, at) => {
    return m.squad(
      units,
      () => new Ace({ tricks: [m.world.rng.pick(TRICKS)], toughness: 0.75 }),
      at,
    );
  },
};

/** Metres from the middle of the arena at which foes turn round, and where they really must. */
const LEASH = { from: 1700, to: 2600, pull: 340 } as const;

/** Keeps a fight near the stations: foes do not lead the ship off into empty space. */
export function holdTogether(ships: readonly EnemyShip[], dt: number): void {
  for (const ship of ships) {
    const distance = ship.position.length();
    if (!ship.isAlive || distance < LEASH.from) continue;
    const share = Math.min(1, (distance - LEASH.from) / (LEASH.to - LEASH.from));
    ship.velocity.addInPlace(ship.position.scale((-share * LEASH.pull * dt) / distance));
  }
}

/** Ahead of the ship while it is in the arena; on the way back to it when it has strayed. */
function approach(m: Mission, ahead: number, side: number, up: number): Vector3 {
  const { position } = m.player;
  const distance = position.length();
  if (distance < LEASH.from) return m.around(ahead, side, up);
  const home = position.scale(-1 / distance);
  const across = Vector3.Cross(Vector3.UpReadOnly, home).normalize().scaleInPlace(side);
  const at = position.add(home.scaleInPlace(ahead)).addInPlace(across);
  at.y += up;
  return at;
}

/** Brings a group in, its kinds a little apart from each other. */
export function sendGroup(m: Mission, group: FoeGroup, vigour: number, ahead: number): EnemyShip[] {
  const { rng } = m.world;
  const side = rng.chance(0.5) ? 1 : -1;
  return group.foes.flatMap(({ kind, units }, i) => {
    const at = approach(
      m,
      ahead,
      side * (250 + i * 420) * (i % 2 === 0 ? 1 : -1),
      rng.range(-120, 220),
    );
    const ships = CREATE[kind](m, units, at);
    for (const ship of ships) ship.parts.damageScale = 1 / vigour;
    return ships;
  });
}

export const FOE_NAMES = {
  drones: { vi: 'drone', en: 'drones' },
  interceptors: { vi: 'Interceptor', en: 'Interceptors' },
  leeches: { vi: 'Leech', en: 'Leeches' },
  phantoms: { vi: 'Phantom', en: 'Phantoms' },
  bombers: { vi: 'Bomber', en: 'Bombers' },
  lancers: { vi: 'Lancer', en: 'Lancers' },
  minelayers: { vi: 'tàu rải mìn', en: 'Minelayers' },
  stormcallers: { vi: 'Stormcaller', en: 'Stormcallers' },
  blinkers: { vi: 'Blinker', en: 'Blinkers' },
  frigate: { vi: 'một Frigate', en: 'a frigate' },
  aces: { vi: 'Ace', en: 'Aces' },
} as const satisfies Record<FoeKind, { vi: string; en: string }>;
