// Draws a finished film frame. The picture depends on the frame number and the footage only.
//   footage (camera reaction, whip) -> white-out -> shade, light, titles -> lens -> glow -> final
import { Callouts } from './callouts.mjs';
import {
  Cues,
  hash,
  isSlowName,
  mix,
  outCubic,
  outExpo,
  smooth,
  smoother,
  titleTimes,
} from './cues.mjs';
import { Program, createContext, createTarget, createTexture, drawTo } from './gl.mjs';
import { LOGO_BLADE, LOGO_HEIGHT, LOGO_PAD, LOGO_WIDTH, createLogo } from './logo.mjs';
import * as shaders from './shaders.mjs';
import { createGlyphs, layOut } from './type.mjs';

const WHITE = [0.9, 0.965, 1];
const ICE = [0.72, 0.92, 1];
const ALIEN = [0.694, 0.258, 1];
const GOLD = [1, 0.68, 0.3];
const SUN = [1, 0.93, 0.82];
const GLOW_LEVELS = 7;
/** Seconds between the first part of a punch line and its last words. */
const LANDING_DELAY = 0.34;
/** The same where a whole row lands: a breath, then the message. */
const ROW_DELAY = 0.7;
/** Space between the rows of a stacked line, in cap heights. */
const LINE_GAP = 1.15;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

const STYLES = {
  line: { weight: 430, stretch: 112.5, stroke: 0.07 },
  strong: { weight: 580, stretch: 112.5, stroke: 0.1 },
  note: { weight: 420, stretch: 100, stroke: 0.06 },
  number: { weight: 900, stretch: 100 },
  word: { weight: 700, stretch: 125 },
  name: { weight: 800, stretch: 125 },
  count: { weight: 600, stretch: 100 },
  total: { weight: 350, stretch: 100 },
  small: { weight: 500, stretch: 112.5 },
};

export class Compositor {
  constructor(canvas, timeline, { width, height, clean = false, callouts = {} }) {
    canvas.width = width;
    canvas.height = height;
    this.width = width;
    this.height = height;
    this.aspect = width / height;
    this.clean = clean;
    this.cues = new Cues(timeline);
    this.gl = createContext(canvas);
    const { gl } = this;
    this.programs = Object.fromEntries(
      Object.entries({
        footage: shaders.FOOTAGE,
        burn: shaders.BURN,
        open: shaders.OPEN,
        overlay: shaders.OVERLAY,
        shade: shaders.SHADE,
        rays: shaders.RAYS,
        flare: shaders.FLARE,
        lens: shaders.LENS,
        bright: shaders.BRIGHT,
        down: shaders.DOWN,
        up: shaders.UP,
        streak: shaders.STREAK,
        final: shaders.FINAL,
      }).map(([name, code]) => [name, new Program(gl, shaders.FULLSCREEN, code)]),
    );
    for (const name of ['line', 'slam', 'name', 'rule', 'logo'])
      this.programs[name] = new Program(gl, shaders.QUAD, shaders[name.toUpperCase()]);
    this.programs.ember = new Program(gl, shaders.EMBER_VERTEX, shaders.EMBER);
    this.scene = createTarget(gl, width, height, gl.MIRRORED_REPEAT);
    this.spare = createTarget(gl, width, height, gl.MIRRORED_REPEAT);
    const levels = () =>
      Array.from({ length: GLOW_LEVELS }, (_, i) =>
        createTarget(gl, width / 2 ** (i + 1), height / 2 ** (i + 1)),
      );
    this.glow = levels();
    this.blur = levels();
    this.tight = createTarget(gl, width / 2, height / 2);
    this.streaks = [0, 1].map(() => createTarget(gl, width / 4, height / 4));
    this.footage = [0, 1].map(() => createTexture(gl, { wrap: gl.MIRRORED_REPEAT }));
    this.layer = createTexture(gl);
    this.callouts = new Map(
      Object.entries(callouts).map(([shot, data]) => [shot, new Callouts(data, width, height)]),
    );
    this.sheets = new Map();
    this.titles = this.cues.titles.map((title) => this.prepare(title));
  }

  /** The canvases beside the WebGL one that a frame depends on. */
  contexts2d() {
    return [...this.callouts.values()].map(({ context }) => context);
  }

  // --- Titles -------------------------------------------------------------------------------

  /** Letters of a style, as large as this output needs them. `size` is in picture heights. */
  glyphs(text, style, size, options) {
    const key = JSON.stringify([text, style, size, options]);
    if (!this.sheets.has(key))
      this.sheets.set(
        key,
        createGlyphs(this.gl, text, STYLES[style], size * this.height * 1.12, options),
      );
    return this.sheets.get(key);
  }

  /** Measures a line and shrinks it until it fits `room` (picture heights). */
  fit(words, style, size, tracking, room, options) {
    const text = words.replaceAll("'", '\u2019');
    const sheet = this.glyphs(text, style, size, options);
    const place = layOut(sheet, text, tracking);
    return { text, sheet, place, size: Math.min(size, room / place.width) };
  }

