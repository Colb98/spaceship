import { PartState } from '@/contracts/parts';
import type { HudState } from '@/contracts/hud';

import { PICTURES } from '../art';
import { el, LiveClass, restartAnimation } from '../dom';

/**
 * What damage does to the display itself. A cracked canopy makes the HUD glitch now and then,
 * a broken one leaves cracks at the edges of the view; a critical hull pulses at the edges.
 */
export class Interference {
  readonly glass = el('div', 'glass');
  readonly alarm = el('div', 'alarm');
  /** Turned off by the setting that reduces flashes. */
  isFlickerAllowed = true;
  private readonly isCritical: LiveClass;
  private readonly isBroken: LiveClass;
  private readonly isAlarmed = new LiveClass(this.alarm, 'is-on');
  private nextBurst = 1;

  /** `frame` is the part of the HUD that shakes and tears. */
  constructor(private readonly frame: HTMLElement) {
    const image = el('img', 'glass-cracks');
    image.src = PICTURES.cracks;
    image.alt = '';
    this.glass.append(image);
    this.isCritical = new LiveClass(this.glass, 'is-critical');
    this.isBroken = new LiveClass(this.glass, 'is-broken');
  }

  update(state: HudState, dt: number): void {
    const canopy = state.parts.canopy;
    this.isCritical.set(canopy === PartState.Critical);
    this.isBroken.set(canopy === PartState.Broken);
    this.isAlarmed.set(state.parts.hull === PartState.Critical);
    if (canopy < PartState.Critical || !this.isFlickerAllowed) return;
    this.nextBurst -= dt;
    if (this.nextBurst > 0) return;
    // Short bursts at uneven times read as a fault; a steady flicker would only be tiring.
    this.nextBurst = Math.random() < 0.35 ? 0.35 : 1.4 + Math.random() * 3.2;
    this.frame.style.setProperty('--tear', `${String(Math.round(15 + Math.random() * 70))}%`);
    this.frame.style.setProperty('--slip', `${(Math.random() * 2 - 1).toFixed(2)}rem`);
    restartAnimation(this.frame, 'is-glitching');
  }
}
