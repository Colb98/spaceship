import { codeOf, conflictsOf, isBindable } from '@/core/bindings';
import type { ActionId } from '@/core/bindings';

import { backButton, button } from '../controls';
import { el } from '../dom';
import { hint, keycap, keySign, padHint } from '../hints';
import type { HintId } from '../hints';
import { LANGUAGES, setLanguage, t } from '../i18n';
import type { TextKey } from '../i18n';
import { Screen } from '../Screen';
import { DANGER_COLOURS, DEFAULT_SETTINGS } from '../viewModels';
import type { GameSettings, SettingsActions } from '../viewModels';

type Page = 'game' | 'flight' | 'keys' | 'pad' | 'picture' | 'sound' | 'save';

const PAGES: readonly Page[] = ['game', 'flight', 'keys', 'pad', 'picture', 'sound', 'save'];

/** What the button for the default values puts back on each page. */
const PAGE_SETTINGS: Readonly<Record<Page, readonly (keyof GameSettings)[]>> = {
  // The language is not a preference to lose: the button would become unreadable.
  game: ['difficulty', 'aimAssist', 'coverMarks', 'hints', 'keyList'],
  flight: ['sensitivity', 'invertPitch', 'agility', 'cameraDistance'],
  keys: ['bindings'],
  pad: ['padSensitivity', 'padInvertPitch', 'padDeadZone', 'rumble'],
  picture: ['quality', 'shake', 'flashReduction', 'dangerColour'],
  sound: ['volumeMaster', 'volumeMusic', 'volumeEffects'],
  save: [],
};

/** Keys that can be changed: flying on the left, fighting and the rest on the right. */
const KEY_LISTS: readonly (readonly ActionId[])[] = [
  [
    'throttleUp',
    'throttleDown',
    'strafeLeft',
    'strafeRight',
    'rollLeft',
    'rollRight',
    'boost',
    'dodge',
    'lookBack',
  ],
  [
    'firePrimary',
    'fireSecondary',
    'ability1',
    'ability2',
    'nextTarget',
    'repairKit',
    'interact',
    'pause',
    'keyList',
  ],
];

const PAD_LISTS: readonly (readonly [HintId, TextKey][])[] = [
  [
    ['aim', 'action.aim'],
    ['throttle', 'action.throttle'],
    ['strafe', 'action.strafe'],
    ['roll', 'action.roll'],
    ['boost', 'action.boost'],
    ['dodge', 'action.dodge'],
    ['lookBack', 'action.lookBack'],
  ],
  [
    ['firePrimary', 'action.firePrimary'],
    ['fireSecondary', 'action.fireSecondary'],
    ['abilities', 'action.abilities'],
    ['nextTarget', 'action.nextTarget'],
    ['repairKit', 'action.repairKit'],
    ['interact', 'action.interact'],
    ['pause', 'action.pause'],
    ['keyList', 'action.keyList'],
  ],
];

type NumberSetting = {
  [K in keyof GameSettings]: GameSettings[K] extends number ? K : never;
}[keyof GameSettings];
type SwitchSetting = {
  [K in keyof GameSettings]: GameSettings[K] extends boolean ? K : never;
}[keyof GameSettings];

/** All settings, on pages. Every change is applied at once; there is no separate save step. */
export class SettingsScreen extends Screen {
  private settings: GameSettings;
  private page: Page = 'game';
  private saveCode = '';
  private saveNote: TextKey | null = null;
  /** The action that waits for its new key. */
  private listening: ActionId | null = null;
  private keyNote: TextKey | null = null;
  private stopListeningForKey: (() => void) | null = null;

  constructor(
    settings: Readonly<GameSettings>,
    private readonly actions: SettingsActions,
  ) {
    super('settings');
    this.settings = { ...settings };
  }

  override onHidden(): void {
    this.endListening();
  }

  override changeTab(step: -1 | 1): boolean {
    const pages = this.pages();
    const next = pages[(pages.indexOf(this.page) + step + pages.length) % pages.length];
    if (next) this.openPage(next);
    return true;
  }

  openPage(page: Page): void {
    this.endListening();
    this.page = page;
    this.saveNote = null;
    this.keyNote = null;
    this.refresh();
    this.focusKey(`page-${page}`);
  }

  override back(): void {
    this.actions.onBack();
  }

  private pages(): readonly Page[] {
    return PAGES.filter((page) => page !== 'save' || this.hasSavePage());
  }

