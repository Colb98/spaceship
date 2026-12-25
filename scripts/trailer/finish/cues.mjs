// Turns timeline.json (beats) into frames, and answers "what happens in frame f?".
// Pure: Node (finish.mjs) and the compositor page both use it. Frame 0 is the first of the film,
// `fps` frames make a second, and every event starts exactly on the frame nearest to its beat.

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));
export const smoother = (x) => clamp(x) ** 3 * (clamp(x) * (clamp(x) * 6 - 15) + 10);
export const outExpo = (x) => (x >= 1 ? 1 : 1 - 2 ** (-10 * clamp(x)));
export const outCubic = (x) => 1 - (1 - clamp(x)) ** 3;
export const mix = (a, b, t) => a + (b - a) * t;

/** Seeded number in [0, 1) for an integer pair. */
export function hash(a, b = 0) {
  let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 13), 0x27d4eb2f);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise in [-1, 1] over `x`, one curve per seed. */
export function wobble(x, seed) {
  const i = Math.floor(x);
  return mix(hash(i, seed), hash(i + 1, seed), smooth(x - i)) * 2 - 1;
}

const FULL = 16 / 9;
const barOf = (ratio) => (ratio > FULL ? (1 - FULL / ratio) / 2 : 0);

/** Seconds a title should stand still to be read: 0.8 s, longer lines 0.3 s per word. */
export function readingTime({ kind, text }) {
  // The nameplates of a run stand in one place and need no search.
  if (kind === 'name') return 0.4;
  const words = text.split(/\s+/).filter((word) => /\w/.test(word)).length;
  return Math.max(0.8, words * 0.3);
}

export class Cues {
  constructor(timeline) {
    const { fps, bpm, beats } = timeline;
    this.fps = fps;
    this.framesPerBeat = (fps * 60) / bpm;
    this.frame = (beat) => Math.round(beat * this.framesPerBeat);
    // The sound rings on after the last beat; what stands there then stays for that long.
    this.tail = timeline.tail ?? 1.5;
    this.length = Math.round(beats * this.framesPerBeat + this.tail * fps);
    const span = (item, fallback = 0) => {
      const until = item.at + (item.beats ?? fallback);
      return {
        ...item,
        start: this.frame(item.at),
        end: until >= beats ? this.length : this.frame(until),
      };
    };
    this.lastBeat = this.frame(beats);
    this.flashes = (timeline.flashes ?? []).map((flash) => span({ strength: 1, ...flash }, 1));
    this.bars = (timeline.bars ?? []).map((bar) => span(bar));
    this.titles = (timeline.titles ?? []).map((title, index) => ({ index, ...span(title) }));
    this.clips = timeline.clips
      .map((clip) => ({ from: 0, ...span(clip) }))
      .sort((a, b) => a.start - b.start);
    for (const [index, clip] of this.clips.entries()) {
      clip.index = index;
      clip.in ??= this.defaultIn(clip);
      clip.inFrames = clip.inBeats === undefined ? undefined : this.frame(clip.inBeats);
    }
    this.impacts = this.collectImpacts();
  }

  /** Hard cuts everywhere; the film opens from black, and the downbeats of the action hit. */
  defaultIn(clip) {
    if (clip.index === 0 && clip.start === 0) return 'dip';
    if (this.flashes.some((flash) => flash.start === clip.start)) return 'cut';
    if (this.barAt(clip.start) > 0.01) return 'cut';
    return Number.isInteger(clip.at / 4) || this.isNamed(clip.start) ? 'punch' : 'cut';
  }

  isNamed(frame) {
    return this.titles.some((title) => title.kind === 'name' && title.start === frame);
  }

  /** Moments that shake the camera: flashes, punched cuts and slammed titles. */
  collectImpacts() {
    const hits = new Map();
    const hit = (frame, power, shake) => {
      const old = hits.get(frame) ?? { frame, power: 0, shake: 0 };
      hits.set(frame, {
        frame,
        power: Math.max(old.power, power),
        shake: Math.max(old.shake, shake),
      });
    };
    for (const flash of this.flashes)
      hit(flash.start, 0.75 * Math.min(1, flash.strength), flash.strength > 1 ? 1.2 : 0.8);
    for (const clip of this.clips) {
      if (clip.in !== 'punch') continue;
      const strong = Number.isInteger(clip.at / 4) || !this.isNamed(clip.start);
      hit(clip.start, strong ? 0.55 : 0.36, strong ? 0.35 : 0.2);
    }
    for (const title of this.titles) if (title.kind === 'slam') hit(title.start, 1, 1);
    return [...hits.values()].sort((a, b) => a.frame - b.frame);
  }

  /** Height of one letterbox bar as a part of the picture height. */
  barAt(frame) {
    let height = 0;
    for (const bar of this.bars) {
      if (frame < bar.start) break;
      const goal = barOf(bar.ratio);
      const frames = bar.end - bar.start;
      const t = frames > 0 ? (frame - bar.start + 1) / frames : 1;
      height = mix(height, goal, frames > this.fps / 3 ? smoother(t) : outExpo(t));
    }
    return height;
  }

  clipAt(frame) {
    return this.clips.findLast((clip) => clip.start <= frame && frame < clip.end);
  }

  /**
   * The footage seen in a frame: `{clip, index}`, or undefined where the film is black. Where
   * `beyond` is set the film outlasts the shot, and its last picture may stand still.
   */
  footageAt(frame) {
    const clip = this.clipAt(frame);
    if (clip)
      return { clip, index: clip.from + frame - clip.start, beyond: frame >= this.lastBeat };
    // A white-out burns the picture away that stood before it.
    const burn = this.burnAt(frame);
    const last = burn && this.clipAt(burn.flash.start - 1);
    return last && { clip: last, index: last.from + frame - last.start, beyond: true };
  }

