// Labels over a hologram of the ship: for each part a leader line, its name and its condition,
// in the manner of the game's own display (src/ui/styles/hud.css). When a part breaks, its label
// flashes and the same bracket closes at the same moment around the part in the hologram and
// around the part of the real ship.
// Data: callouts.json beside the footage of a shot,
//   { "parts": { "wingL": { "label": "LEFT WING", "side"?: "left" | "right" } },
//     "frames": [{ "wingL": { "holo": [x, y], "ship": [x, y] | null, "state": 0..3 } }] }
// with x and y as shares of the picture from its top left corner.
import { hash, mix, outCubic, outExpo, smooth } from './cues.mjs';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

const STATES = [
  { word: 'INTACT', colour: [111, 227, 255] },
  { word: 'SCRATCHED', colour: [255, 224, 102] },
  { word: 'CRITICAL', colour: [255, 143, 46] },
  { word: 'DESTROYED', colour: [201, 138, 104] },
];
const rgb = ([r, g, b], alpha = 1) => `rgb(${r} ${g} ${b} / ${alpha})`;
const blend = (a, b, t) => a.map((value, i) => Math.round(mix(value, b[i], t)));
const WHITE = [255, 255, 255];
const LINE = [168, 220, 236];
const PLATE = [4, 9, 14];

/** All measures in picture heights. */
const NAME_CAP = 0.0192;
const STATE_CAP = 0.027;
const PAD = 0.0135;
const ROW = 0.0135;
const BLOCK = NAME_CAP + STATE_CAP + ROW + PAD * 1.5;
/** Labels stay between these heights: below the upper bar and above the line of text. */
const TOP = 0.2;
const BOTTOM = 0.7;
/** Frames between two labels as they appear, and seconds a bracket stays. */
const STAGGER = 4;
const HOLD = 0.95;

const FONTS = {
  name: { weight: 560, stretch: 'semi-condensed', spacing: 0.09, cap: NAME_CAP },
  state: { weight: 720, stretch: 'normal', spacing: 0.05, cap: STATE_CAP },
};

export class Callouts {
  constructor(data, width, height) {
    this.width = width;
    this.height = height;
    this.aspect = width / height;
    this.canvas = new OffscreenCanvas(width, height);
    this.context = this.canvas.getContext('2d');
    const c = this.context;
    c.font = '600 1000px Saira';
    this.em = 1000 / c.measureText('H').actualBoundingBoxAscent;
    this.frames = data.frames;
    this.parts = Object.entries(data.parts).map(([key, part]) => ({
      key,
      ...part,
      ...this.track(key),
    }));
    this.arrange();
  }

  /** Path of a part through the shot, calmed a little, and the frames at which it breaks. */
  track(key) {
    const read = (index, kind) => this.frames[index]?.[key]?.[kind] ?? null;
    const calm = (kind) =>
      this.frames.map((_, index) => {
        if (!read(index, kind)) return null;
        const near = [];
        for (let i = index - 2; i <= index + 2; i++) if (read(i, kind)) near.push(read(i, kind));
        const sum = near.reduce(([x, y], point) => [x + point[0], y + point[1]], [0, 0]);
        return [(sum[0] / near.length) * this.aspect, sum[1] / near.length];
      });
    const events = [];
    let state = this.frames[0]?.[key]?.state ?? 0;
    const first = state;
    for (const [index, frame] of this.frames.entries()) {
      const now = frame[key]?.state ?? state;
      if (now > state) {
        events.push({ frame: index, from: state, to: now });
        state = now;
      }
    }
    return { holo: calm('holo'), ship: calm('ship'), events, first };
  }

  setFont(kind) {
    const { weight, stretch, spacing, cap } = FONTS[kind];
    const size = cap * this.em * this.height;
    const c = this.context;
    c.font = `${weight} ${size}px Saira`;
    c.fontStretch = stretch;
    c.letterSpacing = `${spacing * size}px`;
    c.textBaseline = 'alphabetic';
  }

  widthOf(kind, text) {
    this.setFont(kind);
    return this.context.measureText(text).width / this.height;
  }

