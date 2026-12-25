import type { HudZone } from '@/contracts/hud';

import { el, LiveClass, LiveText, restartAnimation } from '../dom';

/**
 * Condition of a target as one segment per named part, coloured by state. There is no
 * percentage anywhere: a segment only changes when a part drops to its next state.
 */
export class ZoneRow {
  readonly root: HTMLElement;
  private readonly cells: ZoneCell[] = [];

  constructor(className: string) {
    this.root = el('div', `zones ${className}`);
  }

  update(zones: readonly HudZone[], hasLabels: boolean): void {
    while (this.cells.length < zones.length) {
      const cell = new ZoneCell();
      this.cells.push(cell);
      this.root.append(cell.root);
    }
    for (const [index, cell] of this.cells.entries()) cell.update(zones[index], hasLabels);
  }
}

class ZoneCell {
  readonly root = el('div', 'zone');
  private readonly bar = el('span', 'zone-bar');
  private readonly labelNode = el('span', 'zone-label');
  private readonly label = new LiveText(this.labelNode);
  private readonly isExposed = new LiveClass(this.root, 'is-exposed');
  private readonly isShut = new LiveClass(this.root, 'is-shut');
  private readonly isAimed = new LiveClass(this.root, 'is-aimed');
  private readonly isHidden = new LiveClass(this.root, 'is-hidden');
  private id = '';
  private state = -1;

  constructor() {
    this.root.append(this.bar, this.labelNode);
  }

  update(zone: HudZone | undefined, hasLabel: boolean): void {
    this.isHidden.set(!zone);
    if (!zone) {
      this.id = '';
      return;
    }
    this.label.set(hasLabel ? zone.label : '');
    this.isExposed.set(zone.isExposed && zone.state !== 3);
    this.isShut.set(zone.isShut ?? false);
    this.isAimed.set(zone.isAimed ?? false);
    if (zone.state === this.state && zone.id === this.id) return;
    const isWorse = zone.id === this.id && zone.state > this.state;
    this.root.classList.remove(`zone-state-${String(this.state)}`);
    this.root.classList.add(`zone-state-${String(zone.state)}`);
    this.state = zone.state;
    this.id = zone.id;
    if (isWorse) restartAnimation(this.root, 'is-hit');
  }
}
