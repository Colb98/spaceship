import type { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Vector3 as Vector } from '@babylonjs/core/Maths/math.vector';

import { clamp, unrotateToRef } from '@/gameplay/mathUtils';

import { SAMPLE_RATE } from './dsp';
import type { Signal } from './dsp';
import { LOOPS, SOUNDS } from './sounds';
import type { LoopName, SoundName } from './sounds';

const VARIATIONS = 3;
/** Distance in metres at which a sound has lost half of its volume. */
const HALF_DISTANCE = 170;
const MAX_VOICES = 40;
/** The same sound does not start twice within this time, or it only gets louder. */
const MIN_REPEAT_SECONDS = 0.028;
/** Whole fans and cages of beams start together: one warning is enough for all of them. */
const REPEAT_SECONDS: Partial<Record<SoundName, number>> = {
  warning: 0.3,
  warningLocked: 0.25,
  beam: 0.12,
};

export interface Volumes {
  master: number;
  effects: number;
  music: number;
}

export interface PlayOptions {
  /** Place in the world. Without it the sound is in the cockpit. */
  at?: Vector3;
  volume?: number;
  rate?: number;
  /** Share sent into the reverb. */
  reverb?: number;
}

interface Loop {
  gain: GainNode;
  source: AudioBufferSourceNode;
}

/** Plays the synthesised sounds: placement around the camera, limits, reverb and mixing. */
export class AudioEngine {
  readonly context: AudioContext;
  readonly musicBus: GainNode;
  private readonly master: GainNode;
  private readonly effectsBus: GainNode;
  private readonly reverb: GainNode;
  private readonly duck: GainNode;
  private readonly buffers = new Map<string, AudioBuffer[]>();
  private readonly loops = new Map<LoopName, Loop>();
  private readonly lastPlayed = new Map<SoundName, number>();
  private readonly listenerPosition = new Vector();
  private listenerRotation: Quaternion | null = null;
  private voices = 0;
  private turn = 0;

  constructor(volumes: Volumes) {
    const context = new AudioContext({ latencyHint: 'interactive' });
    this.context = context;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 8;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.18;
    limiter.connect(context.destination);
    this.master = context.createGain();
    this.master.connect(limiter);
    this.effectsBus = context.createGain();
    this.effectsBus.connect(this.master);
    this.duck = context.createGain();
    this.duck.connect(this.master);
    this.musicBus = context.createGain();
    this.musicBus.connect(this.duck);

    const convolver = context.createConvolver();
    convolver.buffer = createImpulse(context, 2.6);
    this.reverb = context.createGain();
    this.reverb.gain.value = 0.7;
    this.reverb.connect(convolver);
    convolver.connect(this.effectsBus);
    this.setVolumes(volumes);
  }

  /** Synthesises every sound. Yields between sounds, so a loading screen can keep moving. */
  async prepare(onProgress?: (share: number) => void): Promise<void> {
    const names = Object.keys(SOUNDS) as SoundName[];
    const loops = Object.keys(LOOPS) as LoopName[];
    let done = 0;
    const next = async (): Promise<void> => {
      done++;
      onProgress?.(done / (names.length + loops.length));
      await new Promise((resolve) => setTimeout(resolve, 0));
    };
    for (const name of names) {
      const make: (variation: number) => Signal = SOUNDS[name];
      // Functions without a parameter have no variations to make.
      const count = make.length === 0 ? 1 : VARIATIONS;
      this.buffers.set(
        name,
        Array.from({ length: count }, (_, i) => this.toBuffer(make(i))),
      );
      await next();
    }
    for (const name of loops) {
      this.buffers.set(name, [this.toBuffer(LOOPS[name]())]);
      await next();
    }
  }

  /** Browsers start audio only after a click or key press. Call it from there. */
  async resume(): Promise<void> {
    if (this.context.state === 'suspended') await this.context.resume();
  }

  async suspend(): Promise<void> {
    if (this.context.state === 'running') await this.context.suspend();
  }

  setVolumes({ master, effects, music }: Volumes): void {
    const now = this.context.currentTime;
    // Squared: a slider in the middle then sounds half as loud.
    this.master.gain.setTargetAtTime(master ** 2, now, 0.03);
    this.effectsBus.gain.setTargetAtTime(effects ** 2, now, 0.03);
    this.musicBus.gain.setTargetAtTime(music ** 2 * 0.8, now, 0.03);
  }