  /**
   * The rows of a line title (`\n` in the text starts a new one). Wide spacing is given up before
   * letters get smaller. The last `land` words come later, see fineText; where that is a whole
   * row, the row is the message: it is larger, and what stands before it is softer.
   */
  stack(title) {
    const texts = title.text.split('\n');
    let open = title.land ?? 0;
    const lands = texts.toReversed().map((text) => {
      const count = Math.min(open, text.split(' ').length);
      open -= count;
      return count;
    });
    lands.reverse();
    const isMessage = texts.length > 1 && lands[0] === 0 && lands[1] === texts[1].split(' ').length;
    const looks = texts.map((_, index) => {
      if (!isMessage) return { style: 'line', goal: title.size ?? 0.0525, width: 0.7 };
      if (lands[index] === 0) return { style: 'line', goal: 0.037, width: 0.6 };
      return { style: 'strong', goal: title.size ?? 0.086, width: 0.72 };
    });
    const wide = title.tracking ?? (isMessage ? 0.4 : 0.66);
    const least = Math.min(isMessage ? 0.2 : 0.36, wide);
    const row = (text, look, tracking) =>
      this.fit(text.replace(/\*$/, ''), look.style, look.goal, tracking, Infinity, { pad: 0.6 });
    const needs = texts.map((text, index) => {
      const { width, slots } = row(text, looks[index], 0).place;
      const room = this.aspect * (title.width ?? looks[index].width);
      return { bare: width, gaps: slots - 1, room };
    });
    const trackings = needs.map(({ bare, gaps, room }, index) =>
      Math.max(least, Math.min(wide, (room / looks[index].goal - bare) / gaps)),
    );
    const shrink = needs.map(({ bare, gaps, room }, index) => {
      const width = bare + gaps * trackings[index];
      return Math.min(1, room / width / looks[index].goal);
    });
    // Rows that are equal stay equal.
    if (!isMessage) {
      trackings.fill(Math.min(...trackings));
      shrink.fill(Math.min(...shrink));
    }
    const rows = texts.map((text, index) => ({
      ...row(text, looks[index], trackings[index]),
      size: looks[index].goal * shrink[index],
      stroke: STYLES[looks[index].style].stroke,
      land: lands[index],
      delay: title.landDelay ?? (isMessage ? ROW_DELAY : LANDING_DELAY),
      gain: isMessage ? (lands[index] ? 1.22 : 0.62) : lands[index] || !title.land ? 1 : 0.7,
      star: text.endsWith('*')
        ? this.fit('*', looks[index].style, looks[index].goal, 0, Infinity, { pad: 0.6 })
        : undefined,
    }));
    // Heights of the rows' middles, around the middle of the whole.
    let y = 0;
    for (const [index, item] of rows.entries()) {
      const before = rows[index - 1];
      if (before) y -= ((before.size + item.size) / 2) * (1 + LINE_GAP);
      item.y = y;
    }
    for (const item of rows) item.y -= y / 2;
    const note = title.note
      ? { ...this.fit(title.note, 'note', 0.0155, 0.13, this.aspect * 0.8, { pad: 0.6 }) }
      : undefined;
    return { rows, note, size: Math.max(...rows.map((item) => item.size)) };
  }

  prepare(title) {
    const { kind, text } = title;
    if (kind === 'line') return this.stack(title);
    if (kind === 'slam') {
      const [, number, word] = /^(\d+)\s+(.*)$/.exec(text) ?? [undefined, '', text];
      if (!number)
        return { word: this.fit(word, 'number', title.size ?? 0.3, 0.05, this.aspect * 0.8) };
      const big = this.fit(number, 'number', title.size ?? 0.5, 0.03, this.aspect * 0.7, {
        pad: 0.24,
        fieldCap: 640,
      });
      const span = big.place.width * big.size;
      const size = big.size * 0.165;
      const sheet = this.glyphs(word, 'word', size);
      const bare = layOut(sheet, word, 0).width * size;
      const tracking = (span * 0.985 - bare) / size / (word.length - 1);
      return { big, span, word: { sheet, size, place: layOut(sheet, word, tracking) } };
    }
    if (kind === 'name') {
      const total = String(title.of ?? 10);
      // The last one of the count is the pay-off.
      const grand = title.grand ?? Number(title.number) === Number(total);
      const before = this.cues.titles[title.index - 1];
      const chained = before?.kind === 'name' && Math.abs(before.end - title.start) <= 1;
      const slow = isSlowName(title, (title.end - title.start) / this.cues.fps);
      return {
        grand,
        slow,
        from: chained ? before.number : undefined,
        name: this.fit(
          text,
          'name',
          title.size ?? (slow ? 0.118 : grand ? 0.088 : 0.058),
          0.13,
          this.aspect * 0.6,
        ),
        digits: this.glyphs('0123456789', 'count', 0.04, { pad: 0.4 }),
        total: this.fit(`/ ${total}`, 'total', grand ? 0.034 : 0.03, 0.34, 1),
      };
    }
    const width = Math.min(1.12, this.aspect * 0.66);
    this.logo ??= createLogo(this.gl, width * this.height * 1.1);
    const groups = text
      .split(/\s{2,}/)
      .map((part) => this.fit(part, 'small', 0.0225, 0.38, 1, { pad: 0.6 }));
    return { width, groups };
  }

