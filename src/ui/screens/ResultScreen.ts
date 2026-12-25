import { glyph, itemPicture, missionPictureUrl } from '../art';
import { button } from '../controls';
import { el } from '../dom';
import { formatNumber, formatTime, localize, t, tId } from '../i18n';
import { ScenePicture } from '../ScenePicture';
import { Screen } from '../Screen';
import type { ResultActions, ResultView } from '../viewModels';
import { unlockPicture } from './ChapterPanel';

/** After a mission that succeeded: stars, numbers, loot and what is new. */
export class ResultScreen extends Screen {
  private readonly scene = new ScenePicture('screen-scene');

  constructor(
    private view: ResultView,
    private readonly actions: ResultActions,
  ) {
    super('result');
  }

  setView(view: ResultView): void {
    this.view = view;
    this.refresh();
  }

  override back(): void {
    this.actions.onStarMap();
  }

  protected build(): (Node | null)[] {
    const { view, actions } = this;
    const place = `${tId('system', view.systemId)}, ${tId('mission', view.mission.id)}`;
    // Without a picture the ship in the hangar stays in view.
    const hasPicture = missionPictureUrl(view.mission.id) !== null;
    if (hasPicture) this.scene.show(view.mission.id, view.systemId);
    return [
      hasPicture ? this.scene.root : null,
      hasPicture ? el('div', 'result-shade') : null,
      el(
        'main',
        'result-main',
        el('div', 'result-place', place),
        el('h1', 'result-title', t('result.victory')),
        el(
          'ul',
          'result-stars',
          ...view.stars.map((star, index) => {
            const item = el(
              'li',
              star.isEarned ? 'is-earned' : '',
              glyph('star'),
              el('span', '', localize(star.goal)),
            );
            item.style.setProperty('--order', String(index));
            return item;
          }),
        ),
        el(
          'dl',
          'result-numbers',
          ...fact(
            t('result.time'),
            formatTime(view.seconds),
            view.isBestTime ? t('result.newBest') : '',
          ),
          ...fact(t('result.kills'), formatNumber(view.kills)),
          ...fact(t('result.accuracy'), `${String(Math.round(view.accuracy * 100))}%`),
          ...fact(t('result.partsLost'), formatNumber(view.partsBroken)),
        ),
      ),
      el(
        'aside',
        'result-side',
        el('h2', 'side-title', t('result.rewards')),
        el(
          'div',
          'loot',
          loot('scrap', view.reward.scrap, t('resource.scrap')),
          view.reward.cores > 0 ? loot('core', view.reward.cores, t('resource.core')) : null,
        ),
        view.unlocks.length > 0 ? el('h2', 'side-title', t('result.unlocked')) : null,
        el(
          'div',
          'unlocks',
          ...view.unlocks.map((unlock) =>
            el('div', 'unlock', unlockPicture(unlock), el('span', '', tId(unlock.kind, unlock.id))),
          ),
        ),
      ),
      el(
        'footer',
        'screen-foot result-foot',
        button(t('result.map'), { key: 'map', onClick: actions.onStarMap }),
        button(t('result.replay'), { key: 'replay', onClick: actions.onReplay }),
        button(
          [
            el('span', 'button-text', t('result.workshop')),
            view.canBuy ? el('span', 'button-note', t('shop.canBuy')) : el('span'),
          ],
          {
            key: 'workshop',
            className: `button${view.canBuy ? ' is-inviting' : ''}`,
            onClick: actions.onWorkshop,
          },
        ),
        view.hasNext
          ? button(t('result.next'), {
              key: 'next',
              className: 'button button-main',
              isFirst: true,
              onClick: actions.onNext,
            })
          : null,
      ),
    ];
  }
}

function fact(name: string, value: string, note = ''): HTMLElement[] {
  return [el('dt', '', name), el('dd', '', value, note ? el('span', 'fact-note', note) : null)];
}

function loot(id: 'scrap' | 'core', value: number, name: string): HTMLElement {
  return el(
    'div',
    'loot-item',
    itemPicture(id),
    el('span', 'loot-value', `+${formatNumber(value)}`),
    el('span', 'loot-name', name),
  );
}