  /** Position and attitude of the camera. */
  listen(position: Vector3, rotation: Quaternion): void {
    this.listenerPosition.copyFrom(position);
    this.listenerRotation = rotation;
  }

  play(name: SoundName, options: PlayOptions = {}): void {
    const { context } = this;
    const buffers = this.buffers.get(name);
    if (!buffers || context.state !== 'running') return;
    const now = context.currentTime;
    if (now - (this.lastPlayed.get(name) ?? -1) < (REPEAT_SECONDS[name] ?? MIN_REPEAT_SECONDS))
      return;

    let volume = options.volume ?? 1;
    let pan = 0;
    let cutoff = 20_000;
    if (options.at) {
      options.at.subtractToRef(this.listenerPosition, offset);
      const distance = offset.length();
      volume /= 1 + (distance / HALF_DISTANCE) ** 1.35;
      if (volume < 0.012) return;
      if (this.listenerRotation) unrotateToRef(offset, this.listenerRotation, offset);
      pan = clamp(offset.x / Math.max(distance, 12), -1, 1) * 0.8;
      // Far sounds lose their edge, and those behind the camera a little too.
      cutoff = 20_000 / (1 + distance / 420) / (offset.z < 0 ? 1.7 : 1);
    }
    if (this.voices >= MAX_VOICES && volume < 0.5) return;
    this.lastPlayed.set(name, now);

    const source = context.createBufferSource();
    source.buffer = buffers[this.turn++ % buffers.length] ?? null;
    source.playbackRate.value = (options.rate ?? 1) * (0.96 + 0.08 * ((this.turn * 0.618) % 1));
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const gain = context.createGain();
    gain.gain.value = volume;
    const panner = context.createStereoPanner();
    panner.pan.value = pan;
    source.connect(filter).connect(gain).connect(panner).connect(this.effectsBus);
    const wet = options.reverb ?? (options.at ? 0.25 : 0);
    if (wet > 0) {
      const send = context.createGain();
      send.gain.value = wet;
      gain.connect(send).connect(this.reverb);
    }
    this.voices++;
    source.onended = () => {
      this.voices--;
      panner.disconnect();
      gain.disconnect();
    };
    source.start();
  }

  /** Sets volume and speed of a loop, starting it when needed. */
  loop(name: LoopName, volume: number, rate = 1): void {
    const { context } = this;
    let loop = this.loops.get(name);
    if (!loop) {
      const buffer = this.buffers.get(name)?.[0];
      if (!buffer || volume <= 0) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const gain = context.createGain();
      gain.gain.value = 0;
      source.connect(gain).connect(this.effectsBus);
      source.start();
      loop = { gain, source };
      this.loops.set(name, loop);
    }
    loop.gain.gain.setTargetAtTime(volume, context.currentTime, 0.08);
    loop.source.playbackRate.setTargetAtTime(rate, context.currentTime, 0.1);
  }

  /** Lowers the music for a moment, so that a big explosion has room. */
  duckMusic(depth: number, seconds: number): void {
    const now = this.context.currentTime;
    const { gain } = this.duck;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(1 - depth, now, 0.02);
    gain.setTargetAtTime(1, now + seconds * 0.35, seconds * 0.4);
  }

  dispose(): void {
    void this.context.close();
  }

  private toBuffer(signal: Signal): AudioBuffer {
    const buffer = this.context.createBuffer(1, signal.samples.length, SAMPLE_RATE);
    buffer.copyToChannel(signal.samples, 0);
    return buffer;
  }
}

/** Dark, wide reverb tail: decaying noise that loses its treble. */
function createImpulse(context: BaseAudioContext, seconds: number): AudioBuffer {
  const length = Math.round(seconds * context.sampleRate);
  const impulse = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    let smooth = 0;
    let state = 12_345 + channel * 777;
    for (let i = 0; i < length; i++) {
      state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fffffff;
      const t = i / length;
      const white = (state / 0x7fffffff) * 2 - 1;
      smooth += (white - smooth) * (0.5 * (1 - t) ** 2 + 0.03);
      data[i] = smooth * (1 - t) ** 2.6 * Math.min(1, i / 400);
    }
  }
  return impulse;
}

const offset = new Vector();
