import { SHIP_PARTS } from '@/contracts/parts';

import { confirmation, partList, shipDiagram } from '../controls';
import { el } from '../dom';
import { richText } from '../hints';
import { localize, t, tId } from '../i18n';
import { Screen } from '../Screen';
import type { PauseActions, PauseView } from '../viewModels';
import { menuItem } from './TitleScreen';

type Question = 'restart' | 'leave';

/** Menu over the frozen game. */
export class PauseScreen extends Screen {
  private question: Question | null = null;

  constructor(
    private view: PauseView,
    private readonly actions: PauseActions,
  ) {
    super('pause');
  }

  setView(view: PauseView): void {
    this.view = view;
    this.refresh();
  }

  override onHidden(): void {
    this.question = null;
  }

  override back(): void {
    if (this.question) this.ask(null);
    else this.actions.onResume();
  }

  protected build(): (Node | null)[] {
    const { view } = this;
    const hasDamage = SHIP_PARTS.some((part) => view.parts[part] > 0);
    return [
      el(
        'main',
        'pause-main',
        el('h1', 'pause-title', t('pause.title')),
        this.question ? this.buildQuestion(this.question) : this.buildMenu(),
      ),
      el(
        'aside',
        'pause-side',
        el('div', 'pause-mission', tId('mission', view.missionId)),
        el('p', 'pause-objective', ...richText(localize(view.objective))),
        view.detail ? el('p', 'pause-detail', ...richText(localize(view.detail))) : null,
        el('h2', 'side-title', t('pause.shipState')),
        shipDiagram(view.parts),
        hasDamage
          ? partList(view.parts, { onlyDamaged: true })
          : el('p', 'pause-detail', t('pause.allIntact')),
      ),
    ];
  }

  private buildMenu(): HTMLElement {
    const { actions } = this;
    return el(
      'nav',
      'menu-list',
      menuItem('resume', t('pause.resume'), actions.onResume, { isFirst: true }),
      menuItem('restart', t('pause.restart'), () => {
        this.ask('restart');
      }),
      menuItem('settings', t('pause.settings'), actions.onSettings),
      menuItem('leave', t('pause.leave'), () => {
        this.ask('leave');
      }),
    );
  }

  private buildQuestion(question: Question): HTMLElement {
    const isRestart = question === 'restart';
    return confirmation({
      question: t(isRestart ? 'pause.restartWarning' : 'pause.leaveWarning'),
      confirm: t(isRestart ? 'pause.restart' : 'pause.leave'),
      onConfirm: isRestart ? this.actions.onRestart : this.actions.onLeave,
      onCancel: () => {
        this.ask(null);
      },
    });
  }

  private ask(question: Question | null): void {
    const previous = this.question;
    this.question = question;
    this.refresh();
    this.focusKey(question ? 'cancel' : (previous ?? 'resume'));
  }
}
