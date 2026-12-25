import { DEFAULT_BINDINGS, keyLabel } from '@/core/bindings';
import type { ActionId, Bindings } from '@/core/bindings';
import { PAD_ACTIONS } from '@/core/gamepad';
import type { PadBrand, PadButton } from '@/core/gamepad';

import { el, svg } from './dom';
import { t } from './i18n';

/*
 * Signs for keys and buttons. Every sign on screen follows the device that was used last and the
 * keys the player has chosen: they are drawn again in place when either of them changes.
 */

/** Things a sign can stand for: actions, pairs of them, and what menus answer to. */
export type HintId =
  | ActionId
  | 'aim'
  | 'throttle'
  | 'strafe'
  | 'roll'
  | 'abilities'
  | 'confirm'
  | 'back'
  | 'tabPrevious'
  | 'tabNext';

type Device = 'mouse' | PadBrand;
type StickSign = 'stickLeftX' | 'stickLeftY' | 'stickRightAll';

const source: {
  device: Device;
  bindings: Bindings;
  layout: ReadonlyMap<string, string> | null;
} = { device: 'mouse', bindings: DEFAULT_BINDINGS, layout: null };

const PAIRS: Readonly<Partial<Record<HintId, readonly ActionId[]>>> = {
  throttle: ['throttleUp', 'throttleDown'],
  strafe: ['strafeLeft', 'strafeRight'],
  roll: ['rollLeft', 'rollRight'],
  abilities: ['ability1', 'ability2'],
};

type Sign = PadButton | StickSign;

/** Signs of a controller for everything that is not simply one button. */
const PAD_SIGNS: Readonly<Record<Exclude<HintId, keyof typeof PAD_ACTIONS>, readonly Sign[]>> = {
  aim: ['stickRightAll'],
  throttle: ['stickLeftY'],
  throttleUp: ['stickLeftY'],
  throttleDown: ['stickLeftY'],
  strafe: ['stickLeftX'],
  strafeLeft: ['stickLeftX'],
  strafeRight: ['stickLeftX'],
  roll: ['left', 'right'],
  abilities: ['west', 'north'],
  confirm: ['south'],
  back: ['east'],
  tabPrevious: ['bumperL'],
  tabNext: ['bumperR'],
};

/** Changes what the signs show. The ones already on screen follow at once. */
export function setHintSource(change: { device?: Device; bindings?: Bindings }): void {
  const isSame =
    (change.device ?? source.device) === source.device &&
    (change.bindings ?? source.bindings) === source.bindings;
  if (isSame) return;
  Object.assign(source, change);
  redraw();
}

/** Learns what is printed on the keys: a French keyboard has a Z where others have a W. */
export async function loadKeyboardLayout(): Promise<void> {
  const { keyboard } = navigator as Navigator & {
    keyboard?: { getLayoutMap?: () => Promise<ReadonlyMap<string, string>> };
  };
  try {
    source.layout = (await keyboard?.getLayoutMap?.()) ?? null;
    if (source.layout) redraw();
  } catch {
    // Only allowed in the top window. The names of the codes do as well.
  }
}

/** Sign of an action for the device in use. */
export function hint(id: HintId, className = ''): HTMLElement {
  const node = el('span', `hint ${className}`);
  node.dataset.hint = id;
  draw(node);
  return node;
}

/** Sign of a key code, whatever the device: for the page that sets the keys. */
export function keySign(code: string): Element {
  const button = /^Mouse(\d)$/.exec(code)?.[1];
  if (button === undefined) return keycap(keyLabel(code, source.layout));
  return mouseSign(Number(button));
}

export function isHintId(id: string): id is HintId {
  return id in PAD_SIGNS || id in PAD_ACTIONS;
}

/** A text with signs in it, written as `{dodge}`. */
export function richText(text: string): (Node | string)[] {
  return text.split(/(\{\w+\})/).flatMap((piece): (Node | string)[] => {
    if (piece === '') return [];
    const id = /^\{(\w+)\}$/.exec(piece)?.[1];
    return [id !== undefined && isHintId(id) ? hint(id) : piece];
  });
}

