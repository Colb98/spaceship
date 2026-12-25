import type { AudioEngine } from './AudioEngine';

/** Milliseconds after a screen has opened in which its first focus makes no sound. */
const QUIET_MS = 250;

/**
 * Sounds of the menus: whatever gets the focus ticks, by mouse or by key, and whatever is pressed
 * clicks. Works for every screen, because all of them are made of the same controls.
 */
export class MenuSounds {
  private readonly cleanup = new AbortController();
  private lastScreen: Element | null = null;
  private quietUntil = 0;

  /** The engine only exists after the first click. */
  constructor(root: HTMLElement, getAudio: () => AudioEngine | null) {
    const { signal } = this.cleanup;
    root.addEventListener(
      'focusin',
      ({ target }) => {
        if (!(target instanceof HTMLElement)) return;
        const screen = target.closest('.is-entering');
        const now = performance.now();
        if (screen && screen !== this.lastScreen) {
          this.lastScreen = screen;
          this.quietUntil = now + QUIET_MS;
        }
        if (now > this.quietUntil) getAudio()?.play('uiHover');
      },
      { signal },
    );
    root.addEventListener(
      'click',
      ({ target }) => {
        const control = target instanceof Element ? target.closest('button') : null;
        if (!control || control.disabled) return;
        const isGo = control.classList.contains('button-main');
        getAudio()?.play(isGo ? 'uiConfirm' : 'uiClick');
      },
      { signal, capture: true },
    );
    root.addEventListener(
      'keydown',
      ({ code }) => {
        if (code === 'Escape') getAudio()?.play('uiClick', { rate: 0.85 });
      },
      { signal },
    );
    root.addEventListener(
      'input',
      ({ target }) => {
        if (target instanceof HTMLInputElement) getAudio()?.play('uiHover', { volume: 0.8 });
      },
      { signal },
    );
  }

  dispose(): void {
    this.cleanup.abort();
  }
}