  rectangle(program, values, rect, cell) {
    const { gl } = this;
    this.programs[program].use({ ...values, uRect: rect, uCell: cell, uAspect: this.aspect });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** Draws the letters of a line that starts at x on baseline y; `each` gives its uniforms. */
  letters(program, line, x, y, size, values, each) {
    const { sheet, place } = line;
    const { pad, tall } = sheet;
    this.programs[program].use({
      uCover: sheet.cover,
      uField: sheet.field,
      uWide: sheet.wide,
      uWideField: sheet.wideField,
      uTexel: sheet.texel,
      ...values,
    });
    for (const [index, letter] of place.letters.entries()) {
      const more = each?.(letter, index, place.letters.length) ?? {};
      const left = x + (letter.x + (more.shift ?? 0) - pad) * size;
      const { cell } = letter;
      this.rectangle(
        program,
        more.uniforms ?? {},
        [left, y - pad * size, left + cell.width * size, y + (1 + pad) * size],
        [cell.x, tall, cell.x + cell.width, 0],
      );
    }
  }

  rule(x0, x1, y, thickness, tint, power, { fade = [0, 0], alpha = 1, hot = -9 } = {}) {
    if (x1 - x0 < 1e-4) return;
    // The quad is three times as thick as the line, which leaves room for smooth edges.
    const half = Math.max(thickness, 1.3 / this.height) * 1.5;
    this.rectangle(
      'rule',
      { uTint: tint, uPower: power, uFadeX: fade, uAlpha: alpha, uHot: hot },
      [x0, y - half, x1, y + half],
      [0, -1, 1, 1],
    );
  }

  drawLine({ title, time, length }, { rows, note }) {
    const { enter, leave } = titleTimes(title, length);
    for (const row of rows)
      this.fineText(row, (title.y ?? 0) + row.y, time, length, enter, leave, {
        centre: title.x ?? 0,
        land: row.land,
        gain: row.gain,
      });
    // The footnote follows when the message has been read.
    const wait = (rows.at(-1).land ? rows.at(-1).delay : 0) + 0.6;
    if (note && time > wait)
      this.fineText(note, title.noteY ?? -0.405, time - wait, length - wait, 0.8, leave, {
        gain: 0.36,
        sweep: false,
        ground: 0,
        still: true,
      });
  }

  /** The refined text of quiet moments; also used for the line under the logo. */
  fineText(
    line,
    middle,
    time,
    length,
    enter,
    leave,
    { gain = 1, centre = 0, sweep = true, ground = 0.58, land = 0, still = false } = {},
  ) {
    const { place, size } = line;
    const out = clamp((time - (length - leave)) / leave);
    // Letter spacing opens slowly for as long as the line stands, a little faster as it leaves.
    const loose = still
      ? 0
      : 0.055 * outCubic(time / enter) + 0.05 * (time / length) + 0.1 * out * out;
    const middleSlot = (place.slots - 1) / 2;
    const width = place.width * size;
    const x = centre - width / 2;
    const y = middle - size / 2;
    // The last words of a punch line may land a moment later, and brighter, than the rest.
    const words = [0, ...[...line.text].flatMap((char, slot) => (char === ' ' ? slot + 1 : []))];
    const landing = land > 0 ? words.at(-land) : Infinity;
    const wait = land > 0 ? line.delay : 0;
    const from = land > 0 ? (2 * landing) / place.slots - 1 : -1.1;
    const across = clamp((time - wait - enter * 0.1) / Math.max((length - wait) * 0.62, 0.6));
    const shine = sweep ? centre + (mix(from, 1.24, outCubic(across)) * (width + 0.3)) / 2 : 99;
    this.letters(
      'line',
      line,
      x,
      y,
      size,
      {
        uTint: ICE,
        uGain: gain,
        uStroke: line.stroke ?? 0.07,
        uGround: ground,
        uShine: shine,
        uShineWidth: Math.max(0.09, width * 0.11),
      },
      (letter) => {
        // The light that passes from left to right brings the letters with it.
        const late = still ? 0 : 0.26 * (letter.slot / place.slots) + 0.12 * hash(letter.slot, 5);
        const landed = letter.slot >= landing;
        const own = landed ? time - wait : time;
        const reveal = smooth(clamp((own / enter - late) / 0.62));
        const gone = still ? out : clamp(out * 1.35 - 0.35 * hash(letter.slot, 9));
        const isPartLanded = landing > 0 && landing < Infinity;
        return {
          shift: (letter.slot - middleSlot) * loose,
          uniforms: {
            uReveal: reveal,
            uLeave: gone,
            uGain: gain * (isPartLanded ? (landed ? 1.3 : 0.7) : 1),
          },
        };
      },
    );
    if (line.star) {
      // A small raised mark that hangs outside the line and does not push it off centre.
      const small = size * 0.62;
      const right = centre + width / 2 + middleSlot * loose * size + size * 0.12;
      const reveal = smooth(clamp(((time - wait) / enter - 0.5) / 0.5));
      this.letters('line', line.star, right, y + size * 1.06 - small, small, {
        uTint: ICE,
        uGain: gain * 0.62,
        uStroke: 0.07,
        uGround: 0,
        uShine: 99,
        uShineWidth: 1,
        uReveal: reveal,
        uLeave: out,
      });
    }
  }

  drawSlam({ title, frames, time, length }, parts) {
    const kick = [1.34, 1.1, 0.978, 0.994, 1.004][frames] ?? 1;
    const creep = time / length;
    const hit = Math.exp(-time / 0.075);
    const shake = 0.012 * Math.exp(-time / 0.12);
    const dx = shake * (hash(frames, 31 + title.index) * 2 - 1);
    const dy = shake * (hash(frames, 47 + title.index) * 2 - 1);
    const shared = {
      uScene: this.scene,
      uSoft: this.blur[1],
      uWider: this.blur[3],
      uTime: time,
      uHit: hit,
      uGain: 1,
      uShine: mix(-1.1, 1.3, smooth((time - 0.12) / 0.75)),
    };
    const { big, word } = parts;
    if (!big) {
      const size = word.size * kick * (1 + 0.05 * creep);
      const width = word.place.width * size;
      const y = dy - size / 2;
      const values = {
        ...shared,
        uSpan: width,
        uBottom: y,
        uTall: size,
        uGlass: 0.7,
        uBevel: 0.05,
      };
      this.letters('slam', word, dx - width / 2, y, size, values);
      return;
    }
    // Number, line and word lie at different depths: the nearer, the faster they grow.
    const near = kick * (1 + 0.06 * creep);
    const mid = kick * (1 + 0.035 * creep);
    const y0 = title.y ?? 0.035;
    const size = big.size * near;
    const width = big.place.width * size;
    const bottom = y0 + dy + (0.12 - 0.5) * size;
    this.letters('slam', big, dx - width / 2, bottom, size, {
      ...shared,
      uSpan: width,
      uBottom: bottom,
      uTall: size,
      uGlass: 1,
      uBevel: 0.026,
    });
    const small = word.size * mid;
    const span = word.place.width * small;
    const under = y0 + dy * 0.6 - 0.38 * big.size * mid;
    const lineY = under - 0.036 * mid;
    const drawn = outExpo((frames + 1) / 16);
    const reach = (span / 2 + 0.17) * drawn;
    const hot = mix(0.5, 1.4, smooth(time / 0.5));
    this.rule(dx * 0.6, dx * 0.6 + reach, lineY, 0.0021, ICE, 1.3 + 4 * hit, {
      fade: [0, 0.35],
      hot,
    });
    this.rule(dx * 0.6 - reach, dx * 0.6, lineY, 0.0021, ICE, 1.3 + 4 * hit, {
      fade: [0.35, 0],
      hot: 1 - hot,
    });
    this.letters('slam', word, dx * 0.6 - span / 2, lineY - 0.034 * mid - small, small, {
      ...shared,
      uSpan: span,
      uBottom: lineY - 0.034 * mid - small,
      uTall: small,
      uGlass: 0.15,
      uBevel: 0.05,
      uShine: mix(-1.1, 1.3, smooth((time - 0.2) / 0.75)),
    });
  }

  /**
   * Boss nameplate. In a run of names the counter stays where it is and only rolls on, so the
   * eye finds each name at once; a plate that stands alone is written by a scan line.
   */
  drawName({ title, frames, time, length }, parts, frame) {
    if (parts.slow) {
      this.drawSlowName({ title, time, length }, parts, frame);
      return;
    }
    const { name, digits, total, grand, from } = parts;
    const base = Math.max(0.105, this.cues.barAt(frame) + 0.05);
    const left = -this.aspect / 2 + this.aspect * 0.062;
    const bottom = -0.5 + base;
    const drift = 0.02 * (time / length);
    const width = (name.place.width + drift * name.place.slots) * name.size;
    const written = outCubic((frames + 1) / (grand ? 14 : 9));
    const scan = from ? 99 : left + mix(-0.02, width + 0.14, written);
    const tremor = (from ? [0.8, 0.45, 0.1] : [1, 0.7, 0.85, 0.3, 0.5, 0.12, 0.06])[frames] ?? 0;
    const spark = grand ? GOLD : ALIEN;
    const shared = {
      uFrame: frame,
      uGain: 1,
      uTremor: tremor,
      uScan: scan,
      uSpark: spark,
      uWindow: [-9, 9],
      uFlash: from ? Math.exp(-frames / 2.5) : 0,
      uShine: left + mix(-0.3, width + 0.5, smooth((time - 0.12) / (grand ? 0.9 : 0.55))),
    };
    const top = bottom + name.size + 0.03;
    const drawn = from ? 1 : outExpo((frames + 1) / 20);
    // Equally long under all names of a run: the plate does not jump.
    const reach = grand ? width + 0.06 : 0.62;
    this.rule(left, left + reach * drawn, top, 0.0016, spark, grand ? 2.2 : 1.7, {
      fade: [0, 0.55],
      hot: mix(0, 1.2, smooth(time / 0.45)),
    });

    const size = grand ? 0.046 : 0.04;
    const slot = 0.98 * size;
    const line = top + 0.0195;
    const tint = grand ? [1.05, 0.72, 0.33] : [0.86, 0.36, 1.2];
    const now = String(title.number).padStart(2, '0');
    const old = from ? String(from).padStart(2, '0') : now;
    // The digits roll in four frames and overshoot a hair.
    const roll = from ? ([0.42, 0.86, 1.05, 1.015][frames] ?? 1) : 1;
    const step = size * 1.42;
    const digit = (char, index, shift) => {
      const place = layOut(digits, char, 0);
      const x = left + slot * index + (slot - place.width * size) / 2 - 0.12 * size;
      this.letters('name', { sheet: digits, place }, x, line + shift * step, size, {
        ...shared,
        uTremor: from ? 0 : tremor,
        uFlash: 0,
        uShine: 99,
        uRow: 5,
        uTint: tint,
        uWindow: [line - 0.012, line + size + 0.012],
      });
    };
    for (let index = 0; index < now.length; index++) {
      const moves = old[index] !== now[index];
      digit(now[index], index, moves ? roll - 1 : 0);
      if (moves && roll < 1) digit(old[index], index, roll);
    }
    this.letters('name', total, left + slot * now.length + 0.3 * size, line, total.size, {
      ...shared,
      uTremor: from ? 0 : tremor,
      uFlash: 0,
      uShine: 99,
      uRow: 5,
      uTint: tint.map((value) => value * 0.62),
    });
    this.letters(
      'name',
      name,
      left,
      bottom,
      name.size,
      { ...shared, uRow: 11, uTint: grand ? [1.12, 0.96, 0.68] : WHITE },
      (letter) => ({ shift: letter.slot * drift }),
    );
  }

  /** The last boss: its name gathers out of the dark, wide and heavy, in warm light. */
  drawSlowName({ title, time, length }, parts, frame) {
    const { name, digits, total } = parts;
    const { enter, leave } = titleTimes(title, length);
    const base = Math.max(0.105, this.cues.barAt(frame) + 0.05);
    const left = -this.aspect / 2 + this.aspect * 0.062;
    const bottom = -0.5 + base;
    const out = clamp((time - (length - leave)) / leave);
    const arrive = 1 - (1 - clamp(time / (enter * 1.25))) ** 4;
    const track = 0.62 * (1 - arrive) + 0.035 * (time / length) + 0.12 * out * out;
    const width = (name.place.width + track * name.place.slots) * name.size;
    const top = bottom + name.size + 0.036;
    const shared = {
      uTint: [1, 0.8, 0.5],
      uGround: 0.5,
      uShine: left + mix(-0.25, width + 0.6, smoother((time - enter * 0.55) / 1.25)),
      uShineWidth: 0.13,
    };
    this.rule(left, left + (width + 0.08) * smoother(time / (enter * 1.3)), top, 0.0018, GOLD, 2, {
      fade: [0, 0.5],
      alpha: 1 - out,
      hot: mix(-0.1, 1.2, smoother(time / (enter * 1.6))),
    });
    const reveal = (late) => smooth(clamp((time / enter - late) / 0.7));
    const size = 0.052;
    const line = top + 0.022;
    this.letters(
      'line',
      { sheet: digits, place: layOut(digits, String(title.number), 0.12) },
      left,
      line,
      size,
      {
        ...shared,
        uGain: 0.95,
        uStroke: 0.1,
        uReveal: reveal(0.3),
        uLeave: out,
      },
    );
    this.letters('line', total, left + 2.15 * size, line, total.size, {
      ...shared,
      uGain: 0.6,
      uStroke: 0.06,
      uReveal: reveal(0.42),
      uLeave: out,
    });
    this.letters(
      'line',
      name,
      left,
      bottom,
      name.size,
      { ...shared, uGain: 1.15, uStroke: 0.15 },
      (letter) => ({
        shift: letter.slot * track,
        uniforms: { uReveal: reveal(0.04 * letter.slot), uLeave: out },
      }),
    );
  }

  /** The sun comes up over the logo on the beat, and its light spills down over the letters. */
  drawLogo({ title, frames, time, length }, parts) {
    const { gl } = this;
    const beat = this.cues.framesPerBeat / this.cues.fps;
    const fade = this.logoFade({ title, time, length });
    const sun = title.sun ?? [0, 0.29];
    const y = title.y ?? -0.055;
    const push = 0.945 + 0.055 * outCubic(time / length) + 0.03 * (time / length);
    const settle = 1 + 0.09 * Math.exp(-frames / 2.2);
    const width = parts.width * push * settle;
    const scale = width / LOGO_WIDTH;
    const rect = [
      -width / 2 - LOGO_PAD * scale,
      y - (LOGO_HEIGHT / 2 + LOGO_PAD) * scale,
      width / 2 + LOGO_PAD * scale,
      y + (LOGO_HEIGHT / 2 + LOGO_PAD) * scale,
    ];
    const back = Math.exp(-time / 0.5);
    this.programs.rays.use({
      uLogo: this.logo.texture,
      uPlace: [
        (rect[0] + rect[2]) / 2,
        (rect[1] + rect[3]) / 2,
        rect[2] - rect[0],
        rect[3] - rect[1],
      ],
      uSun: sun,
      uTint: [1, 0.85, 0.64],
      uAspect: this.aspect,
      uPower: (0.08 + 0.62 * Math.exp(-time / 0.27)) * fade,
      uReach: 0.9 + 0.5 * back,
      uTime: time,
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const flare = (power, wide, thin, centre, tint) => {
      this.programs.flare.use({
        uAspect: this.aspect,
        uPower: power * fade,
        uWidth: wide,
        uThin: thin,
        uCentre: centre,
        uTint: tint,
      });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    flare(
      0.3 + 2.6 * Math.exp(-time / 0.2) + 0.5 * Math.exp(-time / 1),
      0.25 + 0.95 * outExpo((frames + 1) / 10),
      0.0013 + 0.0026 * Math.exp(-time / 0.18),
      sun,
      [0.42, 0.72, 1],
    );
    this.rectangle(
      'logo',
      {
        uLogo: this.logo.texture,
        uWider: this.blur[3],
        uLogoSize: this.logo.size,
        uBlade: LOGO_BLADE,
        uTexel: this.logo.texel,
        uEdge: 0.7 / (scale * this.height),
        uPad: LOGO_PAD,
        uTime: time,
        uSun: sun,
        uWarm: SUN,
        uFront: mix(0.1, 1.1, clamp((time - 0.04) / Math.min(0.62, length * 0.22)) ** 0.85),
        uBack: 1.4 * back,
        uIgnite: Math.max(0, time - 1.5 * beat),
        uGain: fade,
      },
      rect,
      [0, this.logo.size[1], this.logo.size[0], 0],
    );
    // The light in the A flares when it comes on, a beat and a half after the hit.
    const lit = time - 1.5 * beat;
    if (lit >= 0)
      flare(
        1.3 * Math.exp(-lit / 0.16) + 0.035,
        0.16 + 0.32 * Math.exp(-lit / 0.2),
        0.0011,
        [(LOGO_BLADE[0] - LOGO_WIDTH / 2) * scale, y + (LOGO_HEIGHT / 2 - 80) * scale],
        [0.25, 0.8, 1],
      );
    this.drawSubline(parts.groups, y - (LOGO_HEIGHT / 2) * scale - 0.1, time, length, beat, fade);
  }

  /** The facts under the logo, in groups with fine marks between them. */
  drawSubline(groups, y, time, length, beat, fade) {
    const start = Math.min(1.5 * beat, length * 0.2);
    if (time < start) return;
    const gap = 0.07;
    const total = groups.reduce((sum, { place, size }) => sum + place.width * size + gap, -gap);
    let x = -total / 2;
    for (const [index, line] of groups.entries()) {
      const width = line.place.width * line.size;
      const local = time - start - index * 0.07;
      if (local > 0)
        this.fineText(line, y, local, length * 3, 0.42, 0.1, {
          gain: 0.8 * fade,
          centre: x + width / 2,
          sweep: false,
        });
      if (index > 0 && local > 0) {
        const grow = outCubic(local / 0.4);
        const tall = 0.013 * grow;
        const px = x - gap / 2;
        this.rectangle(
          'rule',
          { uTint: ICE, uPower: 1.1 * fade * grow, uFadeX: [0, 0], uAlpha: 0, uHot: -9 },
          [px - 0.0009, y - tall, px + 0.0009, y + tall],
          [0, -0.2, 1, 0.2],
        );
      }
      x += width + gap;
    }
  }

  logoFade({ title, time, length }) {
    const { leave } = titleTimes(title, length);
    // A few frames before the end everything is black.
    return 1 - smooth((time - (length - leave)) / (leave - 5 / this.cues.fps));
  }

  // --- Frame --------------------------------------------------------------------------------

  fullscreen(program, target, values) {
    const { gl } = this;
    drawTo(gl, target);
    this.programs[program].use({ uAspect: this.aspect, ...values });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  uploadFootage(picture, texture) {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    const shrinks = picture.width > this.width;
    if (shrinks) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      shrinks ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
  }

  /** Blurred copies of the scene: blur[1] is soft, blur[3] only shows the colour of a place. */
  blurScene() {
    const { blur } = this;
    let source = this.scene;
    for (const level of blur) {
      this.fullscreen('down', level, {
        uSource: source,
        uPixel: [1 / source.width, 1 / source.height],
      });
      source = level;
    }
    for (let i = GLOW_LEVELS - 2; i >= 3; i--) this.spread(blur[i + 1], blur[i]);
  }

  spread(from, to, weight = 1) {
    this.fullscreen('up', to, {
      uSource: from,
      uPixel: [1 / from.width, 1 / from.height],
      uWeight: weight,
    });
  }

  makeGlow() {
    const { gl, glow } = this;
    this.fullscreen('bright', glow[0], {
      uSource: this.scene,
      uPixel: [1 / this.width, 1 / this.height],
      uKnee: 1.15,
    });
    for (let i = 1; i < GLOW_LEVELS; i++)
      this.fullscreen('down', glow[i], {
        uSource: glow[i - 1],
        uPixel: [1 / glow[i - 1].width, 1 / glow[i - 1].height],
      });
    this.spread(glow[1], this.tight);
    let from = glow[1];
    for (const [index, step] of [2, 8, 30].entries()) {
      const to = this.streaks[index % 2];
      this.fullscreen('streak', to, {
        uSource: from,
        uPixel: [1 / to.width, 1 / to.height],
        uStep: (step * this.height) / 2160,
      });
      from = to;
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = GLOW_LEVELS - 2; i >= 0; i--) this.spread(glow[i + 1], glow[i], 1.05);
    gl.disable(gl.BLEND);
  }

  swap() {
    [this.scene, this.spare] = [this.spare, this.scene];
  }

  /** Dark ground under the titles that are on: up to four soft ellipses, and a general dimming. */
  shades(active, frame) {
    const ellipses = [];
    let dim = 0;
    let mist = 0;
    for (const item of active) {
      const { title, time, length } = item;
      const { enter, leave } = titleTimes(title, length);
      const parts = this.titles[title.index];
      const on =
        smooth(time / Math.max(enter, 1e-3)) * (leave ? smooth((length - time) / leave) : 1);
      if (title.kind === 'line')
        ellipses.push([
          title.x ?? 0,
          title.y ?? 0,
          Math.max(...parts.rows.map((row) => row.place.width * row.size)) * 0.5 + 0.16,
          parts.size * (3.2 + (parts.rows.length - 1) * (1 + LINE_GAP) * 0.5),
          0.55 * on,
          on,
        ]);
      if (title.kind === 'slam') {
        dim = 0.5 * smooth(time / 0.07);
        mist = 0.45 * smooth(time / 0.1);
        ellipses.push([0, 0, 0.8, 0.44, 0.4]);
      }
      if (title.kind === 'name') {
        const width = parts.name.place.width * parts.name.size;
        const bar = Math.max(0.105, this.cues.barAt(frame) + 0.05);
        ellipses.push([
          -this.aspect / 2 + width * 0.45,
          -0.5 + bar + 0.035,
          width * 0.75 + 0.18,
          parts.slow ? 0.2 : 0.15,
          0.6 * (parts.slow ? on : 1),
          0.85 * (parts.slow ? on : 1),
        ]);
      }
      if (title.kind === 'logo') ellipses.push([0, title.y ?? -0.055, 0.95, 0.26, 0.4]);
    }
    while (ellipses.length < 4) ellipses.push([0, 0, 1, 1, 0]);
    return {
      uShade: ellipses.slice(0, 4).flatMap((e) => e.slice(0, 4)),
      uDepth: ellipses.slice(0, 4).map((e) => e[4]),
      uHold: ellipses.slice(0, 4).map((e) => e[5] ?? 0),
      uDim: dim,
      uMist: mist,
      uSoft: this.blur[2],
      uWider: this.blur[3],
    };
  }

  /** True for a white-out that ends in black; one that opens again leaves no embers. */
  burnsOut(flash) {
    return flash.strength > 1 && !this.cues.burnAt(flash.start).isOpening;
  }

  /** Embers rise out of a white-out and hang in the dark until the logo has come and gone. */
  drawEmbers(frame) {
    const { gl, cues } = this;
    const draw = (seed, count, start, power, burst, size) => {
      if (power <= 0.001) return;
      this.programs.ember.use({
        uAspect: this.aspect,
        uTime: (frame - start) / cues.fps,
        uBurst: burst,
        uSize: size,
        uSeed: seed,
        uPower: power,
      });
      gl.drawArrays(gl.TRIANGLES, 0, 6 * count);
    };
    const logo = cues.titles.find((title) => title.kind === 'logo');
    for (const flash of cues.flashes.filter((item) => this.burnsOut(item))) {
      const until = logo && logo.start > flash.start ? logo.start : flash.end + cues.fps;
      if (frame < flash.start || frame >= until) continue;
      const t = (frame - flash.start) / cues.fps;
      const left = (until - frame) / cues.fps;
      draw(
        3,
        170,
        flash.start,
        1.5 * smooth(t / 0.25) * Math.exp(-t / 1.5) * smooth(left / 0.3),
        1,
        1.1,
      );
    }
    if (logo && frame >= logo.start && frame < logo.end) {
      const item = { title: logo, time: (frame - logo.start) / cues.fps };
      const fade = this.logoFade({ ...item, length: (logo.end - logo.start) / cues.fps });
      const power = (0.55 + 2.4 * Math.exp(-item.time / 0.5)) * fade;
      draw(8, 190, logo.start, power, 1, 1.15);
    }
  }

  /** Draws frame `frame`; `layers` is its footage as cues.layersAt gives it, with `picture`s. */
  render(frame, layers) {
    const { gl, cues, clean } = this;
    gl.disable(gl.BLEND);
    const lens = cues.lensAt(frame);
    const burn = cues.burnAt(frame);
    const active = cues.titlesAt(frame);
    const overLogo = active.some(({ title }) => title.kind === 'logo');
    const flash = cues.flashAt(frame);
    drawTo(gl, this.scene);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    for (const [index, { picture, light, zoom }] of layers.entries()) {
      this.uploadFootage(picture, this.footage[index]);
      const whip = cues.whipAt(frame);
      const reach = Math.hypot(lens.x, lens.y) * 1.6 + Math.abs(lens.roll) * 1.2;
      // The two pictures of a dissolve add up as light, as on film.
      if (index > 0) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
      }
      this.fullscreen('footage', this.scene, {
        uFrame: this.footage[index],
        uShift: [lens.x, lens.y],
        uZoom: zoom + lens.zoom + reach,
        uRoll: lens.roll,
        uWhip: [whip.offset, whip.smear],
        uLight: light,
      });
      gl.disable(gl.BLEND);
    }
    if (burn || flash > 0.002 || active.length > 0) this.blurScene();
    if (burn) {
      // Five frames of growth, then `hold` seconds of white.
      const white = 5 + (burn.flash.hold ?? 0.25) * cues.fps;
      this.fullscreen(burn.isOpening ? 'open' : 'burn', this.spare, {
        uScene: this.scene,
        uWide: this.blur[3],
        uProgress: burn.progress,
        uFrames: burn.frames,
        uOpening: clamp((burn.frames - white) / (burn.total - white)),
        uCentre: this.placeOf(burn.flash.from ?? (burn.isOpening ? [0.5, 0.5] : [0.435, 0.56])),
      });
      this.swap();
    }
    this.drawCallouts(frame, layers);
    if (active.length > 0 || burn) {
      const order = ['logo', 'slam', 'line', 'name'];
      active.sort((a, b) => order.indexOf(a.title.kind) - order.indexOf(b.title.kind));
      const logo = active.find(({ title }) => title.kind === 'logo');
      this.fullscreen('shade', this.spare, {
        uScene: this.scene,
        uFade: logo ? this.logoFade(logo) : 1,
        ...this.shades(active, frame),
      });
    }
    const drawn = active.length > 0 || burn;
    if (drawn) {
      // Letters read the untouched scene while they are drawn over the shaded one.
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      for (const item of active) {
        const parts = this.titles[item.title.index];
        if (item.title.kind === 'logo') this.drawLogo(item, parts, frame);
        if (item.title.kind === 'slam') this.drawSlam(item, parts);
        if (item.title.kind === 'line') this.drawLine(item, parts);
        if (item.title.kind === 'name') this.drawName(item, parts, frame);
      }
    }
    if (drawn || this.hasEmbers(frame)) {
      if (!drawn) this.copyScene();
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      this.drawEmbers(frame);
      gl.disable(gl.BLEND);
      this.swap();
    }
    const kick = Math.hypot(...lens.kick);
    if (!clean && (lens.smear + kick > 0.0008 || lens.split > 0.00005)) {
      this.fullscreen('lens', this.spare, {
        uScene: this.scene,
        uSmear: lens.smear,
        uSplit: lens.split,
        uKick: lens.kick,
      });
      this.swap();
    }
    this.makeGlow();
    this.fullscreen('final', null, {
      uLevel: this.blur[GLOW_LEVELS - 1],
      uScene: this.scene,
      uGlow: this.glow[0],
      uTight: this.tight,
      uWide: this.glow[4],
      uStreak: this.streaks[0],
      uFlash: flash,
      // Over the logo the night side of the planet stays dark: less veil, and a warm one.
      uVeil: overLogo ? [0.5, 0.4, 0.27] : [1.15, 1.11, 1.06],
      uSpill: overLogo ? 2.6 : 7,
      uFade: 1,
      uBar: cues.barAt(frame),
      uLook: clean ? 0 : 1,
      uGrain: clean ? 0 : 0.026,
      uGrainSize: this.height / 1080,
      uStreakPower: clean ? 0 : 0.012 + 0.16 * Math.min(1, flash + 6 * (lens.smear + 0.5 * kick)),
      uSize: [this.width, this.height],
      uFrame: frame,
    });
  }

  /** Labels over the hologram of a shot that has callouts, see callouts.mjs. */
  drawCallouts(frame, layers) {
    const { gl, cues } = this;
    const layer = layers.find(
      ({ clip }) => clip.callouts !== false && this.callouts.has(clip.shot),
    );
    if (!layer) return;
    const { clip, index, light } = layer;
    const canvas = this.callouts.get(clip.shot).paint(index, frame - clip.start, cues.fps);
    gl.bindTexture(gl.TEXTURE_2D, this.layer);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.fullscreen('overlay', this.scene, { uLayer: this.layer, uGain: 2.1, uLight: light });
    gl.disable(gl.BLEND);
  }

  hasEmbers(frame) {
    const { cues } = this;
    const flash = cues.flashes.find((item) => this.burnsOut(item));
    const logo = cues.titles.find((title) => title.kind === 'logo');
    return Boolean(flash && logo && frame >= flash.start && frame < logo.start);
  }

  /** A point given as parts of the picture (from the left, from the top) in shader measures. */
  placeOf([x, y]) {
    return [(x - 0.5) * this.aspect, 0.5 - y];
  }

  copyScene() {
    this.fullscreen('shade', this.spare, { uScene: this.scene, uFade: 1, ...this.shades([], 0) });
  }
}
