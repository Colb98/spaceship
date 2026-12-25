import { Rng } from '@/core/Rng';

/** Sample rate of all synthesised sounds. */
export const SAMPLE_RATE = 44_100;

/** A mono sound under construction. Each method changes it in place and returns it. */
export class Signal {
  constructor(readonly samples: Float32Array<ArrayBuffer>) {}

  static silence(seconds: number): Signal {
    return new Signal(new Float32Array(Math.ceil(seconds * SAMPLE_RATE)));
  }

  /** Oscillator whose frequency follows a function of time. */
  static tone(
    seconds: number,
    frequency: number | ((t: number) => number),
    shape: 'sine' | 'saw' | 'square' | 'triangle' = 'sine',
    phase = 0,
  ): Signal {
    const signal = Signal.silence(seconds);
    let p = phase;
    for (let i = 0; i < signal.samples.length; i++) {
      const f = typeof frequency === 'number' ? frequency : frequency(i / SAMPLE_RATE);
      p += f / SAMPLE_RATE;
      const x = p - Math.floor(p);
      signal.samples[i] =
        shape === 'sine'
          ? Math.sin(x * 2 * Math.PI)
          : shape === 'saw'
            ? 2 * x - 1
            : shape === 'square'
              ? x < 0.5
                ? 1
                : -1
              : 1 - 4 * Math.abs(x - 0.5);
    }
    return signal;
  }

  static noise(seconds: number, seed: string): Signal {
    const signal = Signal.silence(seconds);
    const rng = new Rng(`audio/${seed}`);
    for (let i = 0; i < signal.samples.length; i++) signal.samples[i] = rng.next() * 2 - 1;
    return signal;
  }

  /** Sparse clicks: crackling fire, sparks, gravel. */
  static crackle(seconds: number, perSecond: (t: number) => number, seed: string): Signal {
    const signal = Signal.silence(seconds);
    const rng = new Rng(`audio/${seed}`);
    for (let i = 0; i < signal.samples.length; i++) {
      if (rng.next() * SAMPLE_RATE < perSecond(i / SAMPLE_RATE)) {
        signal.samples[i] = (rng.next() * 2 - 1) * (0.3 + 0.7 * rng.next());
      }
    }
    return signal;
  }

  gain(amount: number | ((t: number) => number)): this {
    for (let i = 0; i < this.samples.length; i++) {
      const g = typeof amount === 'number' ? amount : amount(i / SAMPLE_RATE);
      this.samples[i] = (this.samples[i] ?? 0) * g;
    }
    return this;
  }

  /** Short attack, then an exponential fade: `decay` seconds down to 37%. */
  envelope(attack: number, decay: number, hold = 0): this {
    return this.gain((t) =>
      t < attack ? t / attack : t < attack + hold ? 1 : Math.exp(-(t - attack - hold) / decay),
    );
  }

  add(other: Signal, level = 1, at = 0): this {
    const start = Math.round(at * SAMPLE_RATE);
    const end = Math.min(this.samples.length, start + other.samples.length);
    for (let i = Math.max(0, start); i < end; i++) {
      this.samples[i] = (this.samples[i] ?? 0) + (other.samples[i - start] ?? 0) * level;
    }
    return this;
  }

  multiply(other: Signal): this {
    for (let i = 0; i < this.samples.length; i++) {
      this.samples[i] = (this.samples[i] ?? 0) * (other.samples[i] ?? 0);
    }
    return this;
  }

  lowpass(cutoff: number | ((t: number) => number), q = 0.7): this {
    return this.filter('low', cutoff, q);
  }

  highpass(cutoff: number | ((t: number) => number), q = 0.7): this {
    return this.filter('high', cutoff, q);
  }

  bandpass(cutoff: number | ((t: number) => number), q = 1): this {
    return this.filter('band', cutoff, q);
  }

  /** Soft clipping: adds weight and makes loud sounds feel loud. */
  saturate(drive: number): this {
    const scale = 1 / Math.tanh(drive);
    for (let i = 0; i < this.samples.length; i++) {
      this.samples[i] = Math.tanh((this.samples[i] ?? 0) * drive) * scale;
    }
    return this;
  }

  /** Scales the loudest sample to `peak` and fades the last milliseconds to silence. */
  finish(peak = 0.9): this {
    let max = 1e-9;
    for (const sample of this.samples) max = Math.max(max, Math.abs(sample));
    const fade = Math.min(this.samples.length, Math.round(0.012 * SAMPLE_RATE));
    const scale = peak / max;
    const { length } = this.samples;
    for (let i = 0; i < length; i++) {
      const tail = Math.min(1, (length - 1 - i) / fade);
      this.samples[i] = (this.samples[i] ?? 0) * scale * tail;
    }
    return this;
  }

  /** Makes the end run into the start, for sounds that repeat without a click. */
  loop(overlap: number): Signal {
    const n = Math.round(overlap * SAMPLE_RATE);
    const length = this.samples.length - n;
    const out = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      const own = this.samples[i] ?? 0;
      if (i >= n) out[i] = own;
      else {
        const t = i / n;
        out[i] = own * Math.sqrt(t) + (this.samples[length + i] ?? 0) * Math.sqrt(1 - t);
      }
    }
    return new Signal(out);
  }

  /** State variable filter: stable while its cutoff sweeps. */
  private filter(
    mode: 'low' | 'high' | 'band',
    cutoff: number | ((t: number) => number),
    q: number,
  ): this {
    let low = 0;
    let band = 0;
    const damping = 1 / q;
    for (let i = 0; i < this.samples.length; i++) {
      const f = typeof cutoff === 'number' ? cutoff : cutoff(i / SAMPLE_RATE);
      const g = Math.tan((Math.PI * Math.min(Math.max(f, 10), SAMPLE_RATE * 0.45)) / SAMPLE_RATE);
      const input = this.samples[i] ?? 0;
      const high = (input - low - (damping + g) * band) / (1 + g * (damping + g));
      const newBand = band + g * high;
      const newLow = low + g * newBand;
      band = newBand + g * high;
      low = newLow + g * newBand;
      this.samples[i] = mode === 'low' ? newLow : mode === 'high' ? high : newBand;
    }
    return this;
  }
}

/** Exponential glide between two frequencies. */
export function glide(from: number, to: number, seconds: number): (t: number) => number {
  const ratio = Math.log(to / from);
  return (t) => from * Math.exp(ratio * Math.min(1, t / seconds));
}
