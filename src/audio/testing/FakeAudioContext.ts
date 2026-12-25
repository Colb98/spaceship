/** Stands in for the audio of a browser: tests hear what would have been played, and when. */

/** One recording that was started. */
export interface Playing {
  /** Address of the recording. */
  url: string;
  startsAt: number;
  endsAt: number;
}

const SECONDS = 1.5;

class FakeParam {
  value = 0;
  setValueAtTime(value: number): this {
    this.value = value;
    return this;
  }
  setTargetAtTime(value: number): this {
    this.value = value;
    return this;
  }
  cancelScheduledValues(): this {
    return this;
  }
}

class FakeNode {
  readonly gain = new FakeParam();
  readonly frequency = new FakeParam();
  readonly Q = new FakeParam();
  readonly pan = new FakeParam();
  readonly playbackRate = new FakeParam();
  readonly threshold = new FakeParam();
  readonly knee = new FakeParam();
  readonly ratio = new FakeParam();
  readonly attack = new FakeParam();
  readonly release = new FakeParam();
  buffer: { url?: string; duration: number } | null = null;
  loop = false;
  onended: (() => void) | null = null;
  playing: Playing | null = null;

  constructor(private readonly context: FakeAudioContext) {}

  connect(target: FakeNode): FakeNode {
    return target;
  }

  disconnect(): void {
    // Nothing was ever connected.
  }

  start(when = 0): void {
    const startsAt = Math.max(when, this.context.currentTime);
    const { url = '', duration = 0 } = this.buffer ?? {};
    const seconds = this.loop ? Infinity : duration / Math.max(0.1, this.playbackRate.value);
    this.playing = { url, startsAt, endsAt: startsAt + seconds };
    this.context.sources.add(this);
    this.context.played.push(this.playing);
  }

  stop(when = 0): void {
    if (this.playing) this.playing.endsAt = Math.max(when, this.context.currentTime);
  }
}

export class FakeAudioContext {
  readonly sampleRate = 44_100;
  readonly destination = new FakeNode(this);
  readonly played: Playing[] = [];
  readonly sources = new Set<FakeNode>();
  state = 'running';
  currentTime = 0;

  createGain = (): FakeNode => new FakeNode(this);
  createBiquadFilter = (): FakeNode => new FakeNode(this);
  createStereoPanner = (): FakeNode => new FakeNode(this);
  createConvolver = (): FakeNode => new FakeNode(this);
  createDynamicsCompressor = (): FakeNode => new FakeNode(this);
  createBufferSource = (): FakeNode => new FakeNode(this);
  createBuffer = (): { getChannelData: () => number[] } => ({ getChannelData: () => [] });
  decodeAudioData = (url: unknown): Promise<object> =>
    Promise.resolve({ url: String(url), duration: SECONDS });

  /** Lets time pass and ends what has played to its end. */
  advance(seconds: number): void {
    this.currentTime += seconds;
    for (const source of this.sources) {
      if (!source.playing || source.playing.endsAt > this.currentTime) continue;
      this.sources.delete(source);
      source.onended?.();
    }
  }

  close(): Promise<void> {
    return Promise.resolve();
  }
}

/** Puts the fake in the place of the real thing. Files are not read: their address is enough. */
export function installFakeAudio(): FakeAudioContext {
  const context = new FakeAudioContext();
  Object.assign(globalThis, {
    // Whoever calls it with `new` gets the object that it returns.
    AudioContext: function createContext() {
      return context;
    },
    fetch: (url: string) => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(url) }),
  });
  return context;
}

/** `iceBreak` for `/assets/audio/effects/iceBreak_2.mp3`. */
export const nameOf = (url: string): string =>
  url.slice(url.lastIndexOf('/') + 1).replace(/(_\d+)?\.mp3.*$/, '');