/** Text with signs that is written every frame but only touches the page when it changes. */
export class LiveRichText {
  private value = '';

  constructor(readonly node: Element) {}

  set(value: string): void {
    if (value === this.value) return;
    this.value = value;
    this.node.replaceChildren(...richText(value));
  }
}

/** Drawing of a keyboard key. */
export function keycap(label: string): HTMLElement {
  return el('kbd', 'keycap', label);
}

/** Sign of a controller button for an action, for the page about controllers. */
export function padHint(id: HintId): HTMLElement {
  const brand = source.device === 'playstation' ? 'playstation' : 'xbox';
  return el('span', 'hint', ...padSigns(id, brand));
}

function redraw(): void {
  for (const node of document.querySelectorAll<HTMLElement>('[data-hint]')) draw(node);
}

function draw(node: HTMLElement): void {
  const id = node.dataset.hint ?? '';
  if (!isHintId(id)) return;
  const { device, bindings } = source;
  const signs = device === 'mouse' ? keySigns(id, bindings) : padSigns(id, device);
  node.replaceChildren(...signs);
}

function keySigns(id: HintId, bindings: Bindings): Element[] {
  switch (id) {
    case 'aim':
      return [mouseSign(null)];
    case 'confirm':
      return [keycap('Enter')];
    case 'back':
      return [keycap('Esc')];
    case 'tabPrevious':
      return [keySign('KeyQ')];
    case 'tabNext':
      return [keySign('KeyE')];
    default: {
      const actions = PAIRS[id] ?? [id as ActionId];
      return actions.map((action) => keySign(bindings[action]));
    }
  }
}

// Mouse ---------------------------------------------------------------------------------------

/** The mouse with one of its buttons lit, or with arrows around it for moving it. */
function mouseSign(button: number | null): SVGSVGElement {
  const names = ['key.leftMouse', 'key.middleMouse', 'key.rightMouse'] as const;
  const name = button === null ? 'key.mouse' : names[button];
  const label = name ? t(name) : t('key.mouseButton', { n: (button ?? 0) + 1 });
  const lit: Readonly<Record<number, string>> = {
    0: 'M5 9.5 V7.5 A6 6 0 0 1 11 1.8 V9.5 Z',
    1: 'M10.4 3.4 h3.2 v5 h-3.2 z',
    2: 'M13 9.5 V1.8 A6 6 0 0 1 19 7.5 V9.5 Z',
    3: 'M2.4 12.4 h2 v4 h-2 z',
    4: 'M2.4 7.4 h2 v4 h-2 z',
  };
  return svg(
    'svg',
    { class: 'mouse-sign', viewBox: '0 0 24 24', role: 'img', 'aria-label': label },
    svg('path', {
      class: 'sign-line',
      d: 'M5 8 A7 6.4 0 0 1 19 8 V15.6 A7 6.8 0 0 1 5 15.6 Z M5 10 H19 M12 1.8 V10',
    }),
    button === null
      ? svg('path', {
          class: 'sign-fill',
          d: 'M2.6 10.4 L0.4 12.6 L2.6 14.8 Z M21.4 10.4 L23.6 12.6 L21.4 14.8 Z',
        })
      : svg('path', { class: 'sign-fill', d: lit[button] ?? '' }),
  );
}

// Controllers ---------------------------------------------------------------------------------