  protected build(): (Node | null)[] {
    const nav = el('nav', 'settings-pages');
    for (const page of this.pages()) {
      const node = button(t(`settings.${page}`), {
        key: `page-${page}`,
        className: 'menu-item settings-page',
        isFirst: page === this.page,
        onClick: () => {
          this.openPage(page);
        },
      });
      node.classList.toggle('is-current', page === this.page);
      nav.append(node);
    }
    const body = el('main', `settings-body is-${this.page}`, ...this.buildPage());
    body.dataset.scroll = this.page;
    return [
      el('header', 'screen-head', el('h1', 'head-title', t('settings.title'))),
      nav,
      body,
      el(
        'footer',
        'screen-foot',
        backButton(this.actions.onBack),
        PAGE_SETTINGS[this.page].length > 0
          ? button(t('settings.reset'), {
              key: 'reset',
              className: 'button button-quiet',
              onClick: () => {
                this.resetPage();
              },
            })
          : null,
      ),
    ];
  }

  private buildPage(): HTMLElement[] {
    switch (this.page) {
      case 'game':
        return [
          this.choice(
            'language',
            t('settings.language'),
            LANGUAGES.map(({ id, name }) => ({ value: id, label: name })),
          ),
          this.choice(
            'difficulty',
            t('settings.difficulty'),
            (['easy', 'normal', 'hard'] as const).map((value) => ({
              value,
              label: t(`settings.difficulty.${value}`),
            })),
            t('settings.difficultyHint'),
          ),
          this.slider(
            'aimAssist',
            'settings.aimAssist',
            0,
            1,
            percentText,
            t('settings.aimAssistHint'),
          ),
          this.toggle('coverMarks', 'settings.coverMarks', t('settings.coverMarksHint')),
          this.toggle('keyList', 'settings.keyList', t('settings.keyListHint')),
          this.toggle('hints', 'settings.hints', t('settings.hintsHint')),
          ...(this.actions.onRepeatHints ? [this.repeatHints(this.actions.onRepeatHints)] : []),
        ];
      case 'flight':
        return [
          this.slider('sensitivity', 'settings.sensitivity', 0.2, 3, factorText),
          this.toggle('invertPitch', 'settings.invertPitch'),
          this.slider(
            'agility',
            'settings.agility',
            0.7,
            1.4,
            factorText,
            t('settings.agilityHint'),
          ),
          this.slider('cameraDistance', 'settings.cameraDistance', 0.8, 1.5, factorText),
        ];
      case 'keys':
        return this.buildKeys();
      case 'pad':
        return [
          this.slider('padSensitivity', 'settings.padSensitivity', 0.3, 2, factorText),
          this.toggle('padInvertPitch', 'settings.invertPitch'),
          this.slider(
            'padDeadZone',
            'settings.padDeadZone',
            0.02,
            0.4,
            percentText,
            t('settings.padDeadZoneHint'),
            0.02,
          ),
          this.slider('rumble', 'settings.rumble', 0, 1, percentText),
          el('h2', 'side-title settings-subtitle', t('settings.padButtons')),
          el(
            'div',
            'key-lists',
            ...PAD_LISTS.map((entries) =>
              el(
                'dl',
                'key-list',
                ...entries.flatMap(([id, action]) => [
                  el('dt', '', padHint(id)),
                  el('dd', '', t(action)),
                ]),
              ),
            ),
          ),
        ];
      case 'picture':
        return [
          this.choice(
            'quality',
            t('settings.quality'),
            (['low', 'medium', 'high'] as const).map((value) => ({
              value,
              label: t(`settings.quality.${value}`),
            })),
          ),
          this.slider('shake', 'settings.shake', 0, 1, percentText),
          this.toggle(
            'flashReduction',
            'settings.flashReduction',
            t('settings.flashReductionHint'),
          ),
          this.choice(
            'dangerColour',
            t('settings.dangerColor'),
            (['red', 'yellow', 'white'] as const).map((value) => ({
              value,
              label: t(`settings.dangerColor.${value}`),
              colour: DANGER_COLOURS[value],
            })),
            t('settings.dangerColorHint'),
          ),
        ];
      case 'sound':
        return [
          this.slider('volumeMaster', 'settings.volumeMaster', 0, 1, percentText),
          this.slider('volumeMusic', 'settings.volumeMusic', 0, 1, percentText),
          this.slider('volumeEffects', 'settings.volumeEffects', 0, 1, percentText),
        ];
      case 'save':
        return this.buildSave();
    }
  }