  /** Gives every part a fixed place in the column beside the hologram that is nearer to it. */
  arrange() {
    const seen = this.parts.filter((part) => part.holo.some(Boolean));
    for (const part of seen) {
      const points = part.holo.filter(Boolean);
      part.mean = [0, 1].map((i) => points.reduce((sum, at) => sum + at[i], 0) / points.length);
      part.wide =
        Math.max(
          this.widthOf('name', part.label),
          ...STATES.map(({ word }) => this.widthOf('state', word)),
        ) +
        PAD * 1.6;
    }
    this.parts = seen;
    if (seen.length === 0) return;
    const xs = seen.map((part) => part.mean[0]);
    const [low, high] = [Math.min(...xs), Math.max(...xs)];
    const middle = (low + high) / 2;
    // Outer parts first; those near the axis fill up the shorter column.
    const columns = { left: [], right: [] };
    const byDistance = seen.toSorted(
      (a, b) => Math.abs(b.mean[0] - middle) - Math.abs(a.mean[0] - middle),
    );
    const most = Math.ceil(seen.length / 2);
    for (const part of byDistance) {
      let side = part.side ?? (part.mean[0] < middle ? 'left' : 'right');
      if (!part.side && columns[side].length >= most) side = side === 'left' ? 'right' : 'left';
      columns[side].push(part);
    }
    const safe = this.aspect * 0.955;
    for (const [side, column] of Object.entries(columns)) {
      column.sort((a, b) => a.mean[1] - b.mean[1]);
      const wide = Math.max(0, ...column.map((part) => part.wide));
      const reach = 0.13;
      const x =
        side === 'right' ? Math.min(high + reach, safe - wide) : Math.max(low - reach, wide + 0.05);
      // Even spacing around the parts, pushed apart where they would touch.
      const step = Math.min(BLOCK * 1.75, (BOTTOM - TOP - BLOCK) / Math.max(1, column.length - 1));
      const centre = column.reduce((sum, part) => sum + part.mean[1], 0) / (column.length || 1);
      const half = ((column.length - 1) * step) / 2;
      const start = clamp(centre - half, TOP + BLOCK / 2, BOTTOM - BLOCK / 2 - half * 2);
      for (const [row, part] of column.entries()) {
        part.column = side;
        part.x = x;
        part.y = start + row * step;
      }
    }
    // They appear from top to bottom, both sides together; a part that is hit soon goes first, so
    // that it has been seen intact.
    const soon = (part) =>
      (part.events[0]?.frame ?? Infinity) < seen.length * STAGGER * 2 ? 0 : 1;
    const order = seen.toSorted((a, b) => soon(a) - soon(b) || a.y - b.y || a.x - b.x);
    for (const [index, part] of order.entries()) part.start = index * STAGGER;
  }

