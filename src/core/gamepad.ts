import type { ActionId } from './bindings';

/*
 * Reading of game controllers. Pure functions over what the browser reports, so the mapping can
 * be tested without a controller. Button numbers are those of the "standard" mapping, which
 * browsers give to all common pads: https://w3c.github.io/gamepad/#remapping
 */

export const PAD = {
  south: 0,
  east: 1,
  west: 2,
  north: 3,
  bumperL: 4,
  bumperR: 5,
  triggerL: 6,
  triggerR: 7,
  back: 8,
  start: 9,
  stickL: 10,
  stickR: 11,
  up: 12,
  down: 13,
  left: 14,
  right: 15,
} as const;
export type PadButton = keyof typeof PAD;
export const BUTTONS = Object.keys(PAD) as PadButton[];

/** The part of the browser's `Gamepad` that matters here. */
export interface PadLike {
  readonly id: string;
  readonly connected: boolean;
  readonly mapping: string;
  readonly axes: readonly number[];
  readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[];
}

/**
 * Buttons of the actions in flight. The sticks do the rest: the right one aims, the left one
 * slips sideways and moves the throttle.
 */
export const PAD_ACTIONS: Readonly<
  Record<Exclude<ActionId, 'throttleUp' | 'throttleDown' | 'strafeLeft' | 'strafeRight'>, PadButton>
> = {
  firePrimary: 'triggerR',
  fireSecondary: 'triggerL',
  boost: 'bumperR',
  dodge: 'south',
  ability1: 'west',
  ability2: 'north',
  nextTarget: 'bumperL',
  interact: 'east',
  repairKit: 'up',
  lookBack: 'stickR',
  rollLeft: 'left',
  rollRight: 'right',
  pause: 'start',
  keyList: 'back',
};

export interface PadSettings {
  /** Share of the way of a stick that does nothing, 0 to 0.5. */
  deadZone: number;
  /** Factor on the speed of aiming. */
  sensitivity: number;
  invertPitch: boolean;
}

/** Triggers count as pressed from here on: a light touch must not fire. */
const TRIGGER_POINT = 0.35;
/** At the rim the stick counts as fully out, for few sticks reach the corner. */
const OUTER_ZONE = 0.06;
/** Above 1, small movements of the stick aim more finely than large ones. */
const AIM_CURVE = 1.9;
/** Radians per second at full deflection. A little more than the ship itself can turn. */
export const PAD_AIM_SPEED = 2.5;

/** A stick outside its dead zone, scaled so that it starts from zero there. */
export interface Stick {
  x: number;
  y: number;
}

export function readStick(
  { axes }: PadLike,
  which: 'left' | 'right',
  deadZone: number,
  out: Stick = { x: 0, y: 0 },
): Stick {
  const first = which === 'left' ? 0 : 2;
  const x = axes[first] ?? 0;
  const y = axes[first + 1] ?? 0;
  const length = Math.hypot(x, y);
  // A round zone: a square one would pull slow diagonal movements onto the axes.
  const share = Math.min(1, Math.max(0, (length - deadZone) / (1 - deadZone - OUTER_ZONE)));
  const scale = share > 0 ? share / length : 0;
  out.x = scale > 0 ? x * scale : 0;
  out.y = scale > 0 ? y * scale : 0;
  return out;
}

export function isDown({ buttons }: PadLike, button: PadButton): boolean {
  const state = buttons[PAD[button]];
  if (!state) return false;
  const isTrigger = button === 'triggerL' || button === 'triggerR';
  return isTrigger ? state.value >= TRIGGER_POINT : state.pressed;
}

/** Radians per second of aim to the right and upwards for the right stick. */
export function padAim(pad: PadLike, settings: Readonly<PadSettings>, out: Stick): Stick {
  readStick(pad, 'right', settings.deadZone, out);
  const length = Math.hypot(out.x, out.y);
  if (length === 0) return out;
  const speed = (PAD_AIM_SPEED * settings.sensitivity * length ** AIM_CURVE) / length;
  out.x *= speed;
  // Sticks report down as positive.
  out.y *= settings.invertPitch ? speed : -speed;
  return out;
}

