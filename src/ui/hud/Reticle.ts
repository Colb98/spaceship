import type { HudState } from '@/contracts/hud';

import { glyph } from '../art';
import { el, LiveClass, LiveNumber, LiveText, svg } from '../dom';
import { onLanguageChange, t } from '../i18n';

/** Speeds of the base hull, for states that do not carry their own scale. */
const BASE_MAX_SPEED = 150;
const BASE_BOOST_SPEED = 360;
const LOW_FUEL = 0.25;
const HOT = 0.7;
/** The lead point counts as covered when it is this close to the crosshair, in CSS pixels. */
const ON_TARGET_PIXELS = 15;

const GAUGE_RADIUS = 132;
const HEAT_RADIUS = 38;
/** Left gauge, degrees clockwise from the right. The upper piece fills only while boosting. */
const CRUISE_FROM = 142;
const CRUISE_TO = 194;
const BOOST_FROM = 197;
const BOOST_TO = 218;

/**
 * Crosshair and the thin gauges around it: speed and throttle on the left, fuel on the right,
 * heat close to the aim, and the dodge tick below.
 */
export class Reticle {
  readonly root: HTMLElement;
  private readonly cruise = arc('gauge-fill', GAUGE_RADIUS, CRUISE_FROM, CRUISE_TO);
  private readonly boost = arc('gauge-fill gauge-boost', GAUGE_RADIUS, BOOST_FROM, BOOST_TO);
  private readonly fuel = arc('gauge-fill gauge-fuel', GAUGE_RADIUS, 38, -38);
  private readonly heatLeft = arc('gauge-fill gauge-heat', HEAT_RADIUS, 97, 168);
  private readonly heatRight = arc('gauge-fill gauge-heat', HEAT_RADIUS, 83, 12);
  private readonly notch = svg('path', {
    class: 'gauge-notch',
    d: `M${String(GAUGE_RADIUS - 6)} 0 l-9 -5 v10 z`,
  });
  private readonly dodge = el('div', 'dodge-fill');
  private readonly lead = el('div', 'lead-point');

  private readonly setCruise = new LiveNumber(fillArc(this.cruise));
  private readonly setBoost = new LiveNumber(fillArc(this.boost));
  private readonly setFuel = new LiveNumber(fillArc(this.fuel), 0.002);
  private readonly setHeatLeft = new LiveNumber(fillArc(this.heatLeft));
  private readonly setHeatRight = new LiveNumber(fillArc(this.heatRight));
  private readonly setNotch = new LiveNumber((throttle) => {
    const angle = CRUISE_FROM + (CRUISE_TO - CRUISE_FROM) * throttle;
    this.notch.setAttribute('transform', `rotate(${angle.toFixed(2)})`);
  });
  private readonly setDodge = new LiveNumber((value) => {
    this.dodge.style.transform = `scaleX(${value.toFixed(3)})`;
  });

  private readonly speedText: LiveText;
  private readonly warning: LiveText;
  private readonly isBoosting: LiveClass;
  private readonly isLowFuel: LiveClass;
  private readonly isHot: LiveClass;
  private readonly isOverheated: LiveClass;
  private readonly isHeatIdle: LiveClass;
  private readonly isDodgeReady: LiveClass;
  private readonly hasLead: LiveClass;
  private readonly isOnTarget: LiveClass;
  private readonly stopListening: () => void;
  private texts = { overheated: '', lowFuel: '', noFuel: '' };

  constructor() {
    const dial = svg(
      'svg',
      { class: 'reticle-dial', viewBox: '-180 -180 360 360', 'aria-hidden': 'true' },
      // Dark strokes below keep the thin lines readable in front of a bright nebula.
      arc('gauge-shade', GAUGE_RADIUS, CRUISE_FROM, BOOST_TO),
      arc('gauge-shade', GAUGE_RADIUS, 38, -38),
      arc('gauge-track', GAUGE_RADIUS, CRUISE_FROM, CRUISE_TO),
      arc('gauge-track', GAUGE_RADIUS, BOOST_FROM, BOOST_TO),
      arc('gauge-track', GAUGE_RADIUS, 38, -38),
      svg('path', {
        class: 'gauge-tick',
        d: ray(GAUGE_RADIUS - 4, GAUGE_RADIUS + 5, 38 - 76 * LOW_FUEL),
      }),
      this.cruise,
      this.boost,
      this.fuel,
      svg(
        'g',
        { class: 'heat' },
        arc('gauge-shade', HEAT_RADIUS, 97, 168),
        arc('gauge-shade', HEAT_RADIUS, 83, 12),
        arc('gauge-track', HEAT_RADIUS, 97, 168),
        arc('gauge-track', HEAT_RADIUS, 83, 12),
        this.heatLeft,
        this.heatRight,
      ),
      this.notch,
      svg('path', { class: 'cross-shade', d: 'M-24 0 H-11 M11 0 H24 M0 11 V24 M0 -11 V-17' }),
      svg('path', { class: 'cross', d: 'M-24 0 H-11 M11 0 H24 M0 11 V24 M0 -11 V-17' }),
      svg('circle', { class: 'cross-dot', r: 1.7 }),
    );
    const speed = el('span', 'speed-value');
    const warning = el('div', 'reticle-warning');
    this.root = el(
      'div',
      'reticle',
      dial,
      el('div', 'speed', speed, el('span', 'speed-unit', 'm/s')),
      el('div', 'fuel-mark', glyph('fuel')),
      el('div', 'dodge', this.dodge),
      warning,
    );
    this.speedText = new LiveText(speed);
    this.warning = new LiveText(warning);
    this.isBoosting = new LiveClass(this.root, 'is-boosting');
    this.isLowFuel = new LiveClass(this.root, 'is-low-fuel');
    this.isHot = new LiveClass(this.root, 'is-hot');
    this.isOverheated = new LiveClass(this.root, 'is-overheated');
    this.isHeatIdle = new LiveClass(this.root, 'is-heat-idle');
    this.isDodgeReady = new LiveClass(this.root, 'is-dodge-ready');
    this.hasLead = new LiveClass(this.lead, 'is-visible');
    this.isOnTarget = new LiveClass(this.lead, 'is-on-target');
    this.readTexts();
    this.stopListening = onLanguageChange(() => {
      this.readTexts();
    });
  }

