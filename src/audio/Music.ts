import type { AudioEngine } from './AudioEngine';
import { glide, SAMPLE_RATE, Signal } from './dsp';

/** Mood of a chapter: root note (Hz), chords as scale steps in semitones, and tempo. */
export interface MusicTheme {
  root: number;
  chords: readonly (readonly number[])[];
  beatsPerMinute: number;
  /** Notes of the arpeggio, as positions in the current chord. */
  pattern: readonly number[];
  brightness: number;
}

/** 0 = travelling, 1 = fighting, 2 = boss. Layers come in and out with it. */
export type Intensity = 0 | 1 | 2;

const LOOK_AHEAD_SECONDS = 0.25;
const STEPS_PER_BAR = 16;
const BARS_PER_CHORD = 2;

const MINOR = [0, 7, 12, 15, 19] as const;
const chord = (shift: number, shape: readonly number[] = MINOR): number[] =>
  shape.map((note) => note + shift);

/** One theme per chapter: the same instruments, but another key, harmony and pulse. */
export const THEMES: Readonly<Record<number, MusicTheme>> = {
  1: {
    root: 55,
    chords: [
      chord(0),
      chord(-4, [0, 7, 12, 16, 19]),
      chord(3, [0, 7, 12, 16, 19]),
      chord(-2, [0, 7, 12, 16, 19]),
    ],
    beatsPerMinute: 104,
    pattern: [0, 2, 3, 4, 3, 2, 4, 3],
    brightness: 1,
  },
  2: {
    root: 49,
    chords: [
      chord(0, [0, 7, 14, 15, 22]),
      chord(-4, [0, 7, 11, 16, 19]),
      chord(-7, [0, 7, 12, 15, 22]),
      chord(1, [0, 7, 11, 16, 18]),
    ],
    beatsPerMinute: 92,
    pattern: [4, 2, 3, 0, 4, 3, 2, 0],
    brightness: 0.8,
  },
  3: {
    root: 58.27,
    chords: [chord(0), chord(1, [0, 7, 12, 16, 19]), chord(0), chord(-2)],
    beatsPerMinute: 118,
    pattern: [0, 0, 2, 0, 3, 0, 2, 1],
    brightness: 1.15,
  },
  4: {
    root: 46.25,
    chords: [
      chord(0, [0, 6, 12, 15, 18]),
      chord(3, [0, 6, 12, 15, 21]),
      chord(-1, [0, 7, 12, 14, 20]),
      chord(-3, [0, 6, 12, 15, 18]),
    ],
    beatsPerMinute: 88,
    pattern: [0, 3, 1, 4, 2, 4, 1, 3],
    brightness: 0.7,
  },
  5: {
    root: 65.41,
    chords: [
      chord(0, [0, 7, 14, 16, 23]),
      chord(2, [0, 7, 12, 16, 21]),
      chord(-3, [0, 7, 14, 15, 22]),
      chord(-5, [0, 7, 14, 16, 23]),
    ],
    beatsPerMinute: 110,
    pattern: [4, 3, 2, 3, 4, 2, 1, 2],
    brightness: 1.35,
  },
  6: {
    root: 43.65,
    chords: [chord(0), chord(-2), chord(-5), chord(-4, [0, 7, 12, 16, 19])],
    beatsPerMinute: 84,
    pattern: [0, 2, 1, 2, 0, 3, 1, 2],
    brightness: 0.65,
  },
  7: {
    root: 51.91,
    chords: [chord(0), chord(5), chord(-4, [0, 7, 12, 16, 19]), chord(7)],
    beatsPerMinute: 126,
    pattern: [0, 2, 4, 2, 3, 2, 4, 1],
    brightness: 1.1,
  },
  8: {
    root: 61.74,
    chords: [
      chord(0, [0, 7, 13, 15, 19]),
      chord(4, [0, 7, 12, 15, 19]),
      chord(-4, [0, 7, 12, 16, 20]),
      chord(2, [0, 6, 12, 15, 18]),
    ],
    beatsPerMinute: 114,
    pattern: [0, 4, 1, 3, 2, 4, 0, 3],
    brightness: 1.05,
  },
  9: {
    root: 48.99,
    chords: [chord(0), chord(0, [0, 5, 12, 17, 20]), chord(-4, [0, 7, 12, 16, 19]), chord(-5)],
    beatsPerMinute: 128,
    pattern: [0, 0, 3, 0, 2, 0, 3, 4],
    brightness: 1.1,
  },
  10: {
    root: 41.2,
    chords: [
      chord(0),
      chord(1, [0, 7, 12, 16, 19]),
      chord(-4, [0, 7, 12, 16, 19]),
      chord(-1, [0, 6, 12, 15, 18]),
    ],
    beatsPerMinute: 132,
    pattern: [0, 3, 2, 4, 1, 3, 2, 4],
    brightness: 1.2,
  },
};

