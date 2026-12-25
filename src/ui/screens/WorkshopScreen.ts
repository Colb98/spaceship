import { glyph, itemPicture } from '../art';
import { backButton, button, priceTag, statBars, wallet } from '../controls';
import { el } from '../dom';
import { hint, richText } from '../hints';
import { formatNumber, t, tId } from '../i18n';
import type { TextGroup, TextKey } from '../i18n';
import { Screen } from '../Screen';
import type {
  ColourOption,
  Ownership,
  Price,
  ShopItem,
  ShopTab,
  ShopTarget,
  UpgradeView,
  WorkshopActions,
  WorkshopView,
} from '../viewModels';
import { loadoutStrip } from './BriefingScreen';
import { lockMark } from './StarMapScreen';

interface ItemTab {
  items: 'hulls' | 'primaries' | 'secondaries' | 'ammo' | 'abilities';
  kind: 'hull' | 'primary' | 'secondary' | 'ammo' | 'ability';
  names: TextGroup;
  infos: TextGroup;
}

const TABS: readonly { id: ShopTab; label: TextKey; icon: string }[] = [
  { id: 'hull', label: 'shop.hull', icon: 'hull' },
  { id: 'parts', label: 'shop.parts', icon: 'engine' },
  { id: 'primary', label: 'shop.primary', icon: 'pulseCannon' },
  { id: 'secondary', label: 'shop.secondary', icon: 'homingMissile' },
  { id: 'ammo', label: 'shop.ammo', icon: 'standard' },
  { id: 'abilities', label: 'shop.abilities', icon: 'emp' },
  { id: 'look', label: 'shop.look', icon: 'paint' },
];

const ITEM_TABS: Readonly<Partial<Record<ShopTab, ItemTab>>> = {
  hull: { items: 'hulls', kind: 'hull', names: 'hull', infos: 'hullInfo' },
  primary: { items: 'primaries', kind: 'primary', names: 'weapon', infos: 'weaponInfo' },
  secondary: { items: 'secondaries', kind: 'secondary', names: 'weapon', infos: 'weaponInfo' },
  ammo: { items: 'ammo', kind: 'ammo', names: 'ammo', infos: 'ammoInfo' },
  abilities: { items: 'abilities', kind: 'ability', names: 'ability', infos: 'abilityInfo' },
};

/** Signs of the keys that use the two abilities. */
const SLOT_SIGNS = ['{ability1}', '{ability2}'] as const;
/** Buttons of the card on the right, for the right arrow key. */
const DEAL_KEYS = 'deal slot-0 slot-1';

/**
 * Workshop: hull, parts, weapons, ammunition, abilities and colours. The middle of the screen
 * stays empty and transparent for the 3D ship; `shipArea` tells the camera where that is.
 */
export class WorkshopScreen extends Screen {
  /** Where the 3D ship is seen. Read its rectangle after the screen is shown. */
  readonly shipArea = el('div', 'shop-ship');
  private tab: ShopTab;
  private readonly chosen = new Map<ShopTab, string>();

  constructor(
    private view: WorkshopView,
    private readonly actions: WorkshopActions,
    tab: ShopTab = 'parts',
  ) {
    super('shop');
    this.tab = tab;
  }

  setView(view: WorkshopView): void {
    this.view = view;
    this.refresh();
  }

  openTab(tab: ShopTab): void {
    this.tab = tab;
    this.refresh();
    if (!this.focusKey(this.selectedKey())) this.focusKey(`tab-${tab}`);
  }

  override back(): void {
    this.actions.onBack();
  }

  override changeTab(step: -1 | 1): boolean {
    const index = TABS.findIndex((tab) => tab.id === this.tab);
    const next = TABS[(index + step + TABS.length) % TABS.length];
    if (next) this.openTab(next.id);
    return true;
  }

