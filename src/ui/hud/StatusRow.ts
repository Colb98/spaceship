import type { HudState, HudStatus } from '@/contracts/hud';

import { el } from '../dom';
import { hint } from '../hints';
import type { HintId } from '../hints';
import { onLanguageChange, tId } from '../i18n';

/** Keys that belong to a sign. */
const KEYS: Readonly<Record<string, HintId>> = { pulse: 'nextTarget' };

interface Chip {
  root: HTMLElement;
  text: HTMLElement;
  fill: HTMLElement;
  id: string;
  tone: string;
  level: number;
}

/** Signs about the situation of the ship: shade, fog, jammed radar. Few words, never a list. */
export class StatusRow {
  readonly root = el('div', 'status-row');
  private readonly chips: Chip[] = [];
  private readonly stopListening: () => void;

  constructor() {
    this.stopListening = onLanguageChange(() => {
      for (const chip of this.chips) chip.id = '';
    });
  }

  update(state: HudState): void {
    const statuses = state.statuses ?? [];
    statuses.forEach((status, index) => {
      this.show(this.chips[index] ?? this.addChip(), status);
    });
    for (let i = statuses.length; i < this.chips.length; i++) {
      const chip = this.chips[i];
      if (!chip || chip.id === '') continue;
      chip.id = '';
      chip.root.classList.remove('is-visible');
    }
  }

  dispose(): void {
    this.stopListening();
  }

  private addChip(): Chip {
    const text = el('span', 'status-text');
    const fill = el('i', 'status-fill');
    const root = el('div', 'status', fill, text);
    this.root.append(root);
    const chip: Chip = { root, text, fill, id: '', tone: '', level: -1 };
    this.chips.push(chip);
    return chip;
  }

  private show(chip: Chip, { id, tone, level }: HudStatus): void {
    if (chip.id !== id) {
      chip.id = id;
      const key = KEYS[id];
      chip.text.replaceChildren(...(key ? [hint(key), ' '] : []), tId('status', id));
      chip.root.classList.add('is-visible');
    }
    if (chip.tone !== tone) {
      chip.tone = tone;
      chip.root.dataset.tone = tone;
    }
    const share = level === null ? 0 : Math.round(level * 100) / 100;
    if (chip.level !== share) {
      chip.level = share;
      chip.fill.style.transform = `scaleX(${String(share)})`;
    }
  }
}
