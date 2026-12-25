import { SHIP_PARTS } from '@/contracts/parts';
import type { ShipPartId, PartState } from '@/contracts/parts';
import type { HudState } from '@/contracts/hud';

import { el, LiveClass } from '../dom';
import { t, tId } from '../i18n';

const NOTE_SECONDS = 3.2;
const MAX_NOTES = 2;

interface Note {
  root: HTMLElement;
  left: number;
}

/**
 * Place of the ship hologram at the bottom left. The hologram itself is drawn by the engine
 * behind this element; here are only the short notes that name a part when it changes.
 */
export class ConditionPanel {
  readonly root = el('div', 'condition');
  /** The hologram is drawn over exactly this rectangle. */
  readonly window = el('div', 'condition-window');
  private readonly noteList = el('div', 'condition-notes');
  private readonly notes: Note[] = [];
  private readonly previous = new Map<ShipPartId, PartState>();
  private readonly isShieldDown = new LiveClass(this.root, 'is-shield-down');
  private hadShield = true;

  constructor() {
    this.root.append(this.window, this.noteList);
  }

  update(state: HudState, dt: number): void {
    for (const part of SHIP_PARTS) {
      const now = state.parts[part];
      const before = this.previous.get(part);
      this.previous.set(part, now);
      if (before === undefined || before === now) continue;
      const kind = now < before ? 'is-repaired' : `part-state-${String(now)}`;
      this.addNote(`${tId('part', part)}: ${tId('partState', now).toLowerCase()}`, kind);
    }
    const hasShield = state.shield > 0;
    this.isShieldDown.set(!hasShield);
    if (this.hadShield && !hasShield) this.addNote(t('hud.shieldDown'), 'part-state-1');
    this.hadShield = hasShield;

    for (let i = this.notes.length - 1; i >= 0; i--) {
      const note = this.notes[i];
      if (!note) continue;
      note.left -= dt;
      if (note.left <= 0) this.removeNote(i);
    }
  }

  private addNote(text: string, kind: string): void {
    const root = el('div', `condition-note ${kind}`, text);
    this.noteList.append(root);
    this.notes.push({ root, left: NOTE_SECONDS });
    while (this.notes.length > MAX_NOTES) this.removeNote(0);
  }

  private removeNote(index: number): void {
    this.notes[index]?.root.remove();
    this.notes.splice(index, 1);
  }
}