const XBOX_LETTERS: Readonly<Partial<Record<PadButton, string>>> = {
  south: 'A',
  east: 'B',
  west: 'X',
  north: 'Y',
};
/** Cross, circle, square and triangle. */
const PLAYSTATION_SHAPES: Readonly<Partial<Record<PadButton, string>>> = {
  south: 'M8 8 L16 16 M16 8 L8 16',
  east: 'M12 7.2 a4.8 4.8 0 1 0 0.01 0 Z',
  west: 'M7.8 7.8 h8.4 v8.4 h-8.4 Z',
  north: 'M12 6.6 L17 15.6 H7 Z',
};
const SHOULDERS: Readonly<Record<PadBrand, Partial<Record<PadButton, string>>>> = {
  xbox: { bumperL: 'LB', bumperR: 'RB', triggerL: 'LT', triggerR: 'RT' },
  playstation: { bumperL: 'L1', bumperR: 'R1', triggerL: 'L2', triggerR: 'R2' },
};
const CROSS = 'M9 3 h6 v6 h6 v6 h-6 v6 h-6 v-6 h-6 v-6 h6 z';
const CROSS_ARMS: Readonly<Partial<Record<PadButton, string>>> = {
  up: 'M9.8 3.8 h4.4 v5.2 h-4.4 z',
  down: 'M9.8 15 h4.4 v5.2 h-4.4 z',
  left: 'M3.8 9.8 h5.2 v4.4 h-5.2 z',
  right: 'M15 9.8 h5.2 v4.4 h-5.2 z',
};
const ARROWS = {
  x: 'M3.6 9.6 L1 12 L3.6 14.4 Z M20.4 9.6 L23 12 L20.4 14.4 Z',
  y: 'M9.6 3.6 L12 1 L14.4 3.6 Z M9.6 20.4 L12 23 L14.4 20.4 Z',
} as const;

function padSigns(id: HintId, brand: PadBrand): Element[] {
  const signs: readonly Sign[] =
    id in PAD_ACTIONS
      ? [PAD_ACTIONS[id as keyof typeof PAD_ACTIONS]]
      : PAD_SIGNS[id as keyof typeof PAD_SIGNS];
  return signs.map((sign) => padSign(sign, brand));
}

function padSign(sign: Sign, brand: PadBrand): Element {
  const shoulder = SHOULDERS[brand][sign as PadButton];
  if (shoulder) return el('kbd', 'keycap pad-shoulder', shoulder);
  if (sign === 'start' || sign === 'back') {
    // Three lines on both kinds of pad, two windows on the other button.
    const d =
      sign === 'start' ? 'M8 9 H16 M8 12 H16 M8 15 H16' : 'M8 8 h5 v5 h-5 z M11 11 h5 v5 h-5 z';
    return round(svg('path', { class: 'sign-line', d }), sign);
  }
  const arm = CROSS_ARMS[sign as PadButton];
  if (arm) {
    return face(
      sign,
      svg('path', { class: 'sign-line', d: CROSS }),
      svg('path', { class: 'sign-fill', d: arm }),
    );
  }
  const isStick = sign.startsWith('stick');
  if (isStick) {
    const letter = sign === 'stickL' || sign.startsWith('stickLeft') ? 'L' : 'R';
    const arrows =
      sign === 'stickLeftX'
        ? ARROWS.x
        : sign === 'stickLeftY'
          ? ARROWS.y
          : sign === 'stickRightAll'
            ? `${ARROWS.x} ${ARROWS.y}`
            : // Pressed rather than moved.
              'M9.6 2 H14.4 L12 5 Z';
    return face(
      sign,
      svg('circle', { class: 'sign-line', cx: 12, cy: 12, r: 6.6 }),
      svg('text', { class: 'sign-text is-small', x: 12, y: 12.4 }, letter),
      svg('path', { class: 'sign-fill', d: arrows }),
    );
  }
  const shape = brand === 'playstation' ? PLAYSTATION_SHAPES[sign as PadButton] : undefined;
  if (shape) return round(svg('path', { class: 'sign-line', d: shape }), sign);
  const letter = XBOX_LETTERS[sign as PadButton] ?? '';
  return round(svg('text', { class: 'sign-text', x: 12, y: 12.6 }, letter), sign);
}

function round(content: SVGElement, name: string): SVGSVGElement {
  return face(name, svg('circle', { class: 'sign-disc', cx: 12, cy: 12, r: 10 }), content);
}

function face(name: string, ...content: SVGElement[]): SVGSVGElement {
  return svg(
    'svg',
    { class: 'pad-sign', viewBox: '0 0 24 24', role: 'img', 'aria-label': name },
    ...content,
  );
}