/** The controller in use: the first one that is connected and that the browser can map. */
export function findPad(pads: readonly (PadLike | null)[]): PadLike | null {
  return (
    pads.find((pad) => pad?.connected && pad.mapping === 'standard') ??
    // Better a pad with a guess at its layout than one that does nothing.
    pads.find((pad) => pad?.connected && pad.buttons.length >= 12 && pad.axes.length >= 4) ??
    null
  );
}

/** Whether somebody holds a stick or a button of it right now. */
export function isTouched(pad: PadLike): boolean {
  return (
    pad.buttons.some(({ pressed, value }) => pressed || value > 0.5) ||
    pad.axes.slice(0, 4).some((value) => Math.abs(value) > 0.45)
  );
}

export type PadBrand = 'xbox' | 'playstation';

/** Which signs to show: PlayStation pads have their own, everybody else knows those of the Xbox. */
export function brandOf({ id }: PadLike): PadBrand {
  return /054c|sony|playstation|dualsense|dualshock|^wireless controller/i.test(id)
    ? 'playstation'
    : 'xbox';
}

export type MenuDirection = 'up' | 'down' | 'left' | 'right';

/** What a controller asks of a menu at one moment. */
export interface MenuIntent {
  direction: MenuDirection | null;
  confirm: boolean;
  back: boolean;
  start: boolean;
  /** -1 the tab to the left, 1 the one to the right. */
  tab: -1 | 0 | 1;
  /** Speed of scrolling, -1 to 1. */
  scroll: number;
}

const FIRST_REPEAT_SECONDS = 0.38;
const REPEAT_SECONDS = 0.11;
const MENU_STICK = 0.55;

const NO_INTENT: Readonly<MenuIntent> = {
  direction: null,
  confirm: false,
  back: false,
  start: false,
  tab: 0,
  scroll: 0,
};

/**
 * Turns a held stick or cross into single steps through a menu, with the delay and repeat that
 * people know from keyboards. Buttons count once per press.
 */
export class MenuReader {
  private held: MenuDirection | null = null;
  private repeatIn = 0;
  private down: ReadonlySet<PadButton> = new Set();
  /** Whatever was held before the menu opened has to be let go before anything counts. */
  private isWaiting = true;
  private readonly stick: Stick = { x: 0, y: 0 };

  read(pad: PadLike, dt: number): Readonly<MenuIntent> {
    if (this.isWaiting && isTouched(pad)) return NO_INTENT;
    this.isWaiting = false;
    const now = new Set(BUTTONS.filter((button) => isDown(pad, button)));
    const isNew = (button: PadButton): boolean => now.has(button) && !this.down.has(button);
    const intent: MenuIntent = {
      direction: this.step(pad, now, dt),
      confirm: isNew('south'),
      back: isNew('east'),
      start: isNew('start'),
      tab: isNew('bumperL') ? -1 : isNew('bumperR') ? 1 : 0,
      scroll: readStick(pad, 'right', 0.2, this.stick).y,
    };
    this.down = now;
    return intent;
  }

  /** For a new screen: the press that opened it must not press its first button too. */
  forget(): void {
    this.isWaiting = true;
    this.down = new Set();
    this.held = null;
  }

  private step(pad: PadLike, now: ReadonlySet<PadButton>, dt: number): MenuDirection | null {
    const wanted = directionOf(pad, now);
    if (wanted === null || wanted !== this.held) {
      this.held = wanted;
      this.repeatIn = FIRST_REPEAT_SECONDS;
      return wanted;
    }
    this.repeatIn -= dt;
    if (this.repeatIn > 0) return null;
    this.repeatIn = REPEAT_SECONDS;
    return wanted;
  }
}

function directionOf(pad: PadLike, now: ReadonlySet<PadButton>): MenuDirection | null {
  for (const button of ['up', 'down', 'left', 'right'] as const) if (now.has(button)) return button;
  const [x = 0, y = 0] = pad.axes;
  if (Math.max(Math.abs(x), Math.abs(y)) < MENU_STICK) return null;
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? 'right' : 'left';
  return y > 0 ? 'down' : 'up';
}