/** Endless music built from the theme of the chapter. It follows the fight without a break. */
export class Music {
  private theme: MusicTheme = THEMES[1] ?? {
    root: 55,
    chords: [[0]],
    beatsPerMinute: 100,
    pattern: [0],
    brightness: 1,
  };
  private readonly layers: Record<'pad' | 'arp' | 'bass' | 'drums' | 'lead', GainNode>;
  private readonly output: GainNode;
  private readonly kick: AudioBuffer;
  private readonly snare: AudioBuffer;
  private readonly hat: AudioBuffer;
  private readonly echo: DelayNode;
  private intensity: Intensity = 0;
  private step = 0;
  private nextStepAt = 0;
  private isPlaying = false;

  constructor(private readonly audio: AudioEngine) {
    const { context } = audio;
    this.output = context.createGain();
    this.output.gain.value = 0;
    this.output.connect(audio.musicBus);
    const layer = (): GainNode => {
      const gain = context.createGain();
      gain.gain.value = 0;
      gain.connect(this.output);
      return gain;
    };
    this.layers = { pad: layer(), arp: layer(), bass: layer(), drums: layer(), lead: layer() };
    this.echo = context.createDelay(2);
    const feedback = context.createGain();
    feedback.gain.value = 0.42;
    const wet = context.createGain();
    wet.gain.value = 0.35;
    this.layers.arp.connect(this.echo);
    this.layers.lead.connect(this.echo);
    this.echo.connect(feedback).connect(this.echo);
    this.echo.connect(wet).connect(this.output);

    this.kick = toBuffer(
      context,
      Signal.tone(0.42, glide(150, 42, 0.09))
        .envelope(0.001, 0.13)
        .saturate(1.8)
        .finish(0.95),
    );
    this.snare = toBuffer(
      context,
      Signal.noise(0.3, 'snare')
        .bandpass(1700, 0.6)
        .envelope(0.001, 0.07)
        .add(Signal.tone(0.3, glide(230, 160, 0.05)).envelope(0.001, 0.05), 0.8)
        .saturate(1.6)
        .finish(0.7),
    );
    this.hat = toBuffer(
      context,
      Signal.noise(0.07, 'hat').highpass(7500).envelope(0.001, 0.016).finish(0.35),
    );
  }

  play(theme: MusicTheme): void {
    const { context } = this.audio;
    this.theme = theme;
    this.echo.delayTime.value = (60 / theme.beatsPerMinute) * 0.75;
    if (!this.isPlaying) {
      this.isPlaying = true;
      this.step = 0;
      this.nextStepAt = context.currentTime + 0.1;
    }
    this.output.gain.setTargetAtTime(1, context.currentTime, 0.6);
    this.setIntensity(this.intensity);
  }

  stop(): void {
    this.output.gain.setTargetAtTime(0, this.audio.context.currentTime, 0.5);
    this.isPlaying = false;
  }

  setIntensity(intensity: Intensity): void {
    this.intensity = intensity;
    const now = this.audio.context.currentTime;
    const levels = [
      { pad: 0.5, arp: 0.12, bass: 0.1, drums: 0, lead: 0 },
      { pad: 0.36, arp: 0.2, bass: 0.42, drums: 0.5, lead: 0 },
      { pad: 0.34, arp: 0.24, bass: 0.5, drums: 0.68, lead: 0.2 },
    ][intensity];
    if (!levels) return;
    for (const name of Object.keys(this.layers) as (keyof typeof levels)[]) {
      // Fights begin at once but fade out slowly.
      const seconds = levels[name] > this.layers[name].gain.value ? 0.35 : 1.8;
      this.layers[name].gain.setTargetAtTime(levels[name], now, seconds);
    }
  }

  /** Schedules the notes that are due soon. Call it every frame. */
  update(): void {
    const { context } = this.audio;
    if (!this.isPlaying || context.state !== 'running') return;
    // After a pause of the tab the past is skipped instead of played all at once.
    if (this.nextStepAt < context.currentTime - 0.5) this.nextStepAt = context.currentTime + 0.05;
    while (this.nextStepAt < context.currentTime + LOOK_AHEAD_SECONDS) {
      this.playStep(this.step, this.nextStepAt);
      this.nextStepAt += 60 / this.theme.beatsPerMinute / 4;
      this.step++;
    }
  }

