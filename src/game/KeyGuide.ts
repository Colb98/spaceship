import type { PilotCommand } from '@/contracts/command';
import type { HudKeys } from '@/contracts/hud';
import { PartState, SHIP_PARTS } from '@/contracts/parts';
import type { Mission } from '@/gameplay/Mission';
import type { PlayerShip } from '@/gameplay/PlayerShip';

/** Below this a stick rests in the hand and does not steer. */
const TOUCH = 0.05;

/** Controls whose line has the name they have in the command. */
const BUTTONS = [
  'firePrimary',
  'fireSecondary',
  'boost',
  'dodge',
  'ability1',
  'ability2',
  'repairKit',
] as const;
const AXES = ['throttle', 'strafe', 'roll'] as const;

/** What may be so at a moment, each a bit. */
const DOCKABLE = 1;
const DOCKED = 2;
const REPAIRABLE = 4;
const ABILITY_1 = 8;
const ABILITY_2 = 16;
const FOG = 32;

/**
 * Which keys are worth a line on the screen right now, and which of them the pilot is using. What
 * depends on the situation comes first: the list grows upwards, and the other lines stay in place.
 */
export class KeyGuide {
  isEnabled = true;

  private situation = -1;
  /** Filled by the steps of the simulation, handed out once per picture. */
  private readonly using = new Set<string>();
  private readonly used = new Set<string>();
  private readonly keys: { lines: readonly string[]; used: ReadonlySet<string> } = {
    lines: [],
    used: this.used,
  };

  constructor(private readonly mission: Mission) {}

  /** What the pilot did in this step of the simulation. */
  watch(command: Readonly<PilotCommand>, isLookingBack = false): void {
    const { using } = this;
    for (const key of BUTTONS) {
      if (command[key]) using.add(key);
    }
    for (const key of AXES) {
      if (Math.abs(command[key]) > TOUCH) using.add(key);
    }
    if (command.nextTarget) using.add('nextTarget').add('pulse');
    if (command.interact) using.add('dock').add('undock');
    if (isLookingBack) using.add('lookBack');
  }

  /** The list for the next picture, or null while it is hidden. */
  read(): HudKeys | null {
    const { using, used } = this;
    used.clear();
    for (const id of using) used.add(id);
    using.clear();
    if (!this.isEnabled) return null;
    const situation = this.judge();
    // The same array as long as nothing changed: the page is only written when it is a new one.
    if (situation !== this.situation) {
      this.situation = situation;
      this.keys.lines = this.choose(situation);
    }
    return this.keys;
  }

  /** Everything the lines depend on, as bits. */
  private judge(): number {
    const { player, world } = this.mission;
    let bits = player.abilities.length > 0 ? ABILITY_1 : 0;
    if (player.abilities.length > 1) bits |= ABILITY_2;
    if (world.visibility) bits |= FOG;
    if (player.docking) bits |= player.docking.phase === 'service' ? DOCKED : 0;
    else if (player.dockable) bits |= DOCKABLE;
    if (player.repairKits > 0 && isDamaged(player)) bits |= REPAIRABLE;
    return bits;
  }

  private choose(situation: number): string[] {
    const isSo = (bit: number): boolean => (situation & bit) !== 0;
    return [
      ...(isSo(DOCKABLE) ? ['dock'] : []),
      ...(isSo(DOCKED) ? ['undock'] : []),
      ...(isSo(REPAIRABLE) ? ['repairKit'] : []),
      ...['firePrimary', 'fireSecondary', 'boost', 'dodge', 'throttle', 'strafe', 'roll'],
      ...(isSo(ABILITY_1) ? ['ability1'] : []),
      ...(isSo(ABILITY_2) ? ['ability2'] : []),
      'nextTarget',
      // The same key, but where nobody can see far this is what it is pressed for.
      ...(isSo(FOG) ? ['pulse'] : []),
      'lookBack',
      'keyList',
    ];
  }
}

function isDamaged({ parts }: PlayerShip): boolean {
  return SHIP_PARTS.some((part) => parts.stateOf(part) !== PartState.Intact);
}
