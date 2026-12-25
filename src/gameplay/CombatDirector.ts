import { MIN_TELEGRAPH_SECONDS } from '@/contracts/telegraph';

export type Difficulty = 'easy' | 'normal' | 'hard';

interface DifficultySettings {
  /** Factor on damage the player takes. */
  playerDamage: number;
  /** Factor on the toughness of every alien. */
  toughness: number;
  /** Factor on the aiming error of enemies. */
  aimError: number;
  /** Enemies allowed to attack the player at the same time. */
  attackers: number;
  /** Factor on warning times. */
  warning: number;
  /** Factor on the pauses between boss attacks. */
  pause: number;
}

const SETTINGS: Readonly<Record<Difficulty, DifficultySettings>> = {
  easy: {
    playerDamage: 0.6,
    toughness: 0.85,
    aimError: 1.7,
    attackers: 3,
    warning: 1.25,
    pause: 1.35,
  },
  normal: {
    playerDamage: 1,
    toughness: 1,
    aimError: 1,
    attackers: 5,
    warning: 1,
    pause: 1,
  },
  hard: {
    playerDamage: 1.4,
    toughness: 1.12,
    aimError: 0.6,
    attackers: 8,
    warning: 0.85,
    pause: 0.75,
  },
};

/** Keeps fights fair: how many enemies attack at once, how well they aim, how long they warn. */
export class CombatDirector {
  private readonly attackers = new Map<number, number>();
  private readonly settings: DifficultySettings;

  constructor(readonly difficulty: Difficulty = 'normal') {
    this.settings = SETTINGS[difficulty];
  }

  get playerDamage(): number {
    return this.settings.playerDamage;
  }

  get toughness(): number {
    return this.settings.toughness;
  }

  get aimError(): number {
    return this.settings.aimError;
  }

  get pause(): number {
    return this.settings.pause;
  }

  /** Warning time of a heavy attack at this difficulty, never below what is fair. */
  warningTime(seconds: number): number {
    return Math.max(MIN_TELEGRAPH_SECONDS, seconds * this.settings.warning);
  }

  /** Asks for permission to attack until `until`. Whoever is refused keeps circling. */
  requestAttack(entityId: number, now: number, until: number): boolean {
    for (const [id, end] of this.attackers) if (end <= now) this.attackers.delete(id);
    if (!this.attackers.has(entityId) && this.attackers.size >= this.settings.attackers) {
      return false;
    }
    this.attackers.set(entityId, until);
    return true;
  }

  endAttack(entityId: number): void {
    this.attackers.delete(entityId);
  }
}
