import { createPilotCommand } from '@/contracts/command';
import type { PilotCommand } from '@/contracts/command';

/** Radians of aim per pixel of mouse travel at sensitivity 1. */
const RADIANS_PER_PIXEL = 0.0011;

export interface InputSettings {
  sensitivity: number;
  invertPitch: boolean;
}

/** Mouse and keyboard to pilot commands. The mouse is captured while playing. */
export class InputController {
  readonly settings: InputSettings = { sensitivity: 1, invertPitch: false };
  private readonly held = new Set<string>();
  private readonly pressed = new Set<string>();
  private readonly command = createPilotCommand();
  private yaw = 0;
  private pitch = 0;
  private readonly cleanup = new AbortController();

  constructor(private readonly canvas: HTMLCanvasElement) {
    const { signal } = this.cleanup;
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.repeat) return;
        this.held.add(event.code);
        this.pressed.add(event.code);
        // Space and Tab would scroll the page or move the focus.
        if (this.isCaptured && (event.code === 'Space' || event.code === 'Tab')) {
          event.preventDefault();
        }
      },
      { signal },
    );
    window.addEventListener('keyup', (event) => this.held.delete(event.code), { signal });
    window.addEventListener(
      'blur',
      () => {
        this.held.clear();
      },
      { signal },
    );
    window.addEventListener(
      'mousemove',
      (event) => {
        if (!this.isCaptured) return;
        this.yaw += event.movementX * RADIANS_PER_PIXEL * this.settings.sensitivity;
        const sign = this.settings.invertPitch ? 1 : -1;
        this.pitch += sign * event.movementY * RADIANS_PER_PIXEL * this.settings.sensitivity;
      },
      { signal },
    );
    canvas.addEventListener(
      'mousedown',
      (event) => {
        if (!this.isCaptured) return;
        this.held.add(`Mouse${String(event.button)}`);
      },
      { signal },
    );
    window.addEventListener(
      'mouseup',
      (event) => this.held.delete(`Mouse${String(event.button)}`),
      { signal },
    );
    canvas.addEventListener(
      'contextmenu',
      (event) => {
        event.preventDefault();
      },
      { signal },
    );
  }

  get isCaptured(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  /** Must be called from a click handler. */
  capture(): void {
    void this.canvas.requestPointerLock();
  }

  release(): void {
    if (this.isCaptured) document.exitPointerLock();
  }

  wasPressed(code: string): boolean {
    return this.pressed.has(code);
  }

  /** Command for the next simulation step. Mouse travel and key presses are used up by it. */
  read(): Readonly<PilotCommand> {
    const { command } = this;
    const axis = (minus: string, plus: string): number =>
      (this.held.has(plus) ? 1 : 0) - (this.held.has(minus) ? 1 : 0);
    command.aimYaw = this.yaw;
    command.aimPitch = this.pitch;
    this.yaw = 0;
    this.pitch = 0;
    command.throttle = axis('KeyS', 'KeyW');
    command.strafe = axis('KeyA', 'KeyD');
    command.roll = axis('KeyQ', 'KeyE');
    command.boost = this.held.has('ShiftLeft') || this.held.has('ShiftRight');
    command.dodge = this.pressed.has('Space');
    command.firePrimary = this.held.has('Mouse0');
    command.fireSecondary = this.held.has('Mouse2');
    command.ability1 = this.pressed.has('KeyR');
    command.ability2 = this.pressed.has('KeyF');
    command.nextTarget = this.pressed.has('KeyT');
    command.interact = this.pressed.has('KeyG');
    command.repairKit = this.pressed.has('KeyX');
    this.pressed.clear();
    return command;
  }

  dispose(): void {
    this.cleanup.abort();
    this.release();
  }
}