  private buildKeys(): HTMLElement[] {
    const conflicts = conflictsOf(this.settings.bindings);
    const note = this.listening
      ? t('settings.keysListening', { action: t(`action.${this.listening}`) })
      : this.keyNote
        ? t(this.keyNote)
        : conflicts.size > 0
          ? t('settings.keysConflict')
          : t('settings.keysHint');
    const isWarning = !this.listening && (this.keyNote !== null || conflicts.size > 0);
    return [
      el('p', `settings-text keys-note${isWarning ? ' is-warning' : ''}`, note),
      el(
        'div',
        'key-lists',
        ...KEY_LISTS.map((actions) =>
          el(
            'div',
            'bind-list',
            ...actions.map((action) => this.buildBinding(action, conflicts.get(action))),
          ),
        ),
      ),
      el(
        'p',
        'settings-text keys-fixed',
        hint('aim'),
        ` ${t('action.aim')}`,
        keycap('Esc'),
        ` ${t('action.pause')}`,
      ),
    ];
  }

  private buildBinding(action: ActionId, clashes?: readonly ActionId[]): HTMLElement {
    const isListening = this.listening === action;
    const node = button(
      [
        el('span', 'bind-action', t(`action.${action}`)),
        clashes
          ? el('span', 'bind-clash', clashes.map((other) => t(`action.${other}`)).join(', '))
          : el('span'),
        el(
          'span',
          'bind-key',
          isListening
            ? el('span', 'bind-wait', t('settings.keysPress'))
            : keySign(this.settings.bindings[action]),
        ),
      ],
      {
        key: `bind-${action}`,
        className: 'bind',
        onClick: () => {
          this.listenFor(action);
        },
      },
    );
    node.classList.toggle('is-listening', isListening);
    node.classList.toggle('is-clash', clashes !== undefined);
    return node;
  }

  /** The next key or mouse button, wherever it is pressed, belongs to the action. */
  private listenFor(action: ActionId): void {
    this.endListening();
    this.listening = action;
    this.keyNote = null;
    const abort = new AbortController();
    const options = { capture: true, signal: abort.signal };
    const take = (code: string): void => {
      this.endListening();
      if (code !== 'Escape') {
        if (isBindable(code)) {
          this.change({ bindings: { ...this.settings.bindings, [action]: code } });
        } else this.keyNote = 'settings.keysReserved';
      }
      this.refresh();
      this.focusKey(`bind-${action}`);
    };
    window.addEventListener(
      'keydown',
      (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
        take(codeOf(event));
      },
      options,
    );
    window.addEventListener(
      'mousedown',
      (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
        // What follows would press whatever lies below the cursor, or open the menu of the page.
        const next = event.button === 0 ? 'click' : event.button === 2 ? 'contextmenu' : null;
        if (next) {
          window.addEventListener(next, swallow, { capture: true, once: true });
          window.setTimeout(() => {
            window.removeEventListener(next, swallow, true);
          }, 400);
        }
        take(`Mouse${String(event.button)}`);
      },
      options,
    );
    this.stopListeningForKey = () => {
      abort.abort();
    };
    this.refresh();
    this.focusKey(`bind-${action}`);
  }

  private endListening(): void {
    this.stopListeningForKey?.();
    this.stopListeningForKey = null;
    this.listening = null;
  }

  private buildSave(): HTMLElement[] {
    const field = el('textarea', 'save-code');
    field.value = this.saveCode;
    field.rows = 5;
    field.spellcheck = false;
    field.dataset.key = 'saveCode';
    field.setAttribute('aria-label', t('settings.saveCode'));
    field.addEventListener('input', () => {
      this.saveCode = field.value;
    });
    return [
      el('p', 'settings-text', t('settings.saveHint')),
      field,
      el(
        'div',
        'button-row',
        button(t('settings.exportSave'), {
          key: 'export',
          onClick: () => {
            this.exportSave();
          },
        }),
        button(t('settings.importSave'), {
          key: 'import',
          onClick: () => {
            this.importSave();
          },
        }),
        this.saveNote
          ? el(
              'span',
              `save-note${this.saveNote === 'settings.importFailed' ? ' is-error' : ''}`,
              t(this.saveNote),
            )
          : null,
      ),
    ];
  }

