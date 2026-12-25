import { Rng } from '@/core/Rng';

import type { PlayerLoadout, PlayerShip } from '../PlayerShip';
import { countOf, offerBoons, platingOf, refit, withBoons } from './boons';
import type { BoonId } from './boons';
import { FOE_KINDS, FOES, planSector, WAVES_PER_SECTOR } from './waves';
import type { SectorPlan } from './waves';

/** Points for a wave that is beaten, times its number. */
const WAVE_SCORE = 100;
const BOSS_SCORE = 1500;
const BOSS_SCORE_STEP = 600;
/** The multiplier grows by this much with every wave without a broken part, up to the limit. */
const STREAK_STEP = 0.2;
const MAX_STREAK = 10;
/** Share of the score that is paid out in scrap when the run is over. */
const SCRAP_PER_POINT = 0.02;

const KILL_SCORES: ReadonlyMap<string, number> = new Map(
  FOE_KINDS.flatMap((kind) =>
    FOES[kind].entities.map((entity) => [entity, FOES[kind].score] as const),
  ),
);

/**
 * One run through the endless mode, over all its star systems. It holds what lasts longer than a
 * mission: the seed, the score, the gifts, and the supplies that are left.
 */
export class EndlessRun {
  /** Waves that were beaten. */
  wave = 0;
  score = 0;
  /** Waves in a row in which no part of the ship broke. */
  streak = 0;
  readonly boons: BoonId[] = [];
  kills = 0;
  /** Scrap picked up in the systems left behind. */
  scrap = 0;
  /** Seconds in the systems left behind. */
  seconds = 0;
  private readonly rng: Rng;
  private base: PlayerLoadout | null = null;
  /** Supplies on board at the last jump, null at the start. */
  private stock: { repairKits: number; secondaryAmmo: number } | null = null;

  constructor(readonly seed: string) {
    this.rng = new Rng(`endless/${seed}/boons`);
  }

  /** Number of the present star system, from 0. */
  get sector(): number {
    return Math.floor(this.wave / WAVES_PER_SECTOR);
  }

  get plan(): SectorPlan {
    return planSector(this.seed, this.sector);
  }

  /** Factor on all points, from the streak. */
  get multiplier(): number {
    return 1 + STREAK_STEP * Math.min(this.streak, MAX_STREAK);
  }

  /** Scrap for the workshop when the run ends now. */
  get reward(): number {
    return Math.round(this.score * SCRAP_PER_POINT);
  }

  /** Fits everything that was won so far to a ship that has just arrived in a new system. */
  board(ship: PlayerShip): void {
    // Keep the numbers of the hangar before the first gift changes them.
    this.base = structuredClone(ship.loadout);
    this.fit(ship);
    ship.repairKits = this.stock?.repairKits ?? ship.repairKits;
    ship.secondaryAmmo = this.stock?.secondaryAmmo ?? ship.secondaryAmmo;
  }

  /** Takes a gift and fits it at once. */
  take(id: BoonId, ship: PlayerShip): void {
    this.boons.push(id);
    this.fit(ship);
    if (id === 'kits') ship.repairKits += 2;
  }

  offer(): BoonId[] {
    return offerBoons(this.rng, this.boons);
  }

  count(id: BoonId): number {
    return countOf(this.boons, id);
  }

  /** Points for a ship that was destroyed. Returns what it was worth. */
  scoreKill(entityKind: string): number {
    const worth = KILL_SCORES.get(entityKind) ?? 0;
    const points = Math.round(worth * this.multiplier * (1 + 0.15 * this.count('salvage')));
    this.score += points;
    if (worth > 0) this.kills++;
    return points;
  }

  /** A wave is beaten. `isClean` when no part of the ship broke in it. */
  finishWave(isClean: boolean): void {
    this.wave++;
    const isBoss = this.wave % WAVES_PER_SECTOR === 0;
    const worth = isBoss
      ? BOSS_SCORE + BOSS_SCORE_STEP * (this.wave / WAVES_PER_SECTOR - 1)
      : WAVE_SCORE * this.wave;
    this.streak = isClean ? this.streak + 1 : 0;
    this.score += Math.round(worth * this.multiplier);
  }

  /** The ship jumps on: what is left on board comes along. */
  leave(ship: PlayerShip, seconds: number): void {
    this.stock = { repairKits: ship.repairKits, secondaryAmmo: ship.loadout.secondaryAmmo };
    this.scrap += ship.scrap;
    this.seconds += seconds;
  }

  private fit(ship: PlayerShip): void {
    if (!this.base) return;
    refit(ship, withBoons(this.base, this.boons));
  }
}

/** Plating and the bite of late waves act through the damage model, on top of the difficulty. */
export function applyPlating(
  ship: PlayerShip,
  run: EndlessRun,
  { difficulty, bite }: { difficulty: number; bite: number },
): void {
  ship.parts.damageScale = difficulty * platingOf(run.boons) * bite;
}
