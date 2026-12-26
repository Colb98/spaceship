import type { HudJob, HudState } from '@/contracts/hud';

import { el, LiveClass, LiveNumber, LiveText, restartAnimation, svg } from '../dom';
import { LiveRichText } from '../hints';

/** The signs of the marks in space, small. */
const JOB_SIGNS: Readonly<Record<HudJob['cue'], string>> = {
  fly: 'M0 -8 L8 0 L0 8 L-8 0 Z',
  shoot:
    'M-3 -8.5 A9 9 0 0 0 -3 8.5 M-3 -8.5 L-2 -5.5 M-3 8.5 L-2 5.5 M3 -8.5 A9 9 0 0 1 3 8.5 M3 -8.5 L2 -5.5 M3 8.5 L2 5.5 M-1.3 0 H1.3',
  wait: 'M0 -9 A9 9 0 1 1 -0.01 -9 M0 -5 V0.6 L3.6 3',
};
const DONE_SIGN = 'M-8 0.5 L-2.5 6 L8 -6';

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
  private readonly jobList = el('div', 'objective-jobs');
  private lastJobs = '';

  constructor() {
    this.bonusNode.append(el('span', 'bonus-mark'), this.bonusText);
    this.root.append(
      el('span', 'objective-mark'),
      this.titleNode,
      this.detailNode,
      this.jobList,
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
      this.showJobs(objective.jobs ?? []);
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

  /** Jobs change a few times in a mission, so they are simply built anew. */
  private showJobs(jobs: readonly HudJob[]): void {
    const key = jobs.map(
      ({ cue, text, count, isDone }) => `${cue}${text}${count}${String(isDone)}`,
    );
    const joined = key.join('|');
    if (joined === this.lastJobs) return;
    this.lastJobs = joined;
    this.jobList.replaceChildren(
      ...jobs.map(({ cue, text, count, isDone }) => {
        const sign = svg(
          'svg',
          { class: 'job-sign', viewBox: '-11 -11 22 22', 'aria-hidden': 'true' },
          svg('path', { d: isDone ? DONE_SIGN : JOB_SIGNS[cue] }),
        );
        const line = el('div', `job job-${cue}`, sign, el('span', '', text));
        line.append(el('span', 'job-count', count));
        line.classList.toggle('is-done', isDone);
        return line;
      }),
    );
  }
}