  private exportSave(): void {
    this.saveCode = this.actions.onExportSave?.() ?? '';
    // Without permission for the clipboard the code can still be copied from the field.
    navigator.clipboard.writeText(this.saveCode).then(
      () => {
        this.saveNote = 'settings.copied';
        this.refresh();
      },
      () => undefined,
    );
    this.refresh();
  }

  private importSave(): void {
    const isAccepted = this.actions.onImportSave?.(this.saveCode.trim()) ?? false;
    this.saveNote = isAccepted ? 'settings.imported' : 'settings.importFailed';
    this.refresh();
  }

  private hasSavePage(): boolean {
    return this.actions.onExportSave !== undefined && this.actions.onImportSave !== undefined;
  }

  private resetPage(): void {
    this.keyNote = null;
    this.change(
      Object.fromEntries(PAGE_SETTINGS[this.page].map((key) => [key, DEFAULT_SETTINGS[key]])),
    );
  }

  private repeatHints(onRepeat: () => void): HTMLElement {
    const again = button(t('settings.repeatHintsButton'), {
      key: 'repeatHints',
      onClick: () => {
        onRepeat();
        again.replaceChildren(el('span', 'button-text', t('settings.repeatHintsDone')));
      },
    });
    return row(t('settings.repeatHints'), again);
  }

  // Rows -----------------------------------------------------------------------------------

  private choice<K extends 'language' | 'difficulty' | 'quality' | 'dangerColour'>(
    key: K,
    label: string,
    options: readonly { value: GameSettings[K]; label: string; colour?: string }[],
    note?: string,
  ): HTMLElement {
    const group = el('div', 'choice');
    for (const option of options) {
      const swatch = option.colour ? el('span', 'choice-colour') : null;
      if (swatch && option.colour) swatch.style.background = option.colour;
      const node = button([...(swatch ? [swatch] : []), el('span', 'button-text', option.label)], {
        key: `${key}-${option.value}`,
        className: 'choice-option',
        onClick: () => {
          this.change({ [key]: option.value });
        },
      });
      const isCurrent = this.settings[key] === option.value;
      node.classList.toggle('is-current', isCurrent);
      node.setAttribute('aria-pressed', String(isCurrent));
      group.append(node);
    }
    return row(label, group, note);
  }

  private toggle(key: SwitchSetting, label: TextKey, note?: string): HTMLElement {
    const isOn = this.settings[key];
    const node = button(
      [
        el('span', 'switch-track', el('span', 'switch-thumb')),
        t(isOn ? 'common.on' : 'common.off'),
      ].map((part) => (typeof part === 'string' ? el('span', 'switch-text', part) : part)),
      {
        key,
        className: `switch${isOn ? ' is-on' : ''}`,
        onClick: () => {
          this.change({ [key]: !this.settings[key] });
        },
      },
    );
    node.setAttribute('role', 'switch');
    node.setAttribute('aria-checked', String(isOn));
    node.setAttribute('aria-label', t(label));
    return row(t(label), node, note);
  }

  private slider(
    key: NumberSetting,
    label: TextKey,
    min: number,
    max: number,
    format: (value: number) => string,
    note?: string,
    step = 0.05,
  ): HTMLElement {
    const input = el('input', 'slider');
    const output = el('output', 'slider-value');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(this.settings[key]);
    input.dataset.key = key;
    input.setAttribute('aria-label', t(label));
    const show = (): void => {
      const value = Number(input.value);
      input.style.setProperty('--fill', `${String(((value - min) / (max - min)) * 100)}%`);
      output.textContent = format(value);
    };
    show();
    input.addEventListener('input', () => {
      show();
      this.settings = { ...this.settings, [key]: Number(input.value) };
      this.actions.onChange(this.settings);
    });
    return row(t(label), el('div', 'slider-row', input, output), note);
  }

  private change(patch: Partial<GameSettings>): void {
    this.settings = { ...this.settings, ...patch };
    if (patch.language) setLanguage(patch.language);
    this.refresh();
    this.actions.onChange(this.settings);
  }
}

const swallow = (event: Event): void => {
  event.preventDefault();
  event.stopImmediatePropagation();
};

function row(label: string, control: HTMLElement, note?: string): HTMLElement {
  return el(
    'div',
    'setting',
    el(
      'div',
      'setting-label',
      el('span', 'setting-name', label),
      note ? el('span', 'setting-hint', note) : null,
    ),
    control,
  );
}

function percentText(value: number): string {
  return `${String(Math.round(value * 100))}%`;
}

function factorText(value: number): string {
  return `×${value.toFixed(2)}`;
}
