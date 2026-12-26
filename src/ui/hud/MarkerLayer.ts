import type { HudMarker, HudState, HudZone } from '@/contracts/hud';

import { el, LiveClass, LiveNumber, LiveText, svg } from '../dom';
import { onLanguageChange, t } from '../i18n';
import type { KeyListBox } from './KeyList';
import { ZoneRow } from './ZoneRow';

type Kind = HudMarker['kind'];

const SHAPES: Readonly<Record<Kind, string>> = {
  enemy: 'M-7 -5 L0 2 L7 -5',
  elite: 'M-8 -9 L0 -1 L8 -9 M-8 -3 L0 5 L8 -3',
  boss: 'M-13 -9 L-6 5 L0 -4 L6 5 L13 -9',
  objective: 'M0 -9 L9 0 L0 9 L-9 0 Z',
  // The brackets around the parts of a boss, small, and a point to aim at.
  target:
    'M-11.1 -4.8 A12 12 0 0 1 -1.4 -11.9 L-1.1 -9.2 M-11.1 -4.8 L-8.6 -3.7 M1.4 -11.9 A12 12 0 0 1 11.1 4.6 L8.6 3.6 M9.7 7 A12 12 0 0 1 -9.7 7 L-7.5 5.4 M-1.4 0 H1.4 M0 -1.4 V1.4',
  // A lamp: a circle with rays.
  lightGoal:
    'M-4.6 0 A4.6 4.6 0 1 0 4.6 0 A4.6 4.6 0 1 0 -4.6 0 M0 -8 V-12.5 M0 8 V12.5 M-8 0 H-12.5 M8 0 H12.5 M5.7 -5.7 L8.8 -8.8 M5.7 5.7 L8.8 8.8 M-5.7 -5.7 L-8.8 -8.8 M-5.7 5.7 L-8.8 8.8',
  // A roof with room under it.
  cover: 'M-12 1 A12 12 0 0 1 12 1 L7.5 1 M-12 1 L-7.5 1 M0 -4.5 V8 M-4 4.4 L0 8.4 L4 4.4',
  station: 'M0 -11 L9.5 -5.5 V5.5 L0 11 L-9.5 5.5 V-5.5 Z',
  pickup: 'M0 -5 L5 0 L0 5 L-5 0 Z',
  ally: 'M0 -7 L6 5 L0 2 L-6 5 Z',
  danger: '',
};

const EDGE_ARROW = 'M1 -8 L13 0 L1 8 L4 0 Z';
const DANGER_ARROW = 'M2 -10 L12 0 L2 10';

/** Parts of the screen, from the centre, on which the edge arrows sit. */
const EDGE_X = 0.4;
const EDGE_Y = 0.32;
/** Part of the height below which the words of a mark stand above it, or they would be cut off. */
const LOW = 0.93;
/** Danger arrows stay close to the crosshair, where the pilot is looking, and so does the way out. */
const DANGER_RADIUS = 0.33;
const COVER_RADIUS = 0.27;
/** Kinds with words of their own. */
const NAMED: ReadonlySet<Kind> = new Set(['objective', 'target', 'lightGoal', 'cover', 'station']);
/** These are named even at the edge: an arrow alone does not say what waits there. */
const NAMED_AT_EDGE: ReadonlySet<Kind> = new Set(['target', 'cover']);
/** Room that the words of a mark take up, in rem: a line, and the width of a letter. */
const WORDS = { line: 1.15, letter: 0.5, gap: 1.05, beside: 0.45, distance: 2 } as const;

/** Room that a radio call takes up at the left, see `.message`: in rem, top as a share. */
const RADIO = { right: 29.5, top: 0.41, height: 8, soft: 3 } as const;
/** Share of the way that arrows move aside per frame once somebody speaks. */
const MAKE_WAY = 0.16;

/** Rem between the middle of an arrow, with the distance below it, and the list of keys. */
const KEYS_GAP = 2.6;

/** Heights between which something stands at an edge, with a soft margin, in pixels. */
interface Band {
  top: number;
  bottom: number;
  soft: number;
}

/** Pixels at the left that arrows keep clear of the text of a radio call. */
interface RadioBox extends Band {
  right: number;
}

/** Pixels at the right that belong to the list of keys. */
interface KeysBox extends Band {
  left: number;
}

/** Pixels that words may reach over the line at which arrows stop beside a radio call and the keys. */
const BESIDE = { radio: 34, keys: 34 } as const;
/** Marks with the same words this close to each other share them, rem. */
const SAME_PLACE = { width: 10.5, height: 7 } as const;

