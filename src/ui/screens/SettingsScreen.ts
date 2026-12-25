import { backButton, button, keycap } from '../controls';
import { el } from '../dom';
import { LANGUAGES, setLanguage, t } from '../i18n';
import type { TextKey } from '../i18n';
import { Screen } from '../Screen';
import { DANGER_COLOURS, DEFAULT_SETTINGS } from '../viewModels';
import type { GameSettings, SettingsActions } from '../viewModels';

type Page = 'game' | 'flight' | 'picture' | 'sound' | 'keys' | 'save';

const PAGES: readonly Page[] = ['game', 'flight', 'picture', 'sound', 'keys', 'save'];

interface KeyEntry {
  keys: readonly (string | { text: TextKey })[];
  action: TextKey;
}

/** Keys of the game and what they do: flying on the left, fighting and the rest on the right. */
const KEY_LISTS: readonly (readonly KeyEntry[])[] = [
  [
    { keys: [{ text: 'key.mouse' }], action: 'action.aim' },
    { keys: ['W', 'S'], action: 'action.throttle' },
    { keys: ['A', 'D'], action: 'action.strafe' },
    { keys: ['Q', 'E'], action: 'action.roll' },
    { keys: ['Shift'], action: 'action.boost' },
    { keys: ['Space'], action: 'action.dodge' },
    { keys: ['C'], action: 'action.lookBack' },
  ],
  [
    { keys: [{ text: 'key.leftMouse' }], action: 'action.firePrimary' },
    { keys: [{ text: 'key.rightMouse' }], action: 'action.fireSecondary' },
    { keys: ['R', 'F'], action: 'action.abilities' },
    { keys: ['T'], action: 'action.target' },
    { keys: ['X'], action: 'action.repair' },
    { keys: ['G'], action: 'action.interact' },
    { keys: ['Esc'], action: 'action.pause' },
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

  constructor(
    settings: Readonly<GameSettings>,
    private readonly actions: SettingsActions,
  ) {
    super('settings');
    this.settings = { ...settings };
  }

  openPage(page: Page): void {
    this.page = page;
    this.saveNote = null;
    this.refresh();
    this.focusKey(`page-${page}`);
  }

  override back(): void {
    this.actions.onBack();
  }

  protected build(): (Node | null)[] {
    const pages = PAGES.filter((page) => page !== 'save' || this.hasSavePage());
    const nav = el('nav', 'settings-pages');
    for (const page of pages) {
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
    const body = el('main', 'settings-body', ...this.buildPage());
    body.dataset.scroll = this.page;
    return [
      el('header', 'screen-head', el('h1', 'head-title', t('settings.title'))),
      nav,
      body,
      el(
        'footer',
        'screen-foot',
        backButton(this.actions.onBack),
        button(t('settings.reset'), {
          key: 'reset',
          className: 'button button-quiet',
          onClick: () => {
            // The language is not a preference to lose: the button would become unreadable.
            this.change({ ...DEFAULT_SETTINGS, language: this.settings.language });
          },
        }),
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
          this.slider('aimAssist', 'settings.aimAssist', 0, 1, percentText),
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
      case 'keys':
        return [this.buildKeys()];
      case 'save':
        return this.buildSave();
    }
  }

  private buildKeys(): HTMLElement {
    return el(
      'div',
      'key-lists',
      ...KEY_LISTS.map((entries) =>
        el(
          'dl',
          'key-list',
          ...entries.flatMap(({ keys, action }) => [
            el('dt', '', ...keys.map((key) => keycap(typeof key === 'string' ? key : t(key.text)))),
            el('dd', '', t(action)),
          ]),
        ),
      ),
    );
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

  // Rows -----------------------------------------------------------------------------------

  private choice<K extends 'language' | 'difficulty' | 'quality' | 'dangerColour'>(
    key: K,
    label: string,
    options: readonly { value: GameSettings[K]; label: string; colour?: string }[],
    hint?: string,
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
    return row(label, group, hint);
  }

  private toggle(key: SwitchSetting, label: TextKey, hint?: string): HTMLElement {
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
    return row(t(label), node, hint);
  }

  private slider(
    key: NumberSetting,
    label: TextKey,
    min: number,
    max: number,
    format: (value: number) => string,
    hint?: string,
  ): HTMLElement {
    const input = el('input', 'slider');
    const output = el('output', 'slider-value');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = '0.05';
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
    return row(t(label), el('div', 'slider-row', input, output), hint);
  }

  private change(patch: Partial<GameSettings>): void {
    this.settings = { ...this.settings, ...patch };
    if (patch.language) setLanguage(patch.language);
    this.refresh();
    this.actions.onChange(this.settings);
  }
}

function row(label: string, control: HTMLElement, hint?: string): HTMLElement {
  return el(
    'div',
    'setting',
    el(
      'div',
      'setting-label',
      el('span', 'setting-name', label),
      hint ? el('span', 'setting-hint', hint) : null,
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
