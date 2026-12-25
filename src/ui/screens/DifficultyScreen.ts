import { PICTURES } from '../art';
import { backButton, button } from '../controls';
import { el } from '../dom';
import { t } from '../i18n';
import { Screen } from '../Screen';
import type { Difficulty, DifficultyActions } from '../viewModels';

const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];

/** First question of a new campaign. */
export class DifficultyScreen extends Screen {
  constructor(
    private readonly current: Difficulty,
    private readonly actions: DifficultyActions,
  ) {
    super('difficulty');
  }

  override back(): void {
    this.actions.onBack();
  }

  protected build(): Node[] {
    const backdrop = el('img', 'briefing-backdrop');
    backdrop.src = PICTURES.galaxy;
    backdrop.alt = '';
    return [
      backdrop,
      el('div', 'briefing-shade'),
      el(
        'main',
        'difficulty-main',
        el('h1', 'difficulty-title', t('difficulty.title')),
        el('div', 'difficulty-row', ...DIFFICULTIES.map((id, i) => this.buildCard(id, i))),
        el('p', 'difficulty-note', t('difficulty.note')),
      ),
      el('footer', 'screen-foot', backButton(this.actions.onBack)),
    ];
  }

  private buildCard(id: Difficulty, index: number): HTMLElement {
    const marks = el('span', 'difficulty-marks');
    for (let i = 0; i < DIFFICULTIES.length; i++) marks.append(el('i', i <= index ? 'is-on' : ''));
    const card = button(
      [
        marks,
        el('span', 'difficulty-name', t(`settings.difficulty.${id}`)),
        el('span', 'difficulty-text', t(`difficulty.${id}`)),
      ],
      {
        key: `difficulty-${id}`,
        className: 'difficulty',
        isFirst: id === this.current,
        onClick: () => {
          this.actions.onChoose(id);
        },
      },
    );
    card.style.setProperty('--order', String(index));
    return card;
  }
}
