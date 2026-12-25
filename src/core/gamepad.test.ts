import { describe, expect, it } from 'vitest';

import { ACTION_IDS } from './bindings';
import {
  brandOf,
  findPad,
  isDown,
  isTouched,
  MenuReader,
  PAD,
  PAD_ACTIONS,
  PAD_AIM_SPEED,
  padAim,
  readStick,
} from './gamepad';
import type { PadButton, PadLike, PadSettings } from './gamepad';

const XBOX = 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)';
const SONY = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';

function pad(
  held: Partial<Record<PadButton, number>> = {},
  axes: readonly number[] = [0, 0, 0, 0],
  more: Partial<PadLike> = {},
): PadLike {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  for (const [button, value] of Object.entries(held) as [PadButton, number][]) {
    buttons[PAD[button]] = { pressed: value > 0.1, value };
  }
  return { id: XBOX, connected: true, mapping: 'standard', axes, buttons, ...more };
}

const SETTINGS: PadSettings = { deadZone: 0.15, sensitivity: 1, invertPitch: false };

describe('sticks', () => {
  it('ignores the dead zone and starts from zero behind it', () => {
    expect(readStick(pad({}, [0.1, -0.1, 0, 0]), 'left', 0.15)).toEqual({ x: 0, y: 0 });
    expect(readStick(pad({}, [0.17, 0, 0, 0]), 'left', 0.15).x).toBeCloseTo(0.025, 2);
    expect(readStick(pad({}, [0, 0, 0, -1]), 'right', 0.15)).toEqual({ x: 0, y: -1 });
  });

  it('is fully out a little before the rim, in every direction', () => {
    const { x, y } = readStick(pad({}, [0.7, 0.68, 0, 0]), 'left', 0.15);
    expect(Math.hypot(x, y)).toBeCloseTo(1, 5);
  });

  it('aims to the right and, with the stick pushed, up', () => {
    const aim = { x: 0, y: 0 };
    padAim(pad({}, [0, 0, 1, 0]), SETTINGS, aim);
    expect(aim.x).toBeCloseTo(PAD_AIM_SPEED);
    padAim(pad({}, [0, 0, 0, -1]), SETTINGS, aim);
    expect(aim.y).toBeCloseTo(PAD_AIM_SPEED);
    padAim(pad({}, [0, 0, 0, -1]), { ...SETTINGS, invertPitch: true, sensitivity: 0.5 }, aim);
    expect(aim.y).toBeCloseTo(-PAD_AIM_SPEED / 2);
  });

  it('aims more finely with small movements', () => {
    const aim = padAim(pad({}, [0, 0, 0.55, 0]), SETTINGS, { x: 0, y: 0 });
    expect(aim.x).toBeGreaterThan(0);
    expect(aim.x).toBeLessThan(PAD_AIM_SPEED * 0.35);
  });
});

describe('buttons', () => {
  it('has its own button for every action that the sticks do not cover', () => {
    const onSticks = ['throttleUp', 'throttleDown', 'strafeLeft', 'strafeRight'];
    expect(Object.keys(PAD_ACTIONS).sort()).toEqual(
      ACTION_IDS.filter((id) => !onSticks.includes(id)).sort(),
    );
    const used = Object.values(PAD_ACTIONS);
    expect(new Set(used).size).toBe(used.length);
  });

  it('does not fire at a light touch of the trigger', () => {
    expect(isDown(pad({ triggerR: 0.2 }), 'triggerR')).toBe(false);
    expect(isDown(pad({ triggerR: 0.6 }), 'triggerR')).toBe(true);
    expect(isDown(pad({ south: 1 }), 'south')).toBe(true);
  });

  it('notices a hand on the pad, but no drifting stick', () => {
    expect(isTouched(pad({}, [0.12, 0, -0.1, 0]))).toBe(false);
    expect(isTouched(pad({}, [0, -0.8, 0, 0]))).toBe(true);
    expect(isTouched(pad({ start: 1 }))).toBe(true);
  });
});

describe('which pad', () => {
  it('takes the first one with a known layout', () => {
    const odd = pad({}, [0, 0, 0, 0], { mapping: '', id: 'Flight stick' });
    const good = pad();
    expect(findPad([null, odd, good])).toBe(good);
    expect(findPad([null, odd])).toBe(odd);
    expect(findPad([null, pad({}, [0, 0, 0, 0], { connected: false })])).toBeNull();
  });

  it('knows whose signs to show', () => {
    expect(brandOf(pad())).toBe('xbox');
    expect(brandOf(pad({}, [], { id: SONY }))).toBe('playstation');
    const older = 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)';
    expect(brandOf(pad({}, [], { id: older }))).toBe('playstation');
  });
});

describe('menus', () => {
  const step = 1 / 60;
  const count = (reader: MenuReader, state: PadLike, seconds: number): number => {
    let steps = 0;
    for (let t = 0; t < seconds; t += step) if (reader.read(state, step).direction) steps++;
    return steps;
  };

  it('moves once, waits, then repeats while the stick is held', () => {
    const reader = new MenuReader();
    reader.read(pad(), step);
    const down = pad({}, [0, 1, 0, 0]);
    expect(reader.read(down, step).direction).toBe('down');
    expect(count(reader, down, 0.3)).toBe(0);
    expect(count(reader, down, 0.55)).toBeGreaterThanOrEqual(3);
    reader.read(pad(), step);
    expect(reader.read(pad({ left: 1 }), step).direction).toBe('left');
  });

  it('counts a press once, and not one that opened the menu', () => {
    const reader = new MenuReader();
    const pressed = pad({ south: 1 });
    expect(reader.read(pressed, step).confirm).toBe(false);
    reader.read(pad(), step);
    expect(reader.read(pressed, step).confirm).toBe(true);
    expect(reader.read(pressed, step).confirm).toBe(false);
    reader.forget();
    expect(reader.read(pressed, step).confirm).toBe(false);
  });

  it('turns the shoulders into tabs and B into the way back', () => {
    const reader = new MenuReader();
    reader.read(pad(), step);
    expect(reader.read(pad({ bumperR: 1 }), step).tab).toBe(1);
    expect(reader.read(pad({ bumperL: 1 }), step).tab).toBe(-1);
    expect(reader.read(pad({ east: 1, start: 1 }), step)).toMatchObject({
      back: true,
      start: true,
    });
  });
});
