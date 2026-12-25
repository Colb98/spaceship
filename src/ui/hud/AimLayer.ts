import type { HudState } from '@/contracts/hud';

import { el, LiveClass, LiveNumber, LiveText, svg } from '../dom';

const SHIELD = 'M0 -11 L9 -8 V1 C9 6 5 10 0 12 C-5 10 -9 6 -9 1 V-8 Z';
const LOCK = 'M-3.6 -0.6 H3.6 V4.6 H-3.6 Z M-2.2 -0.6 V-2.6 A2.2 2.2 0 0 1 2.2 -2.6 V-0.6';
const TICKS = 'M-15 -15 L-8 -8 M15 -15 L8 -8 M-15 15 L-8 8 M15 15 L8 8';

/** Answers to a shot: four ticks snap in when it counted, a shut shield when it did not. */
const HIT: Keyframe[] = [
  { opacity: 1, transform: 'scale(1.35)' },
  { opacity: 1, transform: 'scale(1)', offset: 0.35 },
  { opacity: 0, transform: 'scale(1)' },
];
const WASTED: Keyframe[] = [
  { opacity: 1, transform: 'scale(1.25)' },
  { opacity: 1, transform: 'scale(1)', offset: 0.25 },
  { opacity: 1, transform: 'scale(1)', offset: 0.6 },
  { opacity: 0, transform: 'scale(0.96)' },
];
const HIT_MS = 190;
const WASTED_MS = 620;
/** Pixels between the ring in space and the name beside it. */
const NAME_GAP = 12;

/**
 * What the crosshair is on: the name of the part to shoot, why a covered one cannot be hurt yet,
 * and whether the shots do anything at all.
 */
export class AimLayer {
  readonly root = el('div', 'aim');
  private readonly nameNode = el('div', 'aim-name');
  private readonly name = new LiveText(this.nameNode);
  private readonly hasName = new LiveClass(this.nameNode, 'is-visible');
  private readonly isFlipped = new LiveClass(this.nameNode, 'is-flipped');

  private readonly coverLabel = el('span', 'aim-cover-name');
  private readonly coverReason = el('span', 'aim-cover-reason');
  private readonly cover = el(
    'div',
    'aim-cover',
    shutShield('aim-cover-sign'),
    el('div', 'aim-cover-text', this.coverLabel, this.coverReason),
  );
  private readonly label = new LiveText(this.coverLabel);
  private readonly reason = new LiveText(this.coverReason);
  private readonly setCover = new LiveNumber((strength) => {
    this.cover.style.opacity = strength.toFixed(2);
  }, 0.02);

  private readonly ticks = svg(
    'svg',
    { class: 'aim-hit', viewBox: '-20 -20 40 40', 'aria-hidden': 'true' },
    svg('path', { class: 'aim-hit-shade', d: TICKS }),
    svg('path', { class: 'aim-hit-line', d: TICKS }),
  );
  private readonly wasted = shutShield('aim-wasted');
  private hits = 0;
  private misses = 0;

  constructor() {
    this.root.append(this.nameNode, this.cover, this.ticks, this.wasted);
  }

  update(state: HudState, width: number): void {
    const { aim = null, cover = null, hits = 0, wasted = 0 } = state;
    this.hasName.set(aim !== null);
    if (aim) {
      this.name.set(aim.label);
      const gap = aim.radius + NAME_GAP;
      // At the right edge the name would leave the picture: it changes sides.
      const isFlipped = aim.isLeft || aim.x + gap > width * 0.86;
      const x = isFlipped ? aim.x - gap : aim.x + gap;
      this.isFlipped.set(isFlipped);
      const shift = isFlipped ? '-100%' : '0';
      this.nameNode.style.transform = `translate3d(${x.toFixed(1)}px,${aim.y.toFixed(1)}px,0) translate(${shift},-50%)`;
    }
    this.setCover.set(cover?.strength ?? 0);
    if (cover) {
      this.label.set(cover.label);
      this.reason.set(cover.reason);
      this.cover.style.transform = `translate3d(${cover.x.toFixed(1)}px,${cover.y.toFixed(1)}px,0)`;
    }
    if (hits > this.hits) this.ticks.animate(HIT, HIT_MS);
    if (wasted > this.misses) {
      // Where the part itself says that it is shut, one sign is enough.
      const sign = cover ? this.cover.firstElementChild : this.wasted;
      sign?.animate(cover ? SHAKE : WASTED, cover ? HIT_MS : WASTED_MS);
    }
    this.hits = hits;
    this.misses = wasted;
  }
}

const SHAKE: Keyframe[] = [{ transform: 'scale(1.3)' }, { transform: 'scale(1)' }];

function shutShield(className: string): SVGSVGElement {
  return svg(
    'svg',
    { class: `shut-shield ${className}`, viewBox: '-14 -14 28 28', 'aria-hidden': 'true' },
    svg('path', { class: 'shut-shield-plate', d: SHIELD }),
    svg('path', { class: 'shut-shield-lock', d: LOCK }),
  );
}
