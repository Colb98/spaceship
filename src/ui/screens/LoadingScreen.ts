import { PICTURES } from '../art';
import { el } from '../dom';
import { t, tId } from '../i18n';
import type { TextKey } from '../i18n';
import { ScenePicture } from '../ScenePicture';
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
  private readonly scene = new ScenePicture('screen-scene');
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
    const { systemId, missionId = '', tip } = this.view;
    const tipKey = TIPS[Math.abs(Math.trunc(tip)) % TIPS.length] ?? 'loading.tip.dodge';
    if (systemId) this.scene.show(missionId, systemId);
    this.fill = el('div', 'loading-fill');
    const content = [
      systemId ? this.scene.root : titlePicture(),
      el('div', 'loading-shade'),
      el(
        'div',
        'loading-text',
        el(
          'h1',
          'loading-title',
          systemId ? t('loading.jump', { name: tId('system', systemId) }) : t('loading.start'),
        ),
        systemId
          ? el(
              'p',
              'loading-mood',
              missionId ? tId('mission', missionId) : tId('systemMood', systemId),
            )
          : null,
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

function titlePicture(): HTMLElement {
  const picture = el('img', 'loading-backdrop');
  picture.src = PICTURES.title;
  picture.alt = '';
  return picture;
}
