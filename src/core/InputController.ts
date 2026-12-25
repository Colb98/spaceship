import { createPilotCommand } from '@/contracts/command';
import type { PilotCommand } from '@/contracts/command';

import { ACTION_IDS, codeOf, DEFAULT_BINDINGS } from './bindings';
import type { ActionId, Bindings } from './bindings';
import { STEP_SECONDS } from './FixedLoop';
import {
  brandOf,
  findPad,
  isDown,
  isTouched,
  MenuReader,
  PAD_ACTIONS,
  padAim,
  readStick,
} from './gamepad';
import type { MenuIntent, PadBrand, PadLike, PadSettings } from './gamepad';

/** Radians of aim per pixel of mouse travel at sensitivity 1. */
const RADIANS_PER_PIXEL = 0.0011;
/** Where the browser refuses the mouse, the ship turns as fast as the cursor is far out. */
const CURSOR_AIM_SPEED = 2.3;
const CURSOR_DEAD_ZONE = 0.05;
/** Browsers refuse the mouse for a good second after Escape: long enough to click Resume. */
const CAPTURE_TRIES = 8;
const CAPTURE_PAUSE_MS = 220;
/** Pixels the mouse has to travel before it takes over from a controller: a bumped table must not. */
const TAKE_OVER_PIXELS = 24;

/** Bits of `MouseEvent.buttons`, which counts in another order than `MouseEvent.button`. */
const MOUSE_BUTTONS = [
  [1, 'Mouse0'],
  [4, 'Mouse1'],
  [2, 'Mouse2'],
  [8, 'Mouse3'],
  [16, 'Mouse4'],
] as const;

export interface InputSettings {
  sensitivity: number;
  invertPitch: boolean;
  bindings: Bindings;
  pad: PadSettings;
}

/** What the pilot holds in their hands: decides which signs the prompts show. */
export type InputDevice = 'mouse' | PadBrand;

/** How the mouse steers: caught by the window, by the place of the cursor, or not at all. */
type MouseMode = 'captured' | 'cursor' | 'none';

/** Mouse, keyboard and game controller to pilot commands. The mouse is captured while flying. */
export class InputController {
  readonly settings: InputSettings = {
    sensitivity: 1,
    invertPitch: false,
    bindings: DEFAULT_BINDINGS,
    pad: { deadZone: 0.14, sensitivity: 1, invertPitch: false },
  };
  /** Set while a mission runs: keys then belong to the game and not to the page. */
  isFlying = false;
  /** The pilot picked up another device. */
  onDeviceChanged: ((device: InputDevice) => void) | null = null;
  /** A controller was plugged in, or woke up. */
  onPadFound: (() => void) | null = null;
  /** The controller in use went away. */
  onPadLost: (() => void) | null = null;
  /** The pause key or button. Escape too, when the browser passes it on. */
  onPause: (() => void) | null = null;
  /** The key or button that hides and shows the list of keys. */
  onKeyList: (() => void) | null = null;

  private readonly held = new Set<string>();
  private readonly pressed = new Set<ActionId>();
  private readonly command = createPilotCommand();
  private yaw = 0;
  private pitch = 0;
  private currentDevice: InputDevice = 'mouse';
  private pad: PadLike | null = null;
  private readonly padDown = new Set<ActionId>();
  private readonly menu = new MenuReader();
  private readonly aim = { x: 0, y: 0 };
  private readonly move = { x: 0, y: 0 };
  /** Place of the cursor, -1 to 1 from the middle of the window to its edge. */
  private readonly cursor = { x: 0, y: 0 };
  private isCursorSteering = false;
  private travel = 0;
  private captureRun = 0;
  private capturing: Promise<boolean> | null = null;
  private readonly cleanup = new AbortController();

  constructor(private readonly canvas: HTMLCanvasElement) {
    const { signal } = this.cleanup;
    window.addEventListener('keydown', this.onKeyDown, { signal });
    window.addEventListener('keyup', (event) => this.held.delete(codeOf(event)), { signal });
    window.addEventListener(
      'blur',
      () => {
        this.held.clear();
      },
      { signal },
    );
    window.addEventListener('mousemove', this.onMouseMove, { signal });
    // Babylon.js cancels pointer events on the canvas, and with them some browsers drop the mouse
    // events. A second button beside the first one, on the other hand, only shows up as a move.
    // All of them carry the state of the buttons, so any of them will do.
    for (const type of [
      'pointerdown',
      'pointermove',
      'pointerup',
      'pointercancel',
      'mousedown',
      'mouseup',
    ] as const) {
      window.addEventListener(type, this.onMouseButtons, { signal });
    }
    canvas.addEventListener(
      'contextmenu',
      (event) => {
        event.preventDefault();
      },
      { signal },
    );
  }

  get device(): InputDevice {
    return this.currentDevice;
  }

  get isPadInUse(): boolean {
    return this.currentDevice !== 'mouse';
  }

