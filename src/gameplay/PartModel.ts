import { PartState } from '@/contracts/parts';

export interface PartSpec {
  id: string;
  /** Damage the part takes before it breaks. Internal: the player never sees a number. */
  toughness: number;
  /** The owner dies when a vital part breaks. */
  isVital?: boolean;
  /** Share of the damage to this part, once broken, that goes on into the vital part. */
  overflow?: number;
  /** Starting armour, see `PartModel.setArmour`. */
  armour?: number;
}

export interface ShieldSpec {
  capacity: number;
  /** Seconds without damage before it recharges. */
  rechargeDelay: number;
  rechargePerSecond: number;
}

export interface PartChange {
  part: string;
  previous: PartState;
  state: PartState;
}

export interface DamageResult {
  /** The shield took everything. */
  wasShielded: boolean;
  shieldCollapsed: boolean;
  /** Armour stopped nearly everything: the shot was wasted on this part. */
  wasDeflected: boolean;
  changes: PartChange[];
  isFatal: boolean;
}

const SCRATCHED_BELOW = 0.74;
const CRITICAL_BELOW = 0.38;
const DEFAULT_OVERFLOW = 0.7;
/** From this armour on, hits count as deflected: they look and sound like it. */
const DEFLECT_ARMOUR = 0.6;

interface PartRuntime {
  readonly spec: PartSpec;
  toughness: number;
  remaining: number;
  armour: number;
  state: PartState;
}

/**
 * Damage by part, for the player ship and for enemies alike. A hit damages the part it lands
 * on; once that part is broken, most of the damage carries on into the vital part.
 */
export class PartModel {
  shield = 0;
  /** Factor on incoming damage: difficulty, armour abilities. */
  damageScale = 1;
  /** Factor on the toughness of all parts, set by the mission. 1 is what the plans say. */
  hardness = 1;

  private readonly parts = new Map<string, PartRuntime>();
  private readonly vital: PartRuntime;
  private timeSinceDamage = Infinity;

  constructor(
    specs: readonly PartSpec[],
    readonly shieldSpec: ShieldSpec | null = null,
  ) {
    let vital: PartRuntime | undefined;
    for (const spec of specs) {
      const part: PartRuntime = {
        spec,
        toughness: spec.toughness,
        remaining: spec.toughness,
        armour: spec.armour ?? 0,
        state: PartState.Intact,
      };
      this.parts.set(spec.id, part);
      if (spec.isVital) vital ??= part;
    }
    if (!vital) throw new Error('A PartModel needs a vital part');
    this.vital = vital;
    this.shield = shieldSpec?.capacity ?? 0;
  }

  get isDestroyed(): boolean {
    for (const part of this.parts.values()) {
      if (part.spec.isVital && part.state === PartState.Broken) return true;
    }
    return false;
  }

  get isShieldUp(): boolean {
    return this.shield > 0;
  }

  stateOf(id: string): PartState {
    return this.parts.get(id)?.state ?? PartState.Intact;
  }

  /** 0 to 1, for shaders that fade damage in. Never shown as a number. */
  conditionOf(id: string): number {
    const part = this.parts.get(id);
    return part ? part.remaining / part.toughness : 1;
  }

  /** 0 lets all damage through, 1 stops everything: closed bay doors, a shielded core. */
  setArmour(id: string, armour: number): void {
    const part = this.parts.get(id);
    if (part) part.armour = armour;
  }

  armourOf(id: string): number {
    return this.parts.get(id)?.armour ?? 0;
  }

  isVital(id: string): boolean {
    return this.parts.get(id)?.spec.isVital === true;
  }

  /** Number of the given parts that are broken. */
  countBroken(ids: readonly string[]): number {
    return ids.filter((id) => this.stateOf(id) === PartState.Broken).length;
  }

  ids(): IterableIterator<string> {
    return this.parts.keys();
  }

  step(dt: number): boolean {
    this.timeSinceDamage += dt;
    const spec = this.shieldSpec;
    if (!spec || this.shield >= spec.capacity || this.timeSinceDamage < spec.rechargeDelay) {
      return false;
    }
    const wasUp = this.shield > 0;
    this.shield = Math.min(spec.capacity, this.shield + spec.rechargePerSecond * dt);
    return !wasUp;
  }

  /** Applies damage to a part. Pass `ignoresShield` for collisions and corrosion. */
  damage(id: string, amount: number, ignoresShield = false): DamageResult {
    const result: DamageResult = {
      wasShielded: false,
      shieldCollapsed: false,
      wasDeflected: false,
      changes: [],
      isFatal: false,
    };
    let left = (amount * this.damageScale) / this.hardness;
    if (left <= 0) return result;
    this.timeSinceDamage = 0;

    if (!ignoresShield && this.shield > 0) {
      const absorbed = Math.min(this.shield, left);
      this.shield -= absorbed;
      left -= absorbed;
      result.shieldCollapsed = this.shield <= 0;
      if (left <= 0) {
        result.wasShielded = true;
        return result;
      }
    }

    const part = this.parts.get(id) ?? this.vital;
    result.wasDeflected = part.armour >= DEFLECT_ARMOUR;
    left *= 1 - part.armour;
    const taken = Math.min(part.remaining, left);
    this.setRemaining(part, part.remaining - taken, result.changes);
    const overflow =
      (left - taken) * (part.spec.overflow ?? DEFAULT_OVERFLOW) * (1 - this.vital.armour);
    if (overflow > 0 && part !== this.vital) {
      this.setRemaining(this.vital, this.vital.remaining - overflow, result.changes);
    }
    result.isFatal = this.isDestroyed;
    return result;
  }

  /** Repairs a share of a part's toughness and returns the state change, if any. */
  repair(id: string, share: number): PartChange | null {
    const part = this.parts.get(id);
    if (!part) return null;
    const changes: PartChange[] = [];
    this.setRemaining(
      part,
      Math.min(part.toughness, part.remaining + part.toughness * share),
      changes,
    );
    return changes[0] ?? null;
  }

  /** Lifts the most damaged part by one state: the emergency repair kit. */
  repairWorstByOneState(): PartChange | null {
    let worst: PartRuntime | null = null;
    for (const part of this.parts.values()) {
      if (part.state === PartState.Intact) continue;
      if (
        !worst ||
        part.state > worst.state ||
        (part.state === worst.state &&
          part.remaining / part.toughness < worst.remaining / worst.toughness)
      ) {
        worst = part;
      }
    }
    if (!worst) return null;
    const target =
      worst.state === PartState.Broken
        ? (CRITICAL_BELOW * 2) / 3
        : worst.state === PartState.Critical
          ? (CRITICAL_BELOW + SCRATCHED_BELOW) / 2
          : 1;
    const changes: PartChange[] = [];
    this.setRemaining(worst, worst.toughness * target, changes);
    return changes[0] ?? null;
  }

  private setRemaining(part: PartRuntime, remaining: number, changes: PartChange[]): void {
    part.remaining = Math.max(0, remaining);
    const share = part.remaining / part.toughness;
    const state =
      part.remaining <= 1e-6
        ? PartState.Broken
        : share < CRITICAL_BELOW
          ? PartState.Critical
          : share < SCRATCHED_BELOW
            ? PartState.Scratched
            : PartState.Intact;
    if (state === part.state) return;
    changes.push({ part: part.spec.id, previous: part.state, state });
    part.state = state;
  }
}
