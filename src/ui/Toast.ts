import { el } from './dom';
import { richText } from './hints';

const VISIBLE_MS = 5200;

/** Short news about the program itself, above everything: a controller came or went, for example. */
export class Toast {
  readonly root = el('div', 'toast');
  private timer = 0;

  constructor(overlay: HTMLElement) {
    this.root.setAttribute('role', 'status');
    overlay.append(this.root);
  }

  show(text: string): void {
    this.root.replaceChildren(...richText(text));
    this.root.classList.add('is-visible');
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      this.root.classList.remove('is-visible');
    }, VISIBLE_MS);
  }

  dispose(): void {
    window.clearTimeout(this.timer);
    this.root.remove();
  }
}
