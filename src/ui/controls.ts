import type { PartState, ShipPartId } from '@/contracts/parts';
import { SHIP_PARTS } from '@/contracts/parts';

import { glyph } from './art';
import { el, svg } from './dom';
import { hint } from './hints';
import { formatNumber, t, tId } from './i18n';
import type { Price, Stat } from './viewModels';

interface ButtonOptions {
  key: string;
  onClick: () => void;
  className?: string;
  isDisabled?: boolean;
  /** Gets the focus when the screen opens. */
  isFirst?: boolean;
}

/** Button of the menus. Its content can be a text or any elements. */
export function button(content: string | Node[], options: ButtonOptions): HTMLButtonElement {
  const children = typeof content === 'string' ? [el('span', 'button-text', content)] : content;
  const node = el('button', options.className ?? 'button', ...children);
  node.type = 'button';
  node.dataset.key = options.key;
  if (options.isFirst) node.dataset.first = '';
  if (options.isDisabled) node.disabled = true;
  node.addEventListener('click', options.onClick);
  return node;
}

/** The way back, always at the same place. */
export function backButton(onBack: () => void): HTMLButtonElement {
  return button([el('span', 'button-text', t('common.back')), hint('back')], {
    key: 'back',
    className: 'button button-quiet back-button',
    onClick: onBack,
  });
}

/** Scrap and cores the player owns. */
export function wallet(scrap: number, cores: number): HTMLElement {
  return el(
    'div',
    'wallet',
    amount('scrap', scrap, t('resource.scrap')),
    amount('core', cores, t('resource.core')),
  );
}

/** One resource with its icon. */
export function amount(resource: 'scrap' | 'core', value: number, title = ''): HTMLElement {
  const node = el('span', `amount amount-${resource}`, glyph(resource), formatNumber(value));
  if (title) node.title = title;
  return node;
}

/** Price; what the player cannot pay is marked. */
export function priceTag(price: Price, scrap: number, cores: number): HTMLElement {
  const node = el('span', 'price');
  if (price.scrap > 0 || price.cores === 0) {
    const part = amount('scrap', price.scrap);
    part.classList.toggle('is-short', price.scrap > scrap);
    node.append(part);
  }
  if (price.cores > 0) {
    const part = amount('core', price.cores);
    part.classList.toggle('is-short', price.cores > cores);
    node.append(part);
  }
  return node;
}

/** Three mission stars. */
export function stars(earned: number, className = ''): HTMLElement {
  const node = el('span', `stars ${className}`);
  node.setAttribute('aria-label', `${String(earned)}/3`);
  for (let i = 0; i < 3; i++) node.append(glyph('star', i < earned ? 'is-earned' : ''));
  return node;
}

/** Small padlock drawn in place, in the text colour. */
export function lockMark(): SVGSVGElement {
  return svg(
    'svg',
    { class: 'lock-mark', viewBox: '0 0 16 16', 'aria-hidden': 'true' },
    svg('path', {
      d: 'M5 7V5a3 3 0 0 1 6 0v2',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.6,
    }),
    svg('path', { d: 'M3 7h10v5.5l-1.5 1.5h-7L3 12.5z', fill: 'currentColor' }),
  );
}

/** Property bars. The change against what the ship has now is marked on the bar and by a sign. */
export function statBars(stats: readonly Stat[]): HTMLElement {
  const list = el('dl', 'stats');
  for (const stat of stats) {
    const current = stat.current ?? stat.value;
    const change = stat.value - current;
    const isChanged = Math.abs(change) > 0.005;
    const bar = el('div', 'stat-bar');
    const base = el('div', 'stat-base');
    base.style.width = percent(Math.min(current, stat.value));
    bar.append(base);
    if (isChanged) {
      const delta = el('div', `stat-delta ${change > 0 ? 'is-better' : 'is-worse'}`);
      delta.style.left = percent(Math.min(current, stat.value));
      delta.style.width = percent(Math.abs(change));
      bar.append(delta);
    }
    const sign = !isChanged ? '' : change > 0 ? '+' : '−';
    const steps = isChanged
      ? `${sign}${String(Math.max(1, Math.round(Math.abs(change) * 100)))}`
      : '';
    list.append(
      el('dt', 'stat-name', tId('stat', stat.id)),
      el(
        'dd',
        'stat-value',
        bar,
        el('span', `stat-change ${change > 0 ? 'is-better' : 'is-worse'}`, steps),
      ),
    );
  }
  return list;
}

/** Outlines seen from above, nose up. Later parts are drawn over earlier ones. */
const DIAGRAM: Readonly<Record<ShipPartId, string>> = {
  wingL: 'M46 58 L14 86 L8 104 L12 108 L46 96 Z',
  wingR: 'M74 58 L106 86 L112 104 L108 108 L74 96 Z',
  weapons: 'M24 62 h5 v34 h-5 Z M91 62 h5 v34 h-5 Z M57.5 2 h5 v14 h-5 Z',
  engineL: 'M38 66 L48 66 L49 104 L46 114 L39 114 L36 104 Z',
  engineR: 'M82 66 L72 66 L71 104 L74 114 L81 114 L84 104 Z',
  hull: 'M60 8 L67 26 L71 56 L70 92 L65 106 L55 106 L50 92 L49 56 L53 26 Z',
  canopy: 'M60 30 L64.5 42 L64 56 L60 66 L56 56 L55.5 42 Z',
};

/** Small plan of the ship with every part in the colour of its condition. */
export function shipDiagram(parts: Readonly<Record<ShipPartId, PartState>>): SVGSVGElement {
  return svg(
    'svg',
    { class: 'ship-diagram', viewBox: '0 0 120 118', 'aria-hidden': 'true' },
    ...(Object.keys(DIAGRAM) as ShipPartId[]).map((part) =>
      svg('path', {
        class: `diagram-part part-state-${String(parts[part])}`,
        d: DIAGRAM[part],
      }),
    ),
  );
}

/** Condition of the ship in words and colours, for screens without the hologram. */
export function partList(
  parts: Readonly<Record<ShipPartId, PartState>>,
  options: { onlyDamaged: boolean },
): HTMLElement {
  const list = el('ul', 'part-list');
  for (const part of SHIP_PARTS) {
    const state = parts[part];
    if (options.onlyDamaged && state === 0) continue;
    list.append(
      el(
        'li',
        `part-row part-state-${String(state)}`,
        el('span', 'part-mark'),
        el('span', 'part-name', tId('part', part)),
        el('span', 'part-condition', tId('partState', state)),
      ),
    );
  }
  return list;
}

/** A question before something that cannot be undone. It replaces the content of `slot`. */
export function confirmation(options: {
  question: string;
  confirm: string;
  onConfirm: () => void;
  onCancel: () => void;
}): HTMLElement {
  return el(
    'div',
    'confirmation',
    el('p', 'confirmation-text', options.question),
    el(
      'div',
      'button-row',
      button(options.confirm, {
        key: 'confirm',
        className: 'button button-warning',
        onClick: options.onConfirm,
      }),
      button(t('common.cancel'), {
        key: 'cancel',
        className: 'button',
        isFirst: true,
        onClick: options.onCancel,
      }),
    ),
  );
}

export function percent(value: number): string {
  return `${String(Math.round(Math.min(1, Math.max(0, value)) * 1000) / 10)}%`;
}