/** Where the words of a mark stand, in pixels. */
interface Box {
  words: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Below the sign, above it, or not at all. */
type Side = 'below' | 'above' | 'none';

/** Marks on things in space, and arrows at the edge for those out of view. */
export class MarkerLayer {
  readonly root = el('div', 'markers');
  /** Place of the list of keys at the right edge. */
  keys: KeyListBox = { left: Infinity, top: 0, bottom: 0 };
  private readonly active = new Map<number, Marker>();
  private readonly free: Marker[] = [];
  private readonly target = new TargetCard();
  private readonly radio: RadioBox = { right: 0, top: 0, bottom: 0, soft: 1 };
  private readonly aside: KeysBox = { left: Infinity, top: 0, bottom: 0, soft: 1 };
  private room = 0;
  private rem = 16;
  /** Used again in every frame. */
  private readonly named: Marker[] = [];
  private readonly taken: Box[] = [];
  private lastHeight = 0;
  private frame = 0;

  update(state: HudState, width: number, height: number): void {
    this.frame++;
    this.makeRoom(state.message !== null, height);
    this.taken.length = 0;
    let targeted: Marker | null = null;
    for (const data of state.markers) {
      // A heavy attack in view has its own warning in space.
      if (data.kind === 'danger' && data.isOnScreen) continue;
      // Nobody turns the ship around for these; the radar shows them.
      if (!data.isOnScreen && (data.kind === 'pickup' || data.kind === 'ally')) continue;
      let marker = this.active.get(data.id);
      if (!marker) {
        marker = this.free.pop() ?? new Marker();
        this.active.set(data.id, marker);
        this.root.append(marker.root);
      }
      marker.lastFrame = this.frame;
      marker.update(data, width, height, this.radio, this.aside);
      if (data.isTargeted && data.isOnScreen) {
        targeted = marker;
        this.target.update(state, data.x > width * 0.72);
      }
    }
    for (const [id, marker] of this.active) {
      if (marker.lastFrame === this.frame) continue;
      this.active.delete(id);
      this.free.push(marker);
      marker.root.remove();
    }
    this.target.attachTo(targeted?.root ?? null);
    this.spread();
  }

  /** Words never lie on each other: the nearest mark keeps its own, others move up or fall silent. */
  private spread(): void {
    const { named, taken, rem } = this;
    named.length = 0;
    for (const marker of this.active.values()) if (marker.hasWords) named.push(marker);
    named.sort((a, b) => a.rank - b.rank);
    for (const marker of named) marker.place(taken, rem);
  }

  dispose(): void {
    this.target.dispose();
    this.root.remove();
  }

  /** Arrows slide aside while somebody speaks, or distances would stand in the words. */
  private makeRoom(isTalking: boolean, height: number): void {
    if (height !== this.lastHeight) {
      this.lastHeight = height;
      this.rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    }
    this.room += ((isTalking ? 1 : 0) - this.room) * MAKE_WAY;
    const { radio, aside, keys, rem } = this;
    radio.right = RADIO.right * rem * this.room;
    radio.top = RADIO.top * height;
    radio.bottom = radio.top + RADIO.height * rem;
    radio.soft = RADIO.soft * rem;
    aside.left = keys.left - KEYS_GAP * rem;
    aside.top = keys.top - rem;
    aside.bottom = keys.bottom;
    aside.soft = radio.soft;
  }
}

class Marker {
  readonly root = el('div', 'marker');
  lastFrame = 0;
  private kind: Kind | null = null;
  private readonly shape = svg('path', { class: 'marker-line' });
  private readonly shade = svg('path', { class: 'marker-shade' });
  private readonly arrow = el('div', 'marker-arrow');
  private readonly arrowLine = svg('path', { class: 'arrow-line' });
  private readonly arrowShade = svg('path', { class: 'arrow-shade' });
  private readonly labelNode = el('span', 'marker-label');
  private readonly distanceNode = el('span', 'marker-distance');
  private readonly textNode = el('div', 'marker-text', this.labelNode, this.distanceNode);
  /** Keeps long words in the picture: they slide along under their sign. */
  private readonly setShift = new LiveNumber((pixels) => {
    this.shift = pixels;
    this.textNode.style.transform = `translateX(${pixels.toFixed(0)}px)`;
  }, 1);
  private shift = 0;
  private readonly label = new LiveText(this.labelNode);
  private readonly distance = new LiveText(this.distanceNode);
  private readonly isEdge = new LiveClass(this.root, 'is-edge');
  private readonly isTargeted = new LiveClass(this.root, 'is-targeted');
  private readonly isLow = new LiveClass(this.root, 'is-low');
  private readonly isLarge = new LiveClass(this.root, 'is-large');
  private readonly isFramed = new LiveClass(this.root, 'is-framed');
  private readonly isMute = new LiveClass(this.root, 'is-mute');
  /** Who keeps the words when two of them meet: the smallest number. */
  rank = 0;
  hasWords = false;
  private x = 0;
  private y = 0;
  private side: Side = 'below';
  private readonly words = { text: '', width: 0, lines: 0 };
  private isAtBottom = false;
  private leftEnd = 0;
  private rightEnd = 0;
  private readonly setFrame = new LiveNumber((pixels) => {
    this.frame = pixels;
    this.root.style.setProperty('--frame', `${pixels.toFixed(0)}px`);
  }, 1);
  private frame = 0;
  private readonly setAngle = new LiveNumber((angle) => {
    this.arrow.style.transform = `rotate(${angle.toFixed(3)}rad)`;
  }, 0.005);

