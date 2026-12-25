import type { HudState } from '@/contracts/hud';

import { el, LiveClass } from '../dom';
import { hint } from '../hints';
import type { HintId } from '../hints';
import { onLanguageChange, t, tId } from '../i18n';
import type { TextKey } from '../i18n';

/** The word and the sign of every line. Abilities go by their own names. */
const LINES: Readonly<Record<string, readonly [HintId, TextKey | null]>> = {
  dock: ['interact', 'keys.dock'],
  undock: ['interact', 'keys.undock'],
  repairKit: ['repairKit', 'keys.repairKit'],
  firePrimary: ['firePrimary', 'keys.firePrimary'],
  fireSecondary: ['fireSecondary', 'keys.fireSecondary'],
  boost: ['boost', 'keys.boost'],
  dodge: ['dodge', 'keys.dodge'],
  throttle: ['throttle', 'keys.throttle'],
  strafe: ['strafe', 'keys.strafe'],
  roll: ['roll', 'keys.roll'],
  ability1: ['ability1', null],
  ability2: ['ability2', null],
  nextTarget: ['nextTarget', 'keys.nextTarget'],
  pulse: ['nextTarget', 'keys.pulse'],
  lookBack: ['lookBack', 'keys.lookBack'],
  keyList: ['keyList', 'keys.hide'],
};
/** Lines that are there for the moment only. */
const MOMENTARY: ReadonlySet<string> = new Set(['dock', 'undock', 'repairKit']);

/** How long a line stays lit after a key was tapped. */
const LIT_SECONDS = 0.3;
/** How long the way back is on screen after the list was hidden. */
const FAREWELL_SECONDS = 4;

interface Line {
  root: HTMLElement;
  isLit: LiveClass;
  left: number;
}

/** Where the list is, in CSS pixels. `left` is infinite while there is none. */
export interface KeyListBox {
  left: number;
  top: number;
  bottom: number;
}

/** The controls at the right edge, a word and its key on each line, for whoever forgot one. */
export class KeyList {
  readonly root = el('div', 'keys');
  /** Arrows at the edge of the picture keep clear of it. */
  readonly box: KeyListBox = { left: Infinity, top: 0, bottom: 0 };

  private readonly lines = new Map<string, Line>();
  private readonly isVisible = new LiveClass(this.root, 'is-visible');
  private readonly observer = new ResizeObserver(() => {
    this.measure();
  });
  private readonly stopListening: () => void;
  private written: readonly string[] | null = null;
  private readonly abilities: string[] = [];
  private isShown: boolean | null = null;
  private farewell = 0;

  constructor() {
    this.stopListening = onLanguageChange(() => {
      this.written = null;
    });
    this.observer.observe(this.root);
  }

  update(state: HudState, dt: number): void {
    const keys = state.keys ?? null;
    if (keys) {
      if (this.noteAbilities(state) || keys.lines !== this.written) {
        this.written = keys.lines;
        this.write(keys.lines);
      }
      for (const [id, line] of this.lines) {
        line.left = keys.used.has(id) ? LIT_SECONDS : line.left - dt;
        line.isLit.set(line.left > 0);
      }
      this.farewell = 0;
    } else if (this.isShown) {
      // Whoever hid it by accident has to learn how to get it back.
      this.farewell = FAREWELL_SECONDS;
      this.written = null;
      this.root.replaceChildren(row(t('keys.show'), 'keyList'));
    } else this.farewell = Math.max(0, this.farewell - dt);
    this.isShown = keys !== null;
    const isVisible = this.isShown || this.farewell > 0;
    this.isVisible.set(isVisible);
    if (!isVisible) this.box.left = Infinity;
  }

  /** Reads its place from the page. Call when the window changes, never per frame. */
  measure(): void {
    const { box } = this;
    const { left, top, bottom, width } = this.root.getBoundingClientRect();
    box.left = width > 0 ? left : Infinity;
    box.top = top;
    box.bottom = bottom;
  }

  dispose(): void {
    this.observer.disconnect();
    this.stopListening();
  }

  /** Returns true when another ability is on board than before. */
  private noteAbilities(state: HudState): boolean {
    let isNew = false;
    for (let slot = 0; slot < 2; slot++) {
      const id = state.abilities[slot]?.id ?? '';
      if (id === this.abilities[slot]) continue;
      this.abilities[slot] = id;
      isNew = true;
    }
    return isNew;
  }

  private write(ids: readonly string[]): void {
    const before = new Map(this.lines);
    this.lines.clear();
    for (const id of ids) {
      const entry = LINES[id];
      if (!entry) continue;
      const [sign, text] = entry;
      const ability = this.abilities[id === 'ability2' ? 1 : 0] ?? '';
      const word = text ? t(text) : tId('ability', ability);
      const root = row(word, sign);
      const left = before.get(id)?.left ?? 0;
      if (left > 0) root.classList.add('is-lit');
      if (MOMENTARY.has(id)) root.classList.add('is-momentary');
      if (!before.has(id) && before.size > 0) root.classList.add('is-new');
      this.lines.set(id, { root, isLit: new LiveClass(root, 'is-lit', left > 0), left });
    }
    this.root.replaceChildren(...[...this.lines.values()].map(({ root }) => root));
  }
}

function row(word: string, sign: HintId): HTMLElement {
  return el('div', 'key-row', el('span', 'key-word', word), hint(sign));
}
