import { glyph, itemPicture, PICTURES, portrait, systemPicture } from '../art';
import { amount, backButton, button } from '../controls';
import { el } from '../dom';
import { hint } from '../hints';
import type { HintId } from '../hints';
import { localize, t, tId } from '../i18n';
import { Screen } from '../Screen';
import type { BriefingActions, BriefingView, LoadoutView } from '../viewModels';

/** What the mission is about, what to expect, and the way to launch. */
export class BriefingScreen extends Screen {
  constructor(
    private view: BriefingView,
    private readonly actions: BriefingActions,
  ) {
    super('briefing');
  }

  setView(view: BriefingView): void {
    this.view = view;
    this.refresh();
  }

  override back(): void {
    this.actions.onBack();
  }

  protected build(): (Node | null)[] {
    const { view, actions } = this;
    const { mission } = view;
    const backdrop = el('img', 'briefing-backdrop');
    backdrop.src = view.pictureUrl ?? PICTURES.galaxy;
    backdrop.alt = '';
    return [
      backdrop,
      view.pictureUrl ? null : systemPicture(view.systemId, 'briefing-system'),
      el('div', 'briefing-shade'),
      el(
        'main',
        'briefing-main',
        el(
          'div',
          `briefing-line${mission.type === 'boss' ? ' is-boss' : ''}`,
          glyph(mission.type),
          el(
            'span',
            '',
            `${tId('system', view.systemId)}, ${tId('missionType', mission.type).toLowerCase()}`,
          ),
        ),
        el('h1', 'briefing-title', tId('mission', mission.id)),
        el(
          'div',
          'briefing-story',
          portrait(view.speaker),
          el(
            'div',
            '',
            el('div', 'briefing-speaker', tId('speaker', view.speaker)),
            el('p', '', localize(view.story)),
          ),
        ),
        el(
          'div',
          'briefing-goals',
          goal('is-main', t('briefing.objective'), localize(view.objective)),
          view.bonus ? goal('is-bonus', t('briefing.bonus'), localize(view.bonus)) : null,
        ),
      ),
      el(
        'aside',
        'briefing-side',
        section(
          t('briefing.threats'),
          el(
            'ul',
            'threats',
            ...view.threats.map((threat) =>
              el(
                'li',
                '',
                el('span', 'threat-mark'),
                localize(threat.name),
                threat.isNew ? el('span', 'threat-new', t('briefing.newThreat')) : null,
              ),
            ),
          ),
        ),
        section(t('briefing.stations'), this.buildStations()),
        section(
          t('briefing.stars'),
          el(
            'ul',
            'star-goals',
            ...view.starGoals.map((text, index) =>
              el('li', index < mission.stars ? 'is-earned' : '', glyph('star'), localize(text)),
            ),
          ),
        ),
        section(
          t('briefing.reward'),
          el(
            'div',
            'reward-line',
            amount('scrap', view.reward.scrap),
            view.reward.cores > 0 ? amount('core', view.reward.cores) : null,
          ),
        ),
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

  private buildStations(): HTMLElement {
    const { stations } = this.view;
    const list = el('div', 'stations');
    if (stations.fuel) list.append(el('span', 'is-fuel', glyph('fuel'), t('stat.fuel')));
    if (stations.repair) {
      list.append(el('span', 'is-repair', glyph('repairKit'), t('briefing.repair')));
    }
    if (!stations.fuel && !stations.repair) list.append(t('briefing.noStation'));
    return list;
  }
}

/** The weapons and abilities on the ship, as small pictures. */
export function loadoutStrip(loadout: LoadoutView): HTMLElement {
  const cell = (id: string | null, name: string, key?: HintId): HTMLElement => {
    const node = el(
      'span',
      `loadout-cell${id ? '' : ' is-empty'}`,
      id ? itemPicture(id) : null,
      key ? hint(key) : null,
    );
    node.title = name;
    return node;
  };
  const ability = (id: string | null, key: HintId): HTMLElement =>
    cell(id, id ? tId('ability', id) : t('common.none'), key);
  return el(
    'div',
    'loadout',
    cell(loadout.primary, tId('weapon', loadout.primary)),
    cell(loadout.ammo, tId('ammo', loadout.ammo)),
    cell(loadout.secondary, tId('weapon', loadout.secondary)),
    ability(loadout.abilities[0], 'ability1'),
    ability(loadout.abilities[1], 'ability2'),
  );
}

function goal(className: string, label: string, text: string): HTMLElement {
  return el(
    'div',
    `goal ${className}`,
    el('span', 'goal-mark'),
    el('span', 'goal-label', label),
    el('span', 'goal-text', text),
  );
}

function section(title: string, content: HTMLElement): HTMLElement {
  return el('section', 'side-section', el('h2', 'side-title', title), content);
}
