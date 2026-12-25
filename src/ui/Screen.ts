import { el } from './dom';
import { onLanguageChange } from './i18n';

/**
 * A full-page menu. It is written again from its data after each change, which keeps every
 * screen a plain function of its view model. Elements with a `data-key` keep the focus and
 * the scroll position across that.
 */
export abstract class Screen {
  readonly root: HTMLElement;
  private readonly stopListening: () => void;
  private isBuilt = false;

  protected constructor(name: string) {
    this.root = el('section', `screen screen-${name}`);
    this.stopListening = onLanguageChange(() => {
      if (this.isBuilt) this.refresh();
    });
  }

  /** Content of the screen for the data it has now. */
  protected abstract build(): (Node | null)[];

  /** Escape, or the back button. */
  abstract back(): void;

  /** A key that no control used. Returns true when the screen used it. */
  handleKey(_event: KeyboardEvent): boolean {
    return false;
  }

  /** Q and E, or the shoulder buttons of a controller. Returns true when there are tabs. */
  changeTab(_step: -1 | 1): boolean {
    return false;
  }

  /** Called when the screen is on the page, for work that needs sizes or runs over time. */
  onShown(): void {
    // Most screens need nothing.
  }

  onHidden(): void {
    // Most screens need nothing.
  }

  /** Writes the screen again from its data. */
  refresh(): void {
    const focused = document.activeElement;
    const key =
      focused instanceof HTMLElement && this.root.contains(focused) ? focused.dataset.key : null;
    const scrolls = new Map<string, number>();
    for (const node of this.root.querySelectorAll<HTMLElement>('[data-scroll]')) {
      scrolls.set(node.dataset.scroll ?? '', node.scrollTop);
    }
    this.root.replaceChildren(...this.build().filter((node) => node !== null));
    this.isBuilt = true;
    for (const node of this.root.querySelectorAll<HTMLElement>('[data-scroll]')) {
      node.scrollTop = scrolls.get(node.dataset.scroll ?? '') ?? 0;
    }
    if (key) this.focusKey(key);
  }

  /** Puts the focus on the control with this `data-key`. */
  focusKey(key: string): boolean {
    const node = this.root.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
    node?.focus({ preventScroll: true });
    return node !== null;
  }

  dispose(): void {
    this.stopListening();
    this.root.remove();
  }
}