  protected build(): (Node | null)[] {
    const { view } = this;
    return [
      this.shipArea,
      el(
        'header',
        'screen-head shop-head',
        el('h1', 'head-title', t('shop.title')),
        this.buildTabs(),
        wallet(view.scrap, view.cores),
      ),
      ...this.buildPage(),
      el(
        'footer',
        'screen-foot shop-foot',
        backButton(this.actions.onBack),
        el('div', 'shop-loadout', loadoutStrip(view.loadout)),
        el('span', 'shop-hint', t('shop.rotateHint')),
      ),
    ];
  }

  private buildTabs(): HTMLElement {
    const list = el('nav', 'tabs', hint('tabPrevious'));
    for (const tab of TABS) {
      const node = button([glyph(tab.icon), el('span', 'tab-label', t(tab.label))], {
        key: `tab-${tab.id}`,
        className: 'tab',
        onClick: () => {
          this.openTab(tab.id);
        },
      });
      node.classList.toggle('is-current', tab.id === this.tab);
      list.append(node);
    }
    list.append(hint('tabNext'));
    return list;
  }

  private buildPage(): HTMLElement[] {
    if (this.tab === 'parts') return this.buildParts();
    if (this.tab === 'look') return this.buildLook();
    const tab = ITEM_TABS[this.tab];
    return tab ? this.buildItems(tab) : [];
  }

  // Hulls, weapons, ammunition, abilities --------------------------------------------------

  private buildItems(tab: ItemTab): HTMLElement[] {
    const items = this.view[tab.items];
    const selected = items.find((item) => item.id === this.selectedId(items));
    const list = el('div', 'shop-list');
    list.dataset.scroll = 'list';
    for (const item of items) {
      const node = button(
        [
          el('span', 'shop-thumb', this.picture(tab, item.id)),
          el(
            'span',
            'shop-item-text',
            el('span', 'shop-item-name', tId(tab.names, item.id)),
            this.buildOwnership(item.ownership),
          ),
        ],
        {
          key: `item-${item.id}`,
          className: `shop-item is-${item.ownership.kind}`,
          isFirst: item === selected,
          onClick: () => {
            this.choose(item.id, { kind: tab.kind, id: item.id });
          },
        },
      );
      node.classList.toggle('is-selected', item === selected);
      node.dataset.right = DEAL_KEYS;
      list.append(node);
    }
    return selected ? [list, this.buildItemCard(tab, selected)] : [list];
  }

  private buildItemCard(tab: ItemTab, item: ShopItem): HTMLElement {
    const target: ShopTarget = { kind: tab.kind, id: item.id };
    const isCompared = item.stats.some((stat) => stat.current !== undefined);
    return el(
      'aside',
      'shop-card',
      tab.kind === 'hull' ? null : el('div', 'shop-picture', this.picture(tab, item.id)),
      el('h2', 'shop-card-name', tId(tab.names, item.id)),
      el('p', 'shop-card-info', tId(tab.infos, item.id)),
      isCompared ? el('div', 'shop-compare', t('shop.compare')) : null,
      statBars(item.stats),
      this.buildDeal(target, item.ownership),
    );
  }

  private buildDeal(target: ShopTarget, ownership: Ownership): HTMLElement {
    if (ownership.kind === 'locked') return lockedNote(ownership.systemId);
    if (ownership.kind === 'forSale') {
      return this.buildPurchase(target, ownership.price, t('shop.buy'));
    }
    if (target.kind === 'ability') return this.buildSlots(target, ownership);
    if (ownership.kind === 'equipped') return el('div', 'shop-state', t('shop.equipped'));
    const equip = button(t('shop.equip'), {
      key: 'deal',
      className: 'button button-main',
      onClick: () => {
        this.actions.onEquip(target);
      },
    });
    equip.dataset.left = this.selectedKey();
    return equip;
  }

