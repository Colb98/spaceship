import { MIN_TELEGRAPH_SECONDS } from '@/contracts/telegraph';

export type Difficulty = 'easy' | 'normal' | 'hard';

/** How much the ship helps the pilot to hit, see `AimAssist`. */
export interface AssistLevel {
  /** Shots this far off are bent onto the target, radians. */
  cone: number;
  /** Share of the course of a target that the view follows by itself. */
  pull: number;
  /** How much heavier it gets to slip off a target, 0 to 1. */
  friction: number;
  /** Shots pass for hits on small ships when they miss by no more than this, metres. */
  margin: number;
}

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
  /** Factor on speed and turn rate of alien ships: how hard they are to follow. */
  agility: number;
  assist: AssistLevel;
}

const SETTINGS: Readonly<Record<Difficulty, DifficultySettings>> = {
  easy: {
    playerDamage: 0.6,
    // As tough as on normal, so that a kill still feels earned; they are only easier to hit.
    toughness: 1,
    aimError: 1.7,
    attackers: 3,
    warning: 1.25,
    pause: 1.35,
    agility: 0.78,
    assist: { cone: 0.058, pull: 0.62, friction: 0.5, margin: 2.6 },
  },
  normal: {
    playerDamage: 1,
    toughness: 1,
    aimError: 1,
    attackers: 5,
    warning: 1,
    pause: 1,
    agility: 0.94,
    assist: { cone: 0.026, pull: 0.32, friction: 0.3, margin: 0.9 },
  },
  hard: {
    playerDamage: 1.4,
    toughness: 1.12,
    aimError: 0.6,
    attackers: 8,
    warning: 0.85,
    pause: 0.75,
    agility: 1,
    assist: { cone: 0.011, pull: 0, friction: 0, margin: 0 },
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

  get agility(): number {
    return this.settings.agility;
  }

  get assist(): AssistLevel {
    return this.settings.assist;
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