  /** The lead marker lives outside the reticle because it moves over the whole screen. */
  get leadElement(): HTMLElement {
    return this.lead;
  }

  update(state: HudState, width: number, height: number): void {
    const maxSpeed = state.maxSpeed ?? BASE_MAX_SPEED;
    const boostSpeed = state.boostSpeed ?? BASE_BOOST_SPEED;
    this.setCruise.set(clamp01(state.speed / maxSpeed));
    this.setBoost.set(clamp01((state.speed - maxSpeed) / Math.max(1, boostSpeed - maxSpeed)));
    this.setNotch.set(clamp01(state.throttle));
    this.setFuel.set(clamp01(state.fuel));
    this.setHeatLeft.set(clamp01(state.heat));
    this.setHeatRight.set(clamp01(state.heat));
    this.setDodge.set(clamp01(state.dodgeReadiness));
    this.speedText.set(String(Math.round(state.speed)));

    this.isBoosting.set(state.isBoosting);
    this.isLowFuel.set(state.fuel < LOW_FUEL);
    this.isHot.set(state.heat > HOT);
    this.isOverheated.set(state.isOverheated);
    this.isHeatIdle.set(state.heat < 0.02 && !state.isOverheated);
    this.isDodgeReady.set(state.dodgeReadiness >= 1);
    this.warning.set(
      state.isOverheated
        ? this.texts.overheated
        : state.fuel <= 0
          ? this.texts.noFuel
          : state.fuel < LOW_FUEL
            ? this.texts.lowFuel
            : '',
    );

    const lead = state.leadPoint;
    this.hasLead.set(lead !== null);
    if (lead) {
      this.lead.style.transform = `translate3d(${lead.x.toFixed(1)}px,${lead.y.toFixed(1)}px,0)`;
      const distance = Math.hypot(lead.x - width / 2, lead.y - height / 2);
      this.isOnTarget.set(distance < ON_TARGET_PIXELS);
    }
  }

  dispose(): void {
    this.stopListening();
    this.root.remove();
    this.lead.remove();
  }

  private readTexts(): void {
    this.texts = {
      overheated: t('hud.overheated'),
      lowFuel: t('hud.lowFuel'),
      noFuel: t('hud.noFuel'),
    };
  }
}

/** Arc between two angles in degrees, 0 right, clockwise, drawn from the first to the second. */
function arc(className: string, radius: number, from: number, to: number): SVGPathElement {
  const [x0, y0] = polar(radius, from);
  const [x1, y1] = polar(radius, to);
  const sweep = to > from ? 1 : 0;
  return svg('path', {
    class: className,
    d: `M${x0} ${y0} A${String(radius)} ${String(radius)} 0 0 ${String(sweep)} ${x1} ${y1}`,
    pathLength: 1,
  });
}

function ray(from: number, to: number, angle: number): string {
  return `M${polar(from, angle).join(' ')} L${polar(to, angle).join(' ')}`;
}

function polar(radius: number, degrees: number): [string, string] {
  const angle = (degrees * Math.PI) / 180;
  return [(Math.cos(angle) * radius).toFixed(2), (Math.sin(angle) * radius).toFixed(2)];
}

function fillArc(path: SVGPathElement): (value: number) => void {
  return (value) => {
    path.style.strokeDashoffset = (1 - value).toFixed(4);
    // A zero-length dash would still draw a dot at the start.
    // Not `visible`: that would show the gauge while the whole HUD is hidden.
    path.style.visibility = value < 0.004 ? 'hidden' : '';
  };
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