  get isCaptured(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  /** The browser gave no control over the mouse: the ship follows the place of the cursor. */
  get isSteeringByCursor(): boolean {
    return this.isCursorSteering;
  }

  /** Something steers the ship: the game may run. */
  get isInControl(): boolean {
    return this.mouseMode !== 'none' || this.isPadInUse;
  }

  /** The key or button for a look behind is held. */
  get isLookingBack(): boolean {
    if (!this.isFlying) return false;
    return this.held.has(this.settings.bindings.lookBack) || this.padDown.has('lookBack');
  }

  /**
   * Catches the mouse. Must be called from the handler of a click or a key. Resolves to false
   * when the browser refuses for good; from then on the cursor itself steers.
   */
  capture(): Promise<boolean> {
    this.capturing = this.tryCapture();
    return this.capturing;
  }

  /** Waits until it is clear whether the mouse could be caught. */
  async settled(): Promise<void> {
    await this.capturing;
  }

  release(): void {
    this.captureRun++;
    this.isCursorSteering = false;
    if (this.isCaptured) document.exitPointerLock();
  }

  /** Looks at the controllers. Call once per frame, in menus as well as in flight. */
  poll(): void {
    const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
    const before = this.pad;
    this.pad = findPad(pads);
    if (!this.pad) {
      this.padDown.clear();
      if (before && this.isPadInUse) {
        // First the pause, then the new signs: the mouse must not be caught for a menu.
        this.onPadLost?.();
        this.switchTo('mouse');
      }
      return;
    }
    if (!before) this.onPadFound?.();
    if (isTouched(this.pad)) this.switchTo(brandOf(this.pad));
    for (const [action, button] of Object.entries(PAD_ACTIONS) as [
      keyof typeof PAD_ACTIONS,
      (typeof PAD_ACTIONS)[keyof typeof PAD_ACTIONS],
    ][]) {
      if (!isDown(this.pad, button)) {
        this.padDown.delete(action);
        continue;
      }
      if (this.padDown.has(action)) continue;
      this.padDown.add(action);
      if (this.isFlying) this.press(action);
    }
  }

  /** What the controller asks of the menu in front, or null without one. */
  readMenu(dt: number): Readonly<MenuIntent> | null {
    if (!this.pad) return null;
    // Read in any case: the first press of a pad that lay on the table counts, too.
    const intent = this.menu.read(this.pad, dt);
    return this.isPadInUse ? intent : null;
  }

  /** The button that opened a screen must not press the first one on it as well. */
  forgetMenuPresses(): void {
    this.menu.forget();
  }

  /** Shakes the controller in use. Strengths from 0 to 1: low is a thump, high a buzz. */
  rumble(low: number, high: number, seconds: number): void {
    if (!this.pad || !this.isPadInUse) return;
    const { vibrationActuator } = this.pad as Partial<Gamepad>;
    // Not every browser knows it, and a pad may have no motors: nothing depends on it.
    void vibrationActuator
      ?.playEffect('dual-rumble', {
        duration: seconds * 1000,
        strongMagnitude: Math.min(1, low),
        weakMagnitude: Math.min(1, high),
      })
      .catch(() => undefined);
  }

  /** Command for the next simulation step. Mouse travel and key presses are used up by it. */
  read(): Readonly<PilotCommand> {
    const { command, pressed } = this;
    this.steerByCursor();
    command.aimYaw = this.yaw;
    command.aimPitch = this.pitch;
    this.yaw = 0;
    this.pitch = 0;
    command.throttle = this.axis('throttleDown', 'throttleUp');
    command.strafe = this.axis('strafeLeft', 'strafeRight');
    command.roll = this.axis('rollLeft', 'rollRight');
    if (this.pad) this.readPad(this.pad, command);
    command.boost = this.isHeld('boost');
    command.firePrimary = this.isHeld('firePrimary');
    command.fireSecondary = this.isHeld('fireSecondary');
    command.dodge = pressed.has('dodge');
    command.ability1 = pressed.has('ability1');
    command.ability2 = pressed.has('ability2');
    command.nextTarget = pressed.has('nextTarget');
    command.interact = pressed.has('interact');
    command.repairKit = pressed.has('repairKit');
    pressed.clear();
    return command;
  }

  /** Forgets keys and mouse travel from before the flight began or went on. */
  reset(): void {
    this.held.clear();
    this.pressed.clear();
    this.yaw = 0;
    this.pitch = 0;
  }

  dispose(): void {
    this.cleanup.abort();
    this.release();
  }

  private get mouseMode(): MouseMode {
    return this.isCaptured ? 'captured' : this.isCursorSteering ? 'cursor' : 'none';
  }

  private isHeld(action: ActionId): boolean {
    return this.held.has(this.settings.bindings[action]) || this.padDown.has(action);
  }

  private axis(minus: ActionId, plus: ActionId): number {
    return (this.isHeld(plus) ? 1 : 0) - (this.isHeld(minus) ? 1 : 0);
  }

  private readPad(pad: PadLike, command: PilotCommand): void {
    const { settings } = this;
    padAim(pad, settings.pad, this.aim);
    command.aimYaw += this.aim.x * STEP_SECONDS;
    command.aimPitch += this.aim.y * STEP_SECONDS;
    readStick(pad, 'left', settings.pad.deadZone, this.move);
    command.strafe = clampAxis(command.strafe + this.move.x);
    // The throttle stays where it was put, so the stick has to mean it: slips to the side with
    // a little up or down in them must not change the speed.
    const isMeant = Math.abs(this.move.y) > Math.abs(this.move.x) * 0.7;
    if (isMeant) command.throttle = clampAxis(command.throttle - this.move.y);
  }

  private steerByCursor(): void {
    if (this.mouseMode !== 'cursor' || this.isPadInUse) return;
    const { x, y } = this.cursor;
    const length = Math.hypot(x, y);
    if (length < CURSOR_DEAD_ZONE) return;
    const way = Math.min(1, (length - CURSOR_DEAD_ZONE) / 0.7) ** 1.4 / length;
    const speed = CURSOR_AIM_SPEED * this.settings.sensitivity * way * STEP_SECONDS;
    this.yaw += x * speed;
    this.pitch += (this.settings.invertPitch ? 1 : -1) * y * speed;
  }

  private async tryCapture(): Promise<boolean> {
    // With a controller in hand nobody misses the mouse, and a press of its button gives no
    // right to catch it.
    if (this.isCaptured || this.isPadInUse) return true;
    const run = ++this.captureRun;
    for (let i = 0; i < CAPTURE_TRIES && run === this.captureRun; i++) {
      const isCaught = await this.requestLock();
      if (run !== this.captureRun) {
        // Somebody let go in the meantime, for a menu that needs the cursor.
        if (isCaught) document.exitPointerLock();
        return false;
      }
      if (isCaught) {
        this.isCursorSteering = false;
        return true;
      }
      await new Promise((resolve) => window.setTimeout(resolve, CAPTURE_PAUSE_MS));
    }
    if (run === this.captureRun) this.isCursorSteering = !this.isCaptured;
    return this.isCaptured;
  }

  private async requestLock(): Promise<boolean> {
    if (typeof this.canvas.requestPointerLock !== 'function') return false;
    try {
      // Older browsers return nothing and answer with an event instead.
      await (this.canvas.requestPointerLock() as Promise<void> | undefined);
    } catch {
      return false;
    }
    if (!this.isCaptured) await new Promise((resolve) => window.setTimeout(resolve, 60));
    return this.isCaptured;
  }

  private press(action: ActionId): void {
    if (action === 'pause') this.onPause?.();
    else if (action === 'keyList') this.onKeyList?.();
    else this.pressed.add(action);
  }

  private switchTo(device: InputDevice): void {
    if (device === this.currentDevice) return;
    this.currentDevice = device;
    this.travel = 0;
    this.onDeviceChanged?.(device);
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    this.switchTo('mouse');
    if (!this.isFlying) return;
    const code = codeOf(event);
    if (code === 'Escape') {
      // While the mouse is captured the browser keeps this key and lets go of the mouse instead.
      this.onPause?.();
      return;
    }
    const { bindings } = this.settings;
    const actions = ACTION_IDS.filter((id) => bindings[id] === code);
    if (actions.length === 0) return;
    // Space scrolls, Tab moves the focus, Alt opens a menu, a slash searches in the page.
    event.preventDefault();
    if (event.repeat) return;
    this.held.add(code);
    for (const action of actions) this.press(action);
  };

  private readonly onMouseButtons = (event: MouseEvent): void => {
    if (event.buttons !== 0) this.switchTo('mouse');
    const isSteering = this.isFlying && this.mouseMode !== 'none';
    // The side buttons would leave the page.
    if (isSteering && event.button > 2) event.preventDefault();
    for (const [bit, code] of MOUSE_BUTTONS) {
      const isPressed = (event.buttons & bit) !== 0;
      if (!isPressed) this.held.delete(code);
      else if (isSteering && !this.held.has(code)) {
        this.held.add(code);
        const { bindings } = this.settings;
        for (const action of ACTION_IDS) if (bindings[action] === code) this.press(action);
      }
    }
  };

  private readonly onMouseMove = (event: MouseEvent): void => {
    if (this.isPadInUse) {
      this.travel += Math.abs(event.movementX) + Math.abs(event.movementY);
      if (this.travel > TAKE_OVER_PIXELS) this.switchTo('mouse');
    }
    const half = Math.min(window.innerWidth, window.innerHeight) / 2;
    this.cursor.x = (event.clientX - window.innerWidth / 2) / half;
    this.cursor.y = (event.clientY - window.innerHeight / 2) / half;
    if (!this.isCaptured) return;
    const { sensitivity, invertPitch } = this.settings;
    this.yaw += event.movementX * RADIANS_PER_PIXEL * sensitivity;
    this.pitch += (invertPitch ? 1 : -1) * event.movementY * RADIANS_PER_PIXEL * sensitivity;
  };
}

function clampAxis(value: number): number {
  return Math.min(1, Math.max(-1, value));
}