  /** The white-out (a flash stronger than 1) that is under way. */
  burnAt(frame) {
    const flash = this.flashes.find(
      (item) => item.strength > 1 && item.start <= frame && frame < item.end,
    );
    return (
      flash && {
        flash,
        progress: (frame - flash.start) / (flash.end - flash.start),
        frames: frame - flash.start,
      }
    );
  }

  /** Exposure of all ordinary flashes and of flashed cuts, 0 without any. */
  flashAt(frame) {
    let sum = 0;
    const add = (start, strength, seconds) => {
      const t = (frame - start) / this.fps;
      if (t >= 0) sum += strength * Math.exp(-t / seconds) * (1 - smooth((t - 0.5) / 0.4));
    };
    for (const flash of this.flashes)
      if (flash.strength <= 1)
        add(flash.start, flash.strength, 0.055 + 0.055 * flash.strength * (flash.beats ?? 1));
    for (const clip of this.clips) if (clip.in === 'flash') add(clip.start, 0.4, 0.05);
    return sum;
  }

  /** Brightness of the footage around cuts that go through black, 1 elsewhere. */
  dipAt(frame) {
    let light = 1;
    for (const clip of this.clips) {
      if (clip.in !== 'dip') continue;
      const rise = clip.inFrames ?? this.frame(clip.start === 0 ? 2 : 1);
      const fall = clip.start === 0 ? 0 : Math.round(rise * 0.6);
      if (frame >= clip.start && frame < clip.start + rise)
        light *= smooth((frame - clip.start) / rise);
      else if (frame < clip.start && frame >= clip.start - fall)
        light *= smooth((clip.start - 1 - frame) / fall);
    }
    return light;
  }

  /** Whip pan: how far the picture is displaced, and how far it moves while the shutter is open. */
  whipAt(frame) {
    for (const clip of this.clips) {
      if (clip.in !== 'whip') continue;
      const half = Math.max(3, Math.round((clip.inFrames ?? 12) / 2));
      const t = frame - clip.start;
      if (t < -half || t >= half + 2) continue;
      const side = hash(clip.index, 77) < 0.5 ? -1 : 1;
      const place = (x) =>
        x < 0 ? 0.55 * clamp((x + half) / half) ** 3 : -0.55 * (1 - clamp(x / (half + 2))) ** 3;
      return { offset: side * place(t), smear: side * 0.62 * Math.abs(place(t)) };
    }
    return { offset: 0, smear: 0 };
  }

  /** Camera reaction to impacts: zoom, radial smear, colour split and shake (picture heights). */
  lensAt(frame) {
    const lens = { zoom: 0, smear: 0, split: 0, x: 0, y: 0, roll: 0 };
    for (const { frame: start, power, shake } of this.impacts) {
      const n = frame - start;
      if (n < 0 || n > this.fps) continue;
      const t = n / this.fps;
      const snap = Math.exp(-t / 0.036);
      lens.zoom += power * 0.075 * Math.exp(-t / 0.055);
      lens.smear += power * 0.085 * snap;
      lens.split += power * 0.0085 * Math.exp(-t / 0.06);
      const size = shake * 0.0125 * Math.exp(-t / 0.13) * (1 - smooth((t - 0.55) / 0.4));
      lens.x += size * wobble(t * 23, start * 3 + 1);
      lens.y += size * wobble(t * 27, start * 3 + 2);
      lens.roll += size * 0.35 * wobble(t * 19, start * 3 + 3);
    }
    return lens;
  }

  titlesAt(frame) {
    return this.titles
      .filter((title) => title.start <= frame && frame < title.end)
      .map((title) => ({
        title,
        frames: frame - title.start,
        time: (frame - title.start) / this.fps,
        length: (title.end - title.start) / this.fps,
      }));
  }

  /** What a contact sheet writes under a frame. */
  label(frame) {
    const beat = Math.round((frame / this.framesPerBeat) * 8) / 8;
    const shot = this.footageAt(frame);
    return `${beat}  ${shot ? shot.clip.shot : 'black'}  #${frame}`;
  }

  /** Lines about titles that are too short to read or do not end on a cut or beat. */
  review() {
    const notes = [];
    for (const title of this.titles) {
      const { settled } = titleTimes(title, (title.end - title.start) / this.fps);
      const need = readingTime(title);
      notes.push(
        `${settled + 1e-3 < need ? 'SHORT' : 'ok   '} ${title.kind.padEnd(5)} at ${String(title.at).padEnd(6)}` +
          ` settled ${settled.toFixed(2)} s of ${need.toFixed(2)} s needed  ${title.text.replaceAll('\n', ' / ')}`,
      );
    }
    return notes;
  }
}

/** How long a title takes to appear and to leave, in seconds, and how long it stands between. */
export function titleTimes(title, length) {
  if (title.kind === 'slam') return { enter: 0.05, leave: 0, settled: length - 0.05 };
  if (title.kind === 'name') return { enter: 0.05, leave: 0, settled: length - 0.05 };
  if (title.kind === 'logo') {
    const enter = Math.min(0.9, length * 0.24);
    const leave = Math.min(1.35, length * 0.28);
    // The line under the logo is what has to be read; see drawSubline.
    return { enter, leave, settled: length - enter - leave * 0.6 };
  }
  // A line with many words for its time appears and leaves more quickly.
  const hurried = length * 0.7 < readingTime(title);
  const enter = Math.min(0.55, length * (hurried ? 0.2 : 0.3));
  const leave = Math.min(0.36, length * (hurried ? 0.14 : 0.2));
  // The word is legible well before the last letter has come to rest.
  return { enter, leave, settled: length - enter * 0.6 - leave * 0.6 };
}