  constructor() {
    this.arrow.append(
      svg(
        'svg',
        { viewBox: '-20 -20 40 40' },
        this.arrowShade,
        this.arrowLine,
        svg('path', { class: 'arrow-line arrow-second', d: 'M-7 -10 L3 0 L-7 10' }),
        svg('path', { class: 'arrow-line arrow-third', d: 'M-16 -10 L-6 0 L-16 10' }),
      ),
    );
    this.root.append(
      svg('svg', { class: 'marker-shape', viewBox: '-20 -20 40 40' }, this.shade, this.shape),
      this.arrow,
      this.textNode,
    );
  }

  update(data: HudMarker, width: number, height: number, radio: RadioBox, keys: KeysBox): void {
    if (data.kind !== this.kind) {
      if (this.kind) this.root.classList.remove(`marker-${this.kind}`);
      this.kind = data.kind;
      this.root.classList.add(`marker-${data.kind}`);
      this.shape.setAttribute('d', SHAPES[data.kind]);
      this.shade.setAttribute('d', SHAPES[data.kind]);
      const arrow = data.kind === 'danger' ? DANGER_ARROW : EDGE_ARROW;
      this.arrowLine.setAttribute('d', arrow);
      this.arrowShade.setAttribute('d', arrow);
    }
    this.isEdge.set(!data.isOnScreen);
    this.isTargeted.set(data.isTargeted);
    this.isLarge.set(data.isLarge ?? false);
    const frame = data.isOnScreen ? (data.frame ?? 0) : 0;
    this.isFramed.set(frame > 0);
    this.setFrame.set(frame);
    let { x, y } = data;
    if (!data.isOnScreen) {
      const isDanger = data.kind === 'danger' || data.kind === 'cover';
      const near = data.kind === 'cover' ? COVER_RADIUS : DANGER_RADIUS;
      const rx = isDanger ? height * near : width * EDGE_X;
      const ry = isDanger ? height * near : height * EDGE_Y;
      x = width / 2 + Math.cos(data.edgeAngle) * rx;
      y = height / 2 + Math.sin(data.edgeAngle) * ry;
      if (!isDanger) {
        x += Math.max(radio.right - x, 0) * closeness(radio, y);
        x -= Math.max(x - keys.left, 0) * closeness(keys, y);
      }
      this.setAngle.set(data.edgeAngle);
    }
    this.isAtBottom = y > height * LOW;
    this.root.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    const isNamed = NAMED.has(data.kind);
    const isLabelled = isNamed && (data.isOnScreen || NAMED_AT_EDGE.has(data.kind));
    const label = isLabelled ? (data.label ?? '') : '';
    this.label.set(label);
    // Something that is only pointed out has no name, and nobody has to fly there.
    const isSilent = data.kind === 'target' && !data.label;
    const hasDistance = (isNamed && !isSilent) || data.isTargeted;
    this.distance.set(hasDistance ? formatDistance(data.distance) : '');
    this.x = x;
    this.y = y;
    this.words.text = label;
    this.words.width = Math.max(label.length * WORDS.letter, WORDS.distance * 2);
    this.words.lines = label ? 2 : 1;
    this.hasWords = isNamed && !isSilent;
    this.leftEnd = closeness(radio, y) > 0.5 ? radio.right - BESIDE.radio : 0;
    this.rightEnd = closeness(keys, y) > 0.5 ? keys.left + BESIDE.keys : width;
    // What saves the ship comes first, then what is near; stations are always the same.
    const late = data.kind === 'station' ? 1e5 : data.kind === 'cover' ? -1e5 : 0;
    // A bare distance at the edge gives way to words that say what to do.
    this.rank = data.distance + late + (label ? 0 : 5e4);
    if (this.hasWords) return;
    this.setShift.set(0);
    this.isLow.set(this.isAtBottom);
    this.isMute.set(false);
  }