  private playStep(step: number, at: number): void {
    const { theme, intensity } = this;
    const beat = 60 / theme.beatsPerMinute;
    const inBar = step % STEPS_PER_BAR;
    const bar = Math.floor(step / STEPS_PER_BAR);
    const notes = theme.chords[Math.floor(bar / BARS_PER_CHORD) % theme.chords.length] ?? [0];
    const frequency = (note: number, octave = 0): number => theme.root * 2 ** (octave + note / 12);

    if (step % (STEPS_PER_BAR * BARS_PER_CHORD) === 0) {
      const seconds = beat * 4 * BARS_PER_CHORD;
      for (const note of notes) this.pad(frequency(note, 1), at, seconds);
    }
    if (step % 2 === 0) {
      const index = theme.pattern[(step / 2) % theme.pattern.length] ?? 0;
      const lift = bar % 4 === 3 && inBar >= 8 ? 1 : 0;
      this.pluck(frequency(notes[index % notes.length] ?? 0, 3 + lift), at, beat * 0.5);
    }
    if (intensity === 0) {
      if (inBar === 0) this.bass(frequency(notes[0] ?? 0), at, beat * 3.5);
      return;
    }
    if (inBar % 4 !== 0 || inBar === 0) this.bass(frequency(notes[0] ?? 0), at, beat * 0.22);
    if (inBar % 4 === 0) this.hit(this.kick, at, 1);
    if (inBar === 4 || inBar === 12) this.hit(this.snare, at, 0.75);
    if (inBar % 2 === 0 || intensity === 2) this.hit(this.hat, at, inBar % 4 === 2 ? 0.8 : 0.4);
    if (intensity === 2) {
      if (inBar === 14 || (bar % 4 === 3 && inBar === 15)) this.hit(this.snare, at, 0.4);
      const melody = [0, 6, 10][Math.floor(inBar / 6)] ?? 0;
      if (inBar === melody) {
        const note = notes[(bar + melody) % notes.length] ?? 0;
        this.lead(frequency(note, 2), at, beat * 1.4);
      }
    }
  }

  private pad(frequency: number, at: number, seconds: number): void {
    const { context } = this.audio;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(300 * this.theme.brightness, at);
    filter.frequency.linearRampToValueAtTime(1300 * this.theme.brightness, at + seconds * 0.5);
    filter.frequency.linearRampToValueAtTime(300 * this.theme.brightness, at + seconds);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.075, at + seconds * 0.25);
    gain.gain.setValueAtTime(0.075, at + seconds * 0.8);
    gain.gain.linearRampToValueAtTime(0, at + seconds * 1.15);
    filter.connect(gain).connect(this.layers.pad);
    for (const detune of [-9, 0, 8]) {
      this.oscillator('sawtooth', frequency, detune, at, seconds * 1.15, filter);
    }
  }

  private pluck(frequency: number, at: number, seconds: number): void {
    const { context } = this.audio;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 5;
    filter.frequency.setValueAtTime(3200 * this.theme.brightness, at);
    filter.frequency.exponentialRampToValueAtTime(420, at + seconds);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.22, at + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0008, at + seconds * 1.6);
    filter.connect(gain).connect(this.layers.arp);
    this.oscillator('square', frequency, 0, at, seconds * 1.7, filter);
  }

  private bass(frequency: number, at: number, seconds: number): void {
    const { context } = this.audio;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 3;
    filter.frequency.setValueAtTime(900 * this.theme.brightness, at);
    filter.frequency.exponentialRampToValueAtTime(140, at + Math.min(seconds, 0.4));
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.5, at + 0.01);
    gain.gain.setTargetAtTime(0, at + seconds, 0.05);
    filter.connect(gain).connect(this.layers.bass);
    this.oscillator('sawtooth', frequency, 0, at, seconds + 0.3, filter);
    this.oscillator('sine', frequency, 0, at, seconds + 0.3, filter);
  }

  private lead(frequency: number, at: number, seconds: number): void {
    const { context } = this.audio;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2100 * this.theme.brightness;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.3, at + 0.05);
    gain.gain.setTargetAtTime(0, at + seconds * 0.7, seconds * 0.2);
    filter.connect(gain).connect(this.layers.lead);
    this.oscillator('sawtooth', frequency, -6, at, seconds * 1.6, filter);
    this.oscillator('sawtooth', frequency, 7, at, seconds * 1.6, filter);
  }

  private oscillator(
    type: OscillatorType,
    frequency: number,
    detune: number,
    at: number,
    seconds: number,
    target: AudioNode,
  ): void {
    const oscillator = this.audio.context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    oscillator.detune.value = detune;
    oscillator.connect(target);
    oscillator.start(at);
    oscillator.stop(at + seconds);
  }

  private hit(buffer: AudioBuffer, at: number, volume: number): void {
    const { context } = this.audio;
    const source = context.createBufferSource();
    source.buffer = buffer;
    const gain = context.createGain();
    gain.gain.value = volume;
    source.connect(gain).connect(this.layers.drums);
    source.start(at);
  }
}

function toBuffer(context: BaseAudioContext, signal: Signal): AudioBuffer {
  const buffer = context.createBuffer(1, signal.samples.length, SAMPLE_RATE);
  buffer.copyToChannel(signal.samples, 0);
  return buffer;
}
