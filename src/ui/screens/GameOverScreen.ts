import { partList, shipDiagram } from '../controls';
import { el } from '../dom';
import { localize, t, tId } from '../i18n';
import { Screen } from '../Screen';
import type { GameOverActions, GameOverView } from '../viewModels';
import { menuItem } from './TitleScreen';

/** After the ship is lost: why it happened, and the ways to go on. */
export class GameOverScreen extends Screen {
  constructor(
    private view: GameOverView,
    private readonly actions: GameOverActions,
  ) {
    super('over');
  }

  setView(view: GameOverView): void {
    this.view = view;
    this.refresh();
  }

  override back(): void {
    this.actions.onStarMap();
  }

  protected build(): (Node | null)[] {
    const { view, actions } = this;
    return [
      el('div', 'over-noise'),
      el(
        'main',
        'over-main',
        el('div', 'over-mission', tId('mission', view.missionId)),
        el('h1', 'over-title', t('over.title')),
        el('p', 'over-cause', t(`over.cause.${view.cause}`)),
        view.tip
          ? el('p', 'over-tip', el('span', 'over-tip-label', t('over.tip')), localize(view.tip))
          : null,
        el(
          'nav',
          'menu-list',
          view.hasCheckpoint
            ? menuItem('retry', t('over.retry'), actions.onRetry, { isFirst: true })
            : null,
          menuItem('restart', t('over.restart'), actions.onRestart, {
            isFirst: !view.hasCheckpoint,
          }),
          menuItem('workshop', t('over.workshop'), actions.onWorkshop),
          menuItem('map', t('over.map'), actions.onStarMap),
        ),
      ),
      el(
        'aside',
        'over-side',
        el('h2', 'side-title', t('pause.shipState')),
        shipDiagram(view.parts),
        partList(view.parts, { onlyDamaged: true }),
      ),
    ];
  }
}
