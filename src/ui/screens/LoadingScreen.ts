import { PICTURES, systemPicture } from '../art';
import { el } from '../dom';
import { t, tId } from '../i18n';
import type { TextKey } from '../i18n';
import { Screen } from '../Screen';
import type { LoadingView } from '../viewModels';

const TIPS: readonly TextKey[] = [
  'loading.tip.dodge',
  'loading.tip.telegraph',
  'loading.tip.wing',
  'loading.tip.kit',
  'loading.tip.fuel',
  'loading.tip.canopy',
  'loading.tip.heat',
];

/** While a mission is prepared: where the ship is going, how far along it is, and one tip. */
export class LoadingScreen extends Screen {
  private fill: HTMLElement | null = null;

  constructor(private view: LoadingView) {
    super('loading');
  }

  /** Moves the line only; the rest of the screen stays as it is. */
  setProgress(progress: number): void {
    this.view = { ...this.view, progress };
    this.applyProgress();
  }

  override back(): void {
    // There is nothing to go back to while loading.
  }

  protected build(): (Node | null)[] {
    const { systemId, tip } = this.view;
    const tipKey = TIPS[Math.abs(Math.trunc(tip)) % TIPS.length] ?? 'loading.tip.dodge';
    const backdrop = el('img', 'loading-backdrop');
    backdrop.src = systemId ? PICTURES.galaxy : PICTURES.title;
    backdrop.alt = '';
    this.fill = el('div', 'loading-fill');
    const content = [
      backdrop,
      el('div', 'loading-shade'),
      systemId ? systemPicture(systemId, 'loading-system') : null,
      el(
        'div',
        'loading-text',
        el(
          'h1',
          'loading-title',
          systemId ? t('loading.jump', { name: tId('system', systemId) }) : t('loading.start'),
        ),
        systemId ? el('p', 'loading-mood', tId('systemMood', systemId)) : null,
        el('div', 'loading-track', this.fill),
        el('p', 'loading-tip', t(tipKey)),
      ),
    ];
    this.applyProgress();
    return content;
  }

  private applyProgress(): void {
    if (!this.fill) return;
    const progress = Math.min(1, Math.max(0, this.view.progress));
    this.fill.style.transform = `scaleX(${progress.toFixed(3)})`;
  }
}
