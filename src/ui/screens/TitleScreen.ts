import { PICTURES } from '../art';
import { button, confirmation } from '../controls';
import { el } from '../dom';
import { formatNumber, t, tId } from '../i18n';
import { Screen } from '../Screen';
import type { TitleActions, TitleView } from '../viewModels';

/** First screen: key art, logo and the main menu. */
export class TitleScreen extends Screen {
  private isAsking = false;
  private art: HTMLElement | null = null;

  constructor(
    private view: TitleView,
    private readonly actions: TitleActions,
  ) {
    super('title');
    // The picture gives way a little to the cursor, which lifts the ship off the planet.
    this.root.addEventListener('pointermove', (event) => {
      const x = (event.clientX / window.innerWidth - 0.5) * -1.1;
      const y = (event.clientY / window.innerHeight - 0.5) * -0.8;
      if (this.art) this.art.style.transform = `translate(${x.toFixed(2)}%, ${y.toFixed(2)}%)`;
    });
  }

  setView(view: TitleView): void {
    this.view = view;
    this.refresh();
  }

  override back(): void {
    if (!this.isAsking) return;
    this.isAsking = false;
    this.refresh();
    this.focusKey('newGame');
  }

  protected build(): (Node | null)[] {
    const image = el('img');
    image.src = PICTURES.title;
    image.alt = '';
    this.art = el('div', 'title-art', image);
    const logo = el('img', 'title-logo');
    logo.src = PICTURES.logo;
    logo.alt = 'Spaceship';
    return [
      this.art,
      el('div', 'title-shade'),
      logo,
      this.isAsking ? this.buildQuestion() : this.buildMenu(),
      el('div', 'title-version', this.view.version),
    ];
  }

  private buildMenu(): HTMLElement {
    const { view, actions } = this;
    const { continueMission: next } = view;
    const menu = el('nav', 'menu-list title-menu');
    if (next) {
      const place = `${tId('system', next.systemId)}: ${tId('mission', next.missionId)}`;
      menu.append(
        menuItem('continue', t('title.continue'), actions.onContinue, {
          detail: place,
          isFirst: true,
        }),
      );
    }
    const hasCampaign = next !== null || view.hasCampaign === true;
    if (hasCampaign) {
      menu.append(menuItem('starMap', t('title.starMap'), actions.onStarMap, { isFirst: !next }));
    }
    menu.append(
      menuItem(
        'newGame',
        t('title.newGame'),
        () => {
          if (hasCampaign) this.ask();
          else actions.onNewGame();
        },
        { isFirst: !hasCampaign },
      ),
      menuItem('endless', t('title.endless'), actions.onEndless, {
        isDisabled: !view.isEndlessOpen,
        ...(view.isEndlessOpen
          ? view.endlessBest && {
              detail: t('endless.record', {
                score: formatNumber(view.endlessBest.score),
                wave: view.endlessBest.waves,
              }),
            }
          : { detail: t('title.endlessLocked') }),
      }),
      menuItem('settings', t('title.settings'), actions.onSettings),
      menuItem('credits', t('title.credits'), actions.onCredits),
    );
    return menu;
  }

  private buildQuestion(): HTMLElement {
    const question = confirmation({
      question: t('title.newGameWarning'),
      confirm: t('title.newGameConfirm'),
      onConfirm: () => {
        this.isAsking = false;
        this.actions.onNewGame();
      },
      onCancel: () => {
        this.back();
      },
    });
    question.classList.add('title-menu');
    return question;
  }

  private ask(): void {
    this.isAsking = true;
    this.refresh();
    this.focusKey('cancel');
  }
}

/** One line of a main menu. */
export function menuItem(
  key: string,
  label: string,
  onClick: () => void,
  options: { detail?: string; isFirst?: boolean; isDisabled?: boolean } = {},
): HTMLButtonElement {
  return button(
    [
      el('span', 'menu-label', label),
      ...(options.detail ? [el('span', 'menu-detail', options.detail)] : []),
    ],
    {
      key,
      onClick,
      className: 'menu-item',
      isFirst: options.isFirst ?? false,
      isDisabled: options.isDisabled ?? false,
    },
  );
}
