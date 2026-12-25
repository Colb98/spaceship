import { glyph } from '../art';
import { button } from '../controls';
import { el } from '../dom';
import { keycap } from '../hints';
import { localize, t } from '../i18n';
import { Screen } from '../Screen';
import type { BoonActions, BoonOption, BoonView } from '../viewModels';

/** Over the frozen fight: three gifts, and only one of them can be taken. */
export class BoonScreen extends Screen {
  constructor(
    private readonly view: BoonView,
    private readonly actions: BoonActions,
  ) {
    super('boons');
  }

  /** There is no way back: something has to be chosen. */
  override back(): void {
    this.focusKey('boon-0');
  }

  override handleKey(event: KeyboardEvent): boolean {
    const option = this.view.options[Number(/^(?:Digit|Numpad)([1-9])$/.exec(event.code)?.[1]) - 1];
    if (!option) return false;
    this.actions.onChoose(option.id);
    return true;
  }

  protected build(): Node[] {
    const { view } = this;
    return [
      el(
        'main',
        'boons-main',
        el('div', 'boons-place', localize(view.place)),
        el('h1', 'boons-title', localize(view.title)),
        el('div', 'boons-row', ...view.options.map((option, i) => this.buildCard(option, i))),
        el('p', 'boons-hint', t('endless.boonHint')),
      ),
    ];
  }

  private buildCard(option: BoonOption, index: number): HTMLElement {
    const steps = el('span', 'boon-steps');
    for (let i = 0; i < option.most; i++) {
      const state = i < option.taken ? 'is-taken' : i === option.taken ? 'is-next' : '';
      steps.append(el('i', state));
    }
    const card = button(
      [
        glyph(option.glyph, 'boon-glyph'),
        el('span', 'boon-name', localize(option.name)),
        el('span', 'boon-effect', localize(option.effect)),
        steps,
        keycap(String(index + 1)),
      ],
      {
        key: `boon-${String(index)}`,
        className: 'boon',
        isFirst: index === 0,
        onClick: () => {
          this.actions.onChoose(option.id);
        },
      },
    );
    card.style.setProperty('--order', String(index));
    return card;
  }
}
