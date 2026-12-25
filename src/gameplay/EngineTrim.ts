import type { PlayerShip } from './PlayerShip';

/** What something does to the engines for a while: a load in tow, the pull of a gravity well. */
export interface Trim {
  /** Factor on the speed the engines reach. */
  factor?: number;
  /** Metres per second on top. */
  bonus?: number;
}

const trims = new WeakMap<PlayerShip, EngineTrim>();

/**
 * Speed limits of the ship as they are right now. Several things may change them at once, each
 * under a name of its own, and all of them end where the loadout began.
 */
export class EngineTrim {
  private readonly entries = new Map<string, Trim>();

  private constructor(private readonly ship: PlayerShip) {}

  static of(ship: PlayerShip): EngineTrim {
    const known = trims.get(ship);
    if (known) return known;
    const trim = new EngineTrim(ship);
    trims.set(ship, trim);
    return trim;
  }

  set(name: string, trim: Trim | null): void {
    if (trim) this.entries.set(name, trim);
    else if (!this.entries.delete(name)) return;
    let factor = 1;
    let bonus = 0;
    for (const entry of this.entries.values()) {
      factor *= entry.factor ?? 1;
      bonus += entry.bonus ?? 0;
    }
    const { stats } = this.ship.flight;
    const { flight } = this.ship.loadout;
    stats.maxSpeed = flight.maxSpeed * factor + bonus;
    stats.boostSpeed = flight.boostSpeed * factor + bonus;
  }
}