  private buildSlots(target: ShopTarget, ownership: Ownership): HTMLElement {
    const slots = el('div', 'button-row');
    for (const slot of [0, 1] as const) {
      const isHere = ownership.kind === 'equipped' && ownership.slot === slot;
      slots.append(
        button(
          [
            el(
              'span',
              'button-text',
              ...richText(
                isHere
                  ? `${t('shop.equipped')} ${SLOT_SIGNS[slot]}`
                  : t('shop.equipSlot', { key: SLOT_SIGNS[slot] }),
              ),
            ),
          ],
          {
            key: `slot-${String(slot)}`,
            className: 'button',
            isDisabled: isHere,
            onClick: () => {
              this.actions.onEquip(target, slot);
            },
          },
        ),
      );
    }
    return slots;
  }

  private buildPurchase(target: ShopTarget, price: Price, label: string): HTMLElement {
    const { scrap, cores } = this.view;
    const canPay = price.scrap <= scrap && price.cores <= cores;
    const missing = [
      price.scrap > scrap
        ? `${formatNumber(price.scrap - scrap)} ${t('resource.scrap').toLowerCase()}`
        : '',
      price.cores > cores
        ? `${formatNumber(price.cores - cores)} ${t('resource.core').toLowerCase()}`
        : '',
    ].filter((text) => text !== '');
    const buy = button([el('span', 'button-text', label), priceTag(price, scrap, cores)], {
      key: 'deal',
      className: 'button button-main',
      isDisabled: !canPay,
      onClick: () => {
        this.actions.onBuy(target);
      },
    });
    buy.dataset.left = this.selectedKey();
    return el(
      'div',
      'shop-deal',
      buy,
      canPay ? null : el('p', 'shop-short', t('shop.notEnough', { list: missing.join(', ') })),
    );
  }

  private buildOwnership(ownership: Ownership): HTMLElement {
    switch (ownership.kind) {
      case 'locked':
        return el('span', 'shop-item-state', lockMark(), tId('system', ownership.systemId));
      case 'forSale':
        return el(
          'span',
          'shop-item-state',
          priceTag(ownership.price, this.view.scrap, this.view.cores),
        );
      case 'owned':
        return el('span', 'shop-item-state', t('shop.owned'));
      case 'equipped': {
        const slot = ownership.slot === undefined ? '' : ` ${SLOT_SIGNS[ownership.slot]}`;
        const text = richText(`${t('shop.equipped')}${slot}`);
        return el('span', 'shop-item-state is-equipped', ...text);
      }
    }
  }

  private picture(tab: ItemTab, id: string): HTMLElement {
    return tab.kind === 'hull' ? glyph('hull', 'shop-hull') : itemPicture(id);
  }

  // Ship parts -----------------------------------------------------------------------------

  private buildParts(): HTMLElement[] {
    const { upgrades } = this.view;
    const selected = upgrades.find((upgrade) => upgrade.id === this.selectedId(upgrades));
    const list = el('div', 'shop-list');
    for (const upgrade of upgrades) {
      const node = button(
        [
          el('span', 'shop-thumb', itemPicture(upgrade.id)),
          el(
            'span',
            'shop-item-text',
            el('span', 'shop-item-name', tId('upgrade', upgrade.id)),
            levelMarks(upgrade),
          ),
        ],
        {
          key: `item-${upgrade.id}`,
          className: 'shop-item',
          isFirst: upgrade === selected,
          onClick: () => {
            this.choose(upgrade.id, { kind: 'upgrade', id: upgrade.id });
          },
        },
      );
      node.classList.toggle('is-selected', upgrade === selected);
      node.dataset.right = DEAL_KEYS;
      list.append(node);
    }
    return selected ? [list, this.buildUpgradeCard(selected)] : [list];
  }

  private buildUpgradeCard(upgrade: UpgradeView): HTMLElement {
    const { next } = upgrade;
    const target: ShopTarget = { kind: 'upgrade', id: upgrade.id };
    return el(
      'aside',
      'shop-card',
      el('div', 'shop-picture', itemPicture(upgrade.id)),
      el('h2', 'shop-card-name', tId('upgrade', upgrade.id)),
      el('div', 'shop-card-level', levelMarks(upgrade)),
      el('p', 'shop-card-info', tId('upgradeInfo', upgrade.id)),
      statBars(upgrade.stats),
      next === null
        ? el('div', 'shop-state', t('shop.maxed'))
        : 'lockedBySystemId' in next
          ? lockedNote(next.lockedBySystemId)
          : this.buildPurchase(target, next, t('shop.upgrade', { n: upgrade.level + 1 })),
    );
  }