  /** Draws the labels of one footage frame; `frame` counts from the start of the clip. */
  paint(index, frame, fps) {
    const c = this.context;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.width, this.height);
    c.setTransform(this.height, 0, 0, this.height, 0, 0);
    const at = clamp(index, 0, this.frames.length - 1);
    for (const part of this.parts) this.paintPart(part, at, frame, fps);
    return this.canvas;
  }

  paintPart(part, index, frame, fps) {
    const local = frame - part.start;
    if (local < 0) return;
    const c = this.context;
    const event = part.events.findLast((item) => item.frame <= index);
    const since = event ? index - event.frame : Infinity;
    const state = event ? event.to : part.first;
    const flash = Math.exp(-since / 8);
    const colour = blend(STATES[state].colour, WHITE, flash * 0.8);
    const isLost = state === 3;
    const holo = part.holo[index] ?? part.holo.findLast(Boolean);
    const sign = part.column === 'right' ? 1 : -1;

    // Leader: from the part at 45 degrees to the height of the label, then straight to it.
    const [hx, hy] = holo;
    const gap = 0.0085;
    const dx = part.x - hx;
    const dy = part.y - hy;
    const slant = Math.min(Math.abs(dy), Math.abs(dx) * 0.8);
    const bend = [hx + sign * slant, part.y];
    const length = Math.hypot(bend[0] - hx, dy) || 1e-6;
    const from = [hx + ((bend[0] - hx) / length) * gap, hy + (dy / length) * gap];
    const drawn = outCubic((local + 1) / 9);
    const line = [from, bend, [part.x, part.y]];
    // A dark bed keeps the line apart from the bright drawing of the hologram.
    c.lineWidth = 0.0058;
    c.strokeStyle = rgb(PLATE, 0.62);
    this.partLine(line, drawn);
    c.beginPath();
    c.arc(hx, hy, gap * 1.15, 0, Math.PI * 2);
    c.fillStyle = rgb(PLATE, 0.6);
    c.fill();
    c.lineWidth = 0.0017 * (1 + 1.5 * flash);
    c.strokeStyle = rgb(
      state === 0 ? LINE : colour,
      (state === 0 ? 0.7 : isLost ? 0.7 : 0.9) + 0.1 * flash,
    );
    c.setLineDash(isLost && since > 12 ? [0.006, 0.0045] : []);
    this.partLine(line, drawn);
    c.setLineDash([]);
    const ping = outExpo((local + 1) / 10);
    c.beginPath();
    c.arc(hx, hy, gap * 0.62 * (2 - ping), 0, Math.PI * 2);
    c.stroke();
    if (!isLost) {
      c.beginPath();
      c.arc(hx, hy, gap * 0.26, 0, Math.PI * 2);
      c.fillStyle = rgb(colour, 0.95);
      c.fill();
    }

    this.paintLabel(part, { local, state, since, flash, colour, event, sign, isLost });
    // What is broken already when its label appears is pointed out then.
    const shown = event ? since : part.first > 0 ? local - 10 : -1;
    if (shown >= 0) {
      this.bracket(holo, 0.03, shown, fps, STATES[state].colour);
      if (part.ship[index]) this.bracket(part.ship[index], 0.042, shown, fps, STATES[state].colour);
    }
  }

  /** The first `share` of a line through the points. */
  partLine(points, share) {
    const c = this.context;
    const lengths = points
      .slice(1)
      .map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
    let left = lengths.reduce((a, b) => a + b, 0) * clamp(share);
    c.beginPath();
    c.moveTo(...points[0]);
    for (const [i, length] of lengths.entries()) {
      if (left <= 0) break;
      const t = Math.min(1, left / Math.max(length, 1e-6));
      const [a, b] = [points[i], points[i + 1]];
      c.lineTo(mix(a[0], b[0], t), mix(a[1], b[1], t));
      left -= length;
    }
    c.stroke();
  }

  paintLabel(part, { local, state, since, flash, colour, event, sign, isLost }) {
    const c = this.context;
    const open = outCubic((local - 5) / 9);
    if (open <= 0) return;
    const wide = part.wide * open;
    const top = part.y - BLOCK / 2;
    const left = sign > 0 ? part.x : part.x - wide;
    c.save();
    c.beginPath();
    c.rect(left - 0.004, top - 0.004, wide + 0.008, BLOCK + 0.008);
    c.clip();
    const plate = c.createLinearGradient(part.x, 0, part.x + sign * part.wide * 1.05, 0);
    plate.addColorStop(0, rgb(PLATE, 0.8));
    plate.addColorStop(0.7, rgb(PLATE, 0.62));
    plate.addColorStop(1, rgb(PLATE, 0));
    c.fillStyle = plate;
    c.fillRect(left, top, wide, BLOCK);
    if (flash > 0.02) {
      const light = c.createLinearGradient(part.x, 0, part.x + sign * part.wide, 0);
      light.addColorStop(0, rgb(STATES[state].colour, 0.34 * flash));
      light.addColorStop(1, rgb(STATES[state].colour, 0));
      c.fillStyle = light;
      c.fillRect(left, top, wide, BLOCK);
    }
    const bar = 0.0026 * (1 + 0.9 * flash);
    c.fillStyle = rgb(colour, 1);
    c.fillRect(sign > 0 ? part.x : part.x - bar, top, bar, BLOCK);

    const edge = part.x + sign * PAD;
    const nameLine = top + PAD * 0.75 + NAME_CAP;
    const stateLine = nameLine + ROW + STATE_CAP;
    this.write('name', part.label, edge, nameLine, sign, isLost ? '#9fb3bd' : '#e4f2f7');
    this.writeState(event, state, since, edge, stateLine, sign, rgb(colour, 1), part);
    c.restore();
  }

  /** The word for the condition; for a few frames after a change it is torn into slices. */
  writeState(event, state, since, x, y, sign, style, part) {
    const word = STATES[since < 1 && event ? event.from : state].word;
    const jolts = [1, 0.7, 0.45, 0.2];
    const jolt = event ? (jolts[since] ?? 0) : 0;
    if (jolt === 0) {
      this.write('state', word, x, y, sign, style);
      return;
    }
    const c = this.context;
    const slices = 5;
    for (let i = 0; i < slices; i++) {
      const top = y - STATE_CAP * 1.2 + (STATE_CAP * 1.4 * i) / slices;
      const shift = (hash(since * 31 + i, part.start + 3) - 0.5) * 0.05 * jolt;
      c.save();
      c.beginPath();
      c.rect(0, top, this.aspect, (STATE_CAP * 1.4) / slices);
      c.clip();
      this.write('state', word, x + shift, y, sign, style);
      c.restore();
    }
  }

  /** Text on baseline y that starts at x and runs right (`sign` 1) or ends there (-1). */
  write(kind, text, x, y, sign, style) {
    const c = this.context;
    c.save();
    this.setFont(kind);
    c.setTransform(1, 0, 0, 1, 0, 0);
    const spacing = FONTS[kind].spacing * FONTS[kind].cap * this.em * this.height;
    // The space after the last letter does not count.
    const width = c.measureText(text).width - spacing;
    c.fillStyle = style;
    c.shadowColor = 'rgb(2 6 10 / 85%)';
    c.shadowBlur = 0.006 * this.height;
    c.fillText(text, x * this.height - (sign > 0 ? 0 : width), y * this.height);
    c.restore();
  }

  /** Four corners that close around a point, stand for a moment and go. */
  bracket([x, y], size, since, fps, colour) {
    const seconds = since / fps;
    const alpha = 1 - smooth((seconds - HOLD) / 0.45);
    if (alpha <= 0) return;
    const c = this.context;
    const half = size * (1 + 0.8 * Math.exp(-since / 2.6));
    const arm = half * 0.42;
    const flash = Math.exp(-since / 7);
    c.lineWidth = 0.0026 * (1 + flash);
    c.strokeStyle = rgb(blend(colour, WHITE, 0.65 * flash), alpha);
    c.beginPath();
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      c.moveTo(x + sx * half, y + sy * (half - arm));
      c.lineTo(x + sx * half, y + sy * half);
      c.lineTo(x + sx * (half - arm), y + sy * half);
    }
    c.stroke();
    if (flash > 0.02) {
      c.fillStyle = rgb(colour, 0.05 * flash);
      c.fillRect(x - half, y - half, half * 2, half * 2);
    }
  }
}
