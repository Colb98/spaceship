import type { HudState } from '@/contracts/hud';

import { el, LiveClass, LiveNumber, LiveText, restartAnimation } from '../dom';
import { LiveRichText } from '../hints';

/** What to do now, with its progress, and the bonus objective below. */
export class ObjectivePanel {
  readonly root = el('div', 'objective');
  private readonly titleNode = el('div', 'objective-title');
  private readonly detailNode = el('div', 'objective-detail');
  private readonly bonusNode = el('div', 'objective-bonus');
  private readonly bonusText = el('span', 'bonus-text');
  private readonly bar = el('div', 'objective-fill');
  private readonly title = new LiveRichText(this.titleNode);
  private readonly detail = new LiveRichText(this.detailNode);
  private readonly bonus = new LiveText(this.bonusText);
  private readonly isVisible = new LiveClass(this.root, 'is-visible');
  private readonly hasProgress = new LiveClass(this.root, 'has-progress');
  private readonly hasBonus = new LiveClass(this.root, 'has-bonus');
  private readonly isDone = new LiveClass(this.bonusNode, 'is-done');
  private readonly isFailed = new LiveClass(this.bonusNode, 'is-failed');
  private readonly setProgress = new LiveNumber((value) => {
    this.bar.style.transform = `scaleX(${value.toFixed(3)})`;
  });
  private lastTitle = '';

  constructor() {
    this.bonusNode.append(el('span', 'bonus-mark'), this.bonusText);
    this.root.append(
      el('span', 'objective-mark'),
      this.titleNode,
      this.detailNode,
      el('div', 'objective-track', this.bar),
      this.bonusNode,
    );
  }

  update(state: HudState): void {
    const { objective, bonusObjective: bonus } = state;
    this.isVisible.set(objective !== null);
    if (objective) {
      this.title.set(objective.title);
      this.detail.set(objective.detail);
      this.hasProgress.set(objective.progress !== null);
      if (objective.progress !== null) this.setProgress.set(objective.progress);
      if (objective.title !== this.lastTitle) {
        this.lastTitle = objective.title;
        restartAnimation(this.root, 'is-new');
      }
    }
    this.hasBonus.set(bonus !== null);
    if (bonus) {
      this.bonus.set(bonus.title);
      this.isDone.set(bonus.isDone);
      this.isFailed.set(bonus.isFailed);
    }
  }
}
