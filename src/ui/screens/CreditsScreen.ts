import { PICTURES } from '../art';
import { el } from '../dom';
import { localize, t } from '../i18n';
import { Screen } from '../Screen';
import type { CreditsView } from '../viewModels';

/** Rolling credits. Any key or a click leaves. */
export class CreditsScreen extends Screen {
  constructor(
    private readonly view: CreditsView,
    private readonly onBack: () => void,
  ) {
    super('credits');
    this.root.addEventListener('click', onBack);
  }

  override back(): void {
    this.onBack();
  }

  override handleKey(): boolean {
    this.onBack();
    return true;
  }

  protected build(): (Node | null)[] {
    const backdrop = el('img', 'credits-backdrop');
    backdrop.src = PICTURES.galaxy;
    backdrop.alt = '';
    const logo = el('img', 'credits-logo');
    logo.src = PICTURES.logo;
    logo.alt = 'Spaceship';
    return [
      backdrop,
      el(
        'div',
        'credits-window',
        el(
          'div',
          'credits-roll',
          logo,
          ...this.view.sections.map((section) =>
            el(
              'section',
              'credits-section',
              el('h2', '', localize(section.title)),
              ...section.lines.map((line) => el('p', '', line)),
            ),
          ),
        ),
      ),
      el('p', 'credits-hint', t('credits.close')),
    ];
  }
}
