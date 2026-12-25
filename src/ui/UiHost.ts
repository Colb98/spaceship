import { el } from './dom';
import { getLanguage, onLanguageChange } from './i18n';
import { directionOf, focusFirst, moveFocus, moveSlider } from './menuFocus';
import type { Direction } from './menuFocus';
import type { Screen } from './Screen';

const LEAVE_MS = 220;

/**
 * Shows one menu at a time above the game, with a stack for menus opened from menus, and
 * makes all of them work with the keyboard. The mouse and the keys share one highlight:
 * pointing at a control gives it the focus. A menu that was closed can be shown again; whoever
 * created it disposes it.
 */
export class UiHost {
  readonly root = el('div', 'ui-host');
  private readonly stack: Screen[] = [];
  private readonly cleanup = new AbortController();
  private readonly stopListening: () => void;

  constructor(overlay: HTMLElement) {
    overlay.append(this.root);
    const { signal } = this.cleanup;
    window.addEventListener('keydown', this.onKeyDown, { signal });
    this.root.addEventListener('pointermove', this.onPointerMove, { signal });
    const markLanguage = (): void => {
      document.documentElement.lang = getLanguage();
    };
    markLanguage();
    this.stopListening = onLanguageChange(markLanguage);
  }

  /** The menu in front, or null while flying. */
  get current(): Screen | null {
    return this.stack.at(-1) ?? null;
  }

  /** Replaces everything with one menu, or with nothing. */
  show(screen: Screen | null): void {
    const previous = this.current;
    for (const other of this.stack) if (other !== screen) this.leave(other);
    this.stack.length = 0;
    if (!screen) return;
    this.stack.push(screen);
    if (previous !== screen) this.enter(screen);
  }

  /** Opens a menu above the present one, which comes back with `pop`. */
  push(screen: Screen): void {
    if (this.current) this.leave(this.current);
    this.stack.push(screen);
    this.enter(screen);
  }

  pop(): void {
    const screen = this.stack.pop();
    if (screen) this.leave(screen);
    if (this.current) this.enter(this.current);
  }

  // For game controllers -------------------------------------------------------------------

  move(direction: Direction): void {
    const screen = this.current;
    if (!screen || moveSlider(direction)) return;
    moveFocus(screen.root, direction);
    document.activeElement?.scrollIntoView({ block: 'nearest' });
  }

  confirm(): void {
    const screen = this.current;
    const { activeElement: control } = document;
    if (!screen) return;
    if (control instanceof HTMLButtonElement && screen.root.contains(control)) control.click();
    // A screen without controls, such as the credits, takes any key.
    else if (!screen.handleKey(new KeyboardEvent('keydown', { code: 'Enter' }))) {
      focusFirst(screen.root);
    }
  }

  back(): void {
    this.current?.back();
  }

  changeTab(step: -1 | 1): void {
    this.current?.changeTab(step);
  }

  /** Scrolls the list in front by that many pixels. */
  scroll(pixels: number): void {
    for (const list of this.current?.root.querySelectorAll('[data-scroll]') ?? []) {
      list.scrollTop += pixels;
    }
  }

  dispose(): void {
    this.cleanup.abort();
    this.stopListening();
    for (const screen of this.stack) screen.dispose();
    this.stack.length = 0;
    this.root.remove();
  }

  private enter(screen: Screen): void {
    screen.root.classList.remove('is-leaving');
    screen.root.classList.add('is-entering');
    screen.refresh();
    this.root.append(screen.root);
    screen.onShown();
    if (!screen.root.contains(document.activeElement)) focusFirst(screen.root);
    // Content written later, such as a new tab, must not play the opening again.
    window.setTimeout(() => {
      screen.root.classList.remove('is-entering');
    }, 900);
  }

  private leave(screen: Screen): void {
    screen.onHidden();
    screen.root.classList.remove('is-entering');
    screen.root.classList.add('is-leaving');
    window.setTimeout(() => {
      if (screen.root.classList.contains('is-leaving')) screen.root.remove();
    }, LEAVE_MS);
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    const screen = this.current;
    if (!screen || !(event.target instanceof Element) || event.buttons !== 0) return;
    if (document.activeElement instanceof HTMLTextAreaElement) return;
    const control = event.target.closest<HTMLElement>('button:not(:disabled)');
    if (control && screen.root.contains(control) && document.activeElement !== control) {
      control.focus({ preventScroll: true });
    }
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const screen = this.current;
    if (!screen) return;
    if (event.code === 'Escape') {
      event.preventDefault();
      screen.back();
      return;
    }
    if (screen.handleKey(event)) {
      event.preventDefault();
      return;
    }
    const isTyping = event.target instanceof HTMLTextAreaElement;
    const tab = event.code === 'KeyQ' ? -1 : event.code === 'KeyE' ? 1 : 0;
    if (tab !== 0 && !isTyping && screen.changeTab(tab)) {
      event.preventDefault();
      return;
    }
    const direction = directionOf(event);
    if (!direction) return;
    event.preventDefault();
    moveFocus(screen.root, direction);
  };
}
