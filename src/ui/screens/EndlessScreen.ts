import { glyph, missionPictureUrl, portrait } from '../art';
import { backButton, button } from '../controls';
import { el } from '../dom';
import { formatNumber, formatTime, localize, t, tId } from '../i18n';
import { ScenePicture } from '../ScenePicture';
import { Screen } from '../Screen';
import type {
  EndlessActions,
  EndlessOverActions,
  EndlessOverView,
  EndlessView,
} from '../viewModels';
import { loadoutStrip } from './BriefingScreen';

/** Before a run: what the endless mode is, the records, and the way to launch. */
export class EndlessScreen extends Screen {
  private readonly scene = new ScenePicture('screen-scene');

  constructor(
    private readonly view: EndlessView,
    private readonly actions: EndlessActions,
  ) {
    super('briefing');
  }

  override back(): void {
    this.actions.onBack();
  }

  protected build(): Node[] {
    const { view, actions } = this;
    this.scene.show('endless', view.systemId);
    return [
      this.scene.root,
      el('div', 'briefing-shade'),
      el(
        'main',
        'briefing-main',
        el(
          'div',
          'briefing-line',
          glyph('gate'),
          el('span', '', t('endless.firstJump', { name: tId('system', view.systemId) })),
        ),
        el('h1', 'briefing-title', t('title.endless')),
        el(
          'div',
          'briefing-story',
          portrait('trader'),
          el(
            'div',
            '',
            el('div', 'briefing-speaker', tId('speaker', 'trader')),
            el('p', '', t('endless.story')),
          ),
        ),
        el(
          'ul',
          'endless-rules',
          rule('hunt', t('endless.ruleWaves')),
          rule('dock', t('endless.ruleBreaks')),
          rule('star', t('endless.ruleStreak')),
        ),
      ),
      el(
        'aside',
        'briefing-side',
        el(
          'section',
          'side-section',
          el('h2', 'side-title', t('endless.best')),
          record(t('endless.score'), formatNumber(view.bestScore)),
          record(t('endless.waves'), formatNumber(view.bestWave)),
        ),
        view.runs > 0
          ? el(
              'section',
              'side-section',
              el('h2', 'side-title', t('endless.last')),
              record(t('endless.score'), formatNumber(view.lastScore)),
              record(t('endless.waves'), formatNumber(view.lastWave)),
            )
          : null,
      ),
      el(
        'footer',
        'screen-foot briefing-foot',
        backButton(actions.onBack),
        loadoutStrip(view.loadout),
        button(t('briefing.changeLoadout'), {
          key: 'workshop',
          className: 'button',
          onClick: actions.onWorkshop,
        }),
        button(t('briefing.launch'), {
          key: 'launch',
          className: 'button button-main',
          isFirst: true,
          onClick: actions.onLaunch,
        }),
      ),
    ];
  }
}

/** After a run: the score, the records it broke, and what it paid. */
export class EndlessOverScreen extends Screen {
  private readonly scene = new ScenePicture('screen-scene');

  constructor(
    private readonly view: EndlessOverView,
    private readonly actions: EndlessOverActions,
  ) {
    super('result');
  }

  override back(): void {
    this.actions.onStarMap();
  }

  protected build(): Node[] {
    const { view, actions } = this;
    const best = (isBest: boolean): string => (isBest ? t('result.newBest') : '');
    const hasPicture = missionPictureUrl('endless') !== null;
    if (hasPicture) this.scene.show('endless', view.systemId);
    return [
      ...(hasPicture ? [this.scene.root, el('div', 'result-shade')] : []),
      el(
        'main',
        'result-main',
        el('div', 'result-place', `${t('title.endless')}, ${tId('system', view.systemId)}`),
        el('h1', 'result-title', t('endless.over', { n: view.waves })),
        el(
          'div',
          'endless-score',
          el('span', 'endless-score-value', formatNumber(view.score)),
          el('span', 'endless-score-name', t('endless.points')),
          view.isBestScore ? el('span', 'endless-score-best', t('result.newBest')) : null,
        ),
        el(
          'dl',
          'result-numbers',
          ...fact(t('endless.waves'), formatNumber(view.waves), best(view.isBestWave)),
          ...fact(t('result.kills'), formatNumber(view.kills)),
          ...fact(t('result.time'), formatTime(view.seconds)),
        ),
      ),
      el(
        'aside',
        'result-side',
        el('h2', 'side-title', t('result.rewards')),
        el(
          'div',
          'loot',
          el(
            'div',
            'loot-item',
            glyph('scrap', 'endless-scrap'),
            el('span', 'loot-value', `+${formatNumber(view.scrap)}`),
            el('span', 'loot-name', t('resource.scrap')),
          ),
        ),
        view.boons.length > 0 ? el('h2', 'side-title', t('endless.boons')) : null,
        el(
          'ul',
          'endless-boons',
          ...view.boons.map((boon) =>
            el(
              'li',
              '',
              glyph(boon.glyph),
              el('span', '', localize(boon.name)),
              boon.count > 1 ? el('b', '', `×${String(boon.count)}`) : null,
            ),
          ),
        ),
      ),
      el(
        'footer',
        'screen-foot result-foot',
        button(t('result.map'), { key: 'map', onClick: actions.onStarMap }),
        button(t('result.workshop'), { key: 'workshop', onClick: actions.onWorkshop }),
        button(t('endless.again'), {
          key: 'again',
          className: 'button button-main',
          isFirst: true,
          onClick: actions.onAgain,
        }),
      ),
    ];
  }
}

function rule(id: string, text: string): HTMLElement {
  return el('li', '', glyph(id), el('span', '', text));
}

function record(name: string, value: string): HTMLElement {
  return el('div', 'endless-record', el('span', '', name), el('b', '', value));
}

function fact(name: string, value: string, note = ''): HTMLElement[] {
  return [el('dt', '', name), el('dd', '', value, note ? el('span', 'fact-note', note) : null)];
}
