import { missionPictureUrl } from '../art';
import { partList, shipDiagram } from '../controls';
import { el } from '../dom';
import { richText } from '../hints';
import { localize, t, tId } from '../i18n';
import { ScenePicture } from '../ScenePicture';
import { Screen } from '../Screen';
import type { GameOverActions, GameOverView } from '../viewModels';
import { menuItem } from './TitleScreen';

/** After the ship is lost: why it happened, and the ways to go on. */
export class GameOverScreen extends Screen {
  private readonly scene = new ScenePicture('screen-scene');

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
    const hasPicture = missionPictureUrl(view.missionId) !== null;
    if (hasPicture) this.scene.show(view.missionId, view.systemId);
    return [
      hasPicture ? this.scene.root : null,
      hasPicture ? el('div', 'over-shade') : null,
      el('div', 'over-noise'),
      el(
        'main',
        'over-main',
        el('div', 'over-mission', tId('mission', view.missionId)),
        el('h1', 'over-title', t('over.title')),
        el('p', 'over-cause', view.reason ? localize(view.reason) : t(`over.cause.${view.cause}`)),
        view.tip
          ? el(
              'p',
              'over-tip',
              el('span', 'over-tip-label', t('over.tip')),
              ...richText(localize(view.tip)),
            )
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
          view.easier && actions.onEasier
            ? menuItem(
                'easier',
                t('over.easier', { difficulty: t(`settings.difficulty.${view.easier}`) }),
                actions.onEasier,
              )
            : null,
          menuItem(
            'workshop',
            t('over.workshop'),
            actions.onWorkshop,
            view.canBuy ? { detail: t('shop.canBuy') } : {},
          ),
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
