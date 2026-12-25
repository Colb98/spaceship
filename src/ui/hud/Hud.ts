import { PartState } from '@/contracts/parts';
import type { HudState } from '@/contracts/hud';

import { glyph } from '../art';
import { el, LiveClass, LiveText } from '../dom';
import { hint, LiveRichText } from '../hints';
import type { HintId } from '../hints';
import { formatNumber, onLanguageChange, tId } from '../i18n';
import { DANGER_COLOURS } from '../viewModels';
import type { GameSettings } from '../viewModels';
import { AimLayer } from './AimLayer';
import { BossPanel } from './BossPanel';
import { ConditionPanel } from './ConditionPanel';
import { Interference } from './Interference';
import { KeyList } from './KeyList';
import { MarkerLayer } from './MarkerLayer';
import { MessagePanel } from './MessagePanel';
import { ObjectivePanel } from './ObjectivePanel';
import { Radar } from './Radar';
import { Reticle } from './Reticle';
import { StatusRow } from './StatusRow';
import { WeaponPanel } from './WeaponPanel';

/** Action behind each prompt, `HudState.prompt`. */
const PROMPT_ACTIONS: Readonly<Record<string, HintId>> = {
  dock: 'interact',
  undock: 'interact',
  interact: 'interact',
  salvage: 'interact',
  warp: 'interact',
  repairKit: 'repairKit',
};

/** Where the ship hologram has to be drawn, in CSS pixels from the top left of the window. */
export interface HologramRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The whole in-flight interface. Call `update` once per frame with the state object of the
 * game; elements are written only where something changed.
 */
export class Hud {
  readonly root = el('div', 'hud');
  /** Changes when the window does. Give it to the `ShipHologram`. */
  readonly hologramRect: HologramRect = { x: 0, y: 0, width: 0, height: 0 };
  /** Called after each change of `hologramRect`. */
  onLayout: (() => void) | null = null;

  private readonly frame = el('div', 'hud-frame');
  private readonly reticle = new Reticle();
  private readonly markers = new MarkerLayer();
  private readonly aim = new AimLayer();
  private readonly radar = new Radar();
  private readonly objective = new ObjectivePanel();
  private readonly boss = new BossPanel();
  private readonly message = new MessagePanel();
  private readonly weapons = new WeaponPanel();
  private readonly keys = new KeyList();
  private readonly condition = new ConditionPanel();
  private readonly interference = new Interference(this.frame);

  private readonly promptText = el('span', 'prompt-text');
  private readonly promptKey = el('span', 'prompt-key');
  private readonly prompt = el('div', 'prompt', this.promptKey, this.promptText);
  private readonly hasPrompt = new LiveClass(this.prompt, 'is-visible');
  private readonly lessonNode = el('div', 'lesson-text');
  private readonly lesson = el('div', 'lesson', this.lessonNode);
  private readonly lessonText = new LiveRichText(this.lessonNode);
  private readonly hasLesson = new LiveClass(this.lesson, 'is-visible');
  private readonly isLookingBack = new LiveClass(this.root, 'is-looking-back');
  private readonly status = new StatusRow();
  private readonly scrapNode = el('span', 'amount-value');
  private readonly coresNode = el('span', 'amount-value');
  private readonly scrap = new LiveText(this.scrapNode);
  private readonly cores = new LiveText(this.coresNode);
  private readonly isBlind = new LiveClass(this.root, 'is-blind');
  private readonly cleanup = new AbortController();
  private readonly stopListening: () => void;
  private lastPrompt: string | null = null;
  private lastScrap = -1;
  private lastCores = -1;
  private width = 0;
  private height = 0;

  constructor(overlay: HTMLElement) {
    this.frame.append(
      this.markers.root,
      this.aim.root,
      this.reticle.leadElement,
      this.reticle.root,
      this.boss.root,
      this.objective.root,
      el(
        'div',
        'hud-wallet',
        el('span', 'amount amount-scrap', glyph('scrap'), this.scrapNode),
        el('span', 'amount amount-core', glyph('core'), this.coresNode),
      ),
      this.message.root,
      this.condition.root,
      this.radar.root,
      this.keys.root,
      this.weapons.root,
      this.prompt,
      this.lesson,
      this.status.root,
    );
    this.markers.keys = this.keys.box;
    this.root.append(this.interference.alarm, this.interference.glass, this.frame);
    overlay.append(this.root);
    window.addEventListener(
      'resize',
      () => {
        this.measure();
      },
      { signal: this.cleanup.signal },
    );
    this.stopListening = onLanguageChange(() => {
      this.lastPrompt = null;
      this.lastScrap = -1;
      this.lastCores = -1;
    });
    this.measure();
    // The font changes the size of nothing that is measured, but late styles do.
    requestAnimationFrame(() => {
      this.measure();
    });
  }

  /** Follows the settings that concern the HUD. */
  applySettings(settings: Pick<GameSettings, 'flashReduction' | 'dangerColour'>): void {
    this.interference.isFlickerAllowed = !settings.flashReduction;
    this.root.classList.toggle('is-calm', settings.flashReduction);
    this.root.style.setProperty('--danger', DANGER_COLOURS[settings.dangerColour]);
  }

  setVisible(isVisible: boolean): void {
    this.root.classList.toggle('is-off', !isVisible);
  }

  update(state: HudState, dt: number): void {
    const isBlind = state.parts.canopy === PartState.Broken;
    this.isBlind.set(isBlind);
    this.reticle.update(state);
    this.markers.update(state, this.width, this.height);
    this.aim.update(state, this.width);
    if (!isBlind) this.radar.update(state);
    this.objective.update(state);
    this.boss.update(state);
    this.message.update(state);
    this.weapons.update(state);
    this.keys.update(state, dt);
    this.status.update(state);
    this.condition.update(state, dt);
    this.interference.update(state, dt);

    if (state.scrap !== this.lastScrap) {
      this.lastScrap = state.scrap;
      this.scrap.set(formatNumber(state.scrap));
    }
    if (state.cores !== this.lastCores) {
      this.lastCores = state.cores;
      this.cores.set(formatNumber(state.cores));
    }
    // The words stay while the line fades out.
    if (state.hint) this.lessonText.set(state.hint);
    this.hasLesson.set(Boolean(state.hint));
    this.isLookingBack.set(state.isLookingBack ?? false);
    this.hasPrompt.set(state.prompt !== null);
    if (state.prompt !== null && state.prompt !== this.lastPrompt) {
      this.promptText.textContent = tId('prompt', state.prompt);
      const action = PROMPT_ACTIONS[state.prompt];
      this.promptKey.replaceChildren(...(action ? [hint(action)] : []));
    }
    this.lastPrompt = state.prompt;
  }

  dispose(): void {
    this.status.dispose();
    this.cleanup.abort();
    this.stopListening();
    this.reticle.dispose();
    this.markers.dispose();
    this.message.dispose();
    this.weapons.dispose();
    this.keys.dispose();
    this.root.remove();
  }

  private measure(): void {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.radar.measure();
    this.keys.measure();
    const box = this.condition.window.getBoundingClientRect();
    this.hologramRect.x = box.left;
    this.hologramRect.y = box.top;
    this.hologramRect.width = box.width;
    this.hologramRect.height = box.height;
    this.onLayout?.();
  }
}
