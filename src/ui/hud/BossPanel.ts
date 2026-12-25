import type { HudState } from '@/contracts/hud';

import { el, LiveClass, LiveText } from '../dom';
import { formatTime } from '../i18n';
import { ZoneRow } from './ZoneRow';

/** Seconds left at which the clock starts to press. */
const HURRY_SECONDS = 30;

/** Name, phase and named parts of the boss, and the mission clock, at the top centre. */
export class BossPanel {
  readonly root = el('div', 'hud-top');
  private readonly boss = el('div', 'boss');
  private readonly nameNode = el('div', 'boss-name');
  private readonly name = new LiveText(this.nameNode);
  private readonly phases = el('div', 'boss-phases');
  private readonly zones = new ZoneRow('boss-zones');
  private readonly clockNode = el('div', 'clock');
  private readonly clock = new LiveText(this.clockNode);
  private readonly hasBoss = new LiveClass(this.boss, 'is-visible');
  private readonly hasClock = new LiveClass(this.clockNode, 'is-visible');
  private readonly isHurry = new LiveClass(this.clockNode, 'is-hurry');
  private phase = '';

  constructor() {
    this.boss.append(el('div', 'boss-head', this.nameNode, this.phases), this.zones.root);
    this.root.append(this.boss, this.clockNode);
  }

  update(state: HudState): void {
    const { boss, countdown } = state;
    this.hasBoss.set(boss !== null);
    if (boss) {
      this.name.set(boss.name);
      this.zones.update(boss.zones, true);
      this.updatePhases(boss.phase, boss.phases);
    }
    this.hasClock.set(countdown !== null);
    if (countdown !== null) {
      this.clock.set(formatTime(countdown));
      this.isHurry.set(countdown <= HURRY_SECONDS);
    }
  }

  private updatePhases(phase: number, phases: number): void {
    const key = `${String(phase)}/${String(phases)}`;
    if (key === this.phase) return;
    this.phase = key;
    this.phases.replaceChildren(
      ...Array.from({ length: phases }, (_, i) =>
        el('span', `boss-phase ${i + 1 < phase ? 'is-past' : i + 1 === phase ? 'is-now' : ''}`),
      ),
    );
  }
}