  // Colours --------------------------------------------------------------------------------

  private buildLook(): HTMLElement[] {
    const { paints, neons } = this.view;
    const all = [
      ...paints.map((option) => ({ option, kind: 'paint' as const })),
      ...neons.map((option) => ({ option, kind: 'neon' as const })),
    ];
    const chosen = this.chosen.get('look');
    const selected =
      all.find(({ option, kind }) => `${kind}-${option.id}` === chosen) ??
      all.find(({ option }) => option.ownership.kind === 'equipped');
    const list = el(
      'div',
      'shop-list shop-look',
      el('h2', 'side-title', t('shop.paint')),
      this.buildSwatches('paint', paints, selected?.option),
      el('h2', 'side-title', t('shop.neon')),
      this.buildSwatches('neon', neons, selected?.option),
    );
    if (!selected) return [list];
    const { option, kind } = selected;
    const sample = el('div', `shop-sample is-${kind}`);
    sample.style.setProperty('--swatch', option.colour);
    const card = el(
      'aside',
      'shop-card',
      sample,
      el('h2', 'shop-card-name', tId(kind, option.id)),
      el('p', 'shop-card-info', t(kind === 'paint' ? 'shop.paint' : 'shop.neon')),
      this.buildDeal({ kind, id: option.id }, option.ownership),
    );
    return [list, card];
  }

  private buildSwatches(
    kind: 'paint' | 'neon',
    options: readonly ColourOption[],
    selected: ColourOption | undefined,
  ): HTMLElement {
    const grid = el('div', 'swatches');
    for (const option of options) {
      const node = button(
        [
          el('span', 'swatch-colour'),
          option.ownership.kind === 'locked' ? lockMark() : el('span', 'swatch-mark'),
        ],
        {
          key: `item-${kind}-${option.id}`,
          className: `swatch is-${kind} is-${option.ownership.kind}`,
          isFirst: option === selected,
          onClick: () => {
            this.choose(`${kind}-${option.id}`, { kind, id: option.id });
          },
        },
      );
      node.title = tId(kind, option.id);
      node.style.setProperty('--swatch', option.colour);
      node.classList.toggle('is-selected', option === selected);
      grid.append(node);
    }
    return grid;
  }

  // Selection ------------------------------------------------------------------------------

  private choose(id: string, target: ShopTarget): void {
    this.chosen.set(this.tab, id);
    this.refresh();
    this.actions.onPreview(target);
  }

  private selectedId(items: readonly { id: string; ownership?: Ownership }[]): string {
    return (
      this.chosen.get(this.tab) ??
      items.find((item) => item.ownership?.kind === 'equipped')?.id ??
      items[0]?.id ??
      ''
    );
  }

  private selectedKey(): string {
    if (this.tab === 'parts') return `item-${this.selectedId(this.view.upgrades)}`;
    const tab = ITEM_TABS[this.tab];
    if (tab) return `item-${this.selectedId(this.view[tab.items])}`;
    return `item-${this.chosen.get('look') ?? ''}`;
  }
}

function levelMarks(upgrade: UpgradeView): HTMLElement {
  const row = el('span', 'levels');
  for (let i = 0; i < upgrade.maxLevel; i++) {
    row.append(el('span', `level-mark${i < upgrade.level ? ' is-reached' : ''}`));
  }
  row.append(
    el(
      'span',
      'level-text',
      upgrade.level >= upgrade.maxLevel ? t('common.max') : t('common.level', { n: upgrade.level }),
    ),
  );
  return row;
}

function lockedNote(systemId: string): HTMLElement {
  return el(
    'div',
    'shop-state is-locked',
    lockMark(),
    t('shop.lockedByChapter', { name: tId('system', systemId) }),
  );
}