  /** Finds free room for the words. Stays where it is as long as it can, so that nothing flickers. */
  place(taken: Box[], rem: number): void {
    const first = this.isAtBottom ? 'above' : this.side === 'none' ? 'below' : this.side;
    const second = first === 'below' ? 'above' : 'below';
    let side: Side = 'none';
    if (this.isSaid(taken, rem)) side = 'none';
    else if (this.fits(taken, first, rem)) side = first;
    else if (!this.isAtBottom && this.fits(taken, second, rem)) side = second;
    this.side = side;
    this.isLow.set(side === 'above');
    this.isMute.set(side === 'none');
  }

  /** Several of one kind in one place need the words only once. */
  private isSaid(taken: readonly Box[], rem: number): boolean {
    const { width, height } = SAME_PLACE;
    return taken.some(
      ({ words, left, right, top }) =>
        words !== '' &&
        words === this.words.text &&
        Math.abs((left + right) / 2 - this.x) < width * rem &&
        Math.abs(top - this.y) < height * rem,
    );
  }

  private fits(taken: Box[], side: Side, rem: number): boolean {
    const half = (this.words.width * rem) / 2;
    const beyond = Math.max(this.x + half - this.rightEnd, 0);
    const before = Math.max(this.leftEnd - (this.x - half), 0);
    // Words that would have to leave their sign altogether say nothing any more.
    if (Math.max(beyond, before) > half + rem) return false;
    this.setShift.set(beyond > 0 ? -beyond : before);
    const middle = this.x + this.shift;
    const near = Math.max(WORDS.gap * rem, this.frame + WORDS.beside * rem);
    const far = near + this.words.lines * WORDS.line * rem;
    const box: Box = {
      words: this.words.text,
      left: middle - half,
      right: middle + half,
      top: side === 'below' ? this.y + near : this.y - far,
      bottom: side === 'below' ? this.y + far : this.y - near,
    };
    for (const { left, right, top, bottom } of taken) {
      if (box.left < right && box.right > left && box.top < bottom && box.bottom > top) {
        return false;
      }
    }
    taken.push(box);
    return true;
  }
}

/** 1 beside a box, 0 away from it. Smooth, so that no arrow jumps as it wanders past a corner. */
function closeness({ top, bottom, soft }: Band, y: number): number {
  const outside = Math.max(top - y, y - bottom, 0) / soft;
  return outside < 1 ? (1 - outside * outside) ** 2 : 0;
}

/** Brackets, lock ring, name and part condition, carried by the marker of the target. */
class TargetCard {
  private readonly root = el('div', 'target');
  private readonly name = el('span', 'target-name');
  private readonly lockNode = el('span', 'target-locked');
  private readonly setName = new LiveText(this.name);
  private readonly setLock = new LiveText(this.lockNode);
  private readonly zones = new ZoneRow('target-zones');
  private readonly ring = svg('circle', { class: 'lock-ring', r: 40, pathLength: 1 });
  private readonly isLocking = new LiveClass(this.root, 'is-locking');
  private readonly isLocked = new LiveClass(this.root, 'is-locked');
  private readonly isFlipped = new LiveClass(this.root, 'is-flipped');
  private readonly setRing = new LiveNumber((value) => {
    this.ring.style.strokeDashoffset = (1 - value).toFixed(3);
  });
  private lockedText = t('hud.locked');
  private readonly stopListening = onLanguageChange(() => {
    this.lockedText = t('hud.locked');
  });

  constructor() {
    const corner = 'M-26 -15 V-26 H-15 M15 -26 H26 V-15 M26 15 V26 H15 M-15 26 H-26 V15';
    this.root.append(
      svg(
        'svg',
        { class: 'target-frame', viewBox: '-50 -50 100 100' },
        svg('path', { class: 'target-shade', d: corner }),
        svg('path', { class: 'target-corners', d: corner }),
        this.ring,
      ),
      el('div', 'target-card', this.name, this.zones.root, this.lockNode),
    );
  }

  update(state: HudState, isFlipped: boolean): void {
    this.setName.set(state.targetName ?? '');
    this.zones.update(state.targetZones, false);
    this.isLocking.set(state.lockProgress > 0 && state.lockProgress < 1);
    this.isLocked.set(state.lockProgress >= 1);
    this.setLock.set(state.lockProgress >= 1 ? this.lockedText : '');
    this.setRing.set(state.lockProgress);
    this.isFlipped.set(isFlipped);
  }

  attachTo(parent: HTMLElement | null): void {
    if (this.root.parentElement === parent) return;
    if (parent) parent.append(this.root);
    else this.root.remove();
  }

  dispose(): void {
    this.stopListening();
  }
}

function formatDistance(metres: number): string {
  // Coarse steps: digits that change every frame draw the eye and say nothing.
  if (metres < 1000) return t('common.metres', { n: Math.round(metres / 10) * 10 });
  return t('common.kilometres', { n: (metres / 1000).toFixed(1) });
}

export type { HudZone };
