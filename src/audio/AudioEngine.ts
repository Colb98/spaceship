import type { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Vector3 as Vector } from '@babylonjs/core/Maths/math.vector';

import { clamp, unrotateToRef } from '@/gameplay/mathUtils';

import { createRepeating, decode, effectUrls, loopUrl, repeatOf } from './recordings';
import { INSTRUMENTS, loopsOf, soundsOf } from './sounds';
import type { LoopName, SoundName, SoundTheme } from './sounds';

/** Distance in metres at which a sound has lost half of its volume. */
const HALF_DISTANCE = 170;
const MAX_VOICES = 40;
/** The same sound at most this many times at once: a swarm is not louder than its first ships. */
const MAX_ALIKE = 7;
/** Balance measured with `scripts/listen.mjs`: fights near -19 LUFS, music a little below effects. */
const MASTER_GAIN = 1.35;
const MUSIC_GAIN = 1.45;
/** The same sound does not start twice within this time, or it only gets louder. */
const MIN_REPEAT_SECONDS = 0.028;
/** Whole fans and cages of beams start together: one warning is enough for all of them. */
const REPEAT_SECONDS: Partial<Record<SoundName, number>> = {
  warning: 0.3,
  warningLocked: 0.25,
  beam: 0.12,
  beamHeavy: 0.2,
  threadBeam: 0.2,
  arc: 0.16,
  thunderNear: 0.35,
  thunderFar: 0.35,
  blastElectric: 0.1,
  blastRift: 0.12,
  blastPlasma: 0.12,
  blastImpact: 0.14,
  fleshBurst: 0.08,
  iceBreak: 0.07,
  hitFlesh: 0.05,
  domeHit: 0.06,
  iceSpine: 0.07,
  crystalShard: 0.07,
  flak: 0.07,
  splinters: 0.1,
  crystalBurst: 0.12,
  crystalRing: 0.25,
  tentacleHit: 0.12,
  tentacleRise: 0.3,
  sporePuff: 0.2,
  portalPass: 0.12,
  portalOpen: 0.25,
  portalClose: 0.25,
  blink: 0.12,
  cageRise: 1.2,
  wallRise: 0.35,
  siegeFire: 0.2,
  // An empty tank lets the afterburner cough: that is one start, not ten.
  boost: 0.8,
  spotted: 1.5,
  leviathanVoice: 5,
  leviathanRush: 3,
  slowIn: 6,
  slowOut: 6,
  cough: 4,
  slingshot: 2,
  valveOpen: 0.4,
  valveClose: 0.4,
  radio: 0.5,
  objective: 1.5,
};
/** Pitch of a voice or an instrument stays as recorded; everything else varies a little. */
const VARIATION = 0.08;

/** Cut-off of the world outside when nothing muffles it, and when everything does. */
const CLEAR_HZ = 20_000;
const MUFFLED_HZ = 420;
/** What a red warning takes off everything else, and for how long: it must cut through. */
const WARNING_ROOM = { gain: 0.48, seconds: 0.6 } as const;
/** A loop nobody asks for has faded out after this time and gives its voice back. */
const LOOP_REST_SECONDS = 1.2;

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
  /** Seconds until it is heard, for thunder and echoes. */
  delay?: number;
  /** Metres at which half of the volume is left. Giants are heard from further away. */
  reach?: number;
}

interface Loop {
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  panner: StereoPannerNode;
  /** What was asked for in the present frame. */
  volume: number;
  rate: number;
  pan: number;
  cutoff: number;
  /** Time of the audio clock at which somebody last wanted to hear it. */
  heardAt: number;
}

/** Plays the recorded sounds: placement around the camera, limits, reverb and mixing. */
export class AudioEngine {
  readonly context: AudioContext;
  readonly musicBus: GainNode;
  private readonly master: GainNode;
  /** Everything but the music. The world outside goes through `veil` first. */
  private readonly effectsBus: GainNode;
  private readonly worldBus: GainNode;
  private readonly veil: BiquadFilterNode;
  private readonly reverb: GainNode;
  private readonly duck: GainNode;
  private readonly buffers = new Map<SoundName | LoopName, AudioBuffer[]>();
  private readonly loading = new Map<SoundName | LoopName, Promise<void>>();
  private readonly loops = new Map<LoopName, Loop>();
  private readonly lastPlayed = new Map<SoundName, number>();
  private readonly alike = new Map<SoundName, number>();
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
    this.veil = context.createBiquadFilter();
    this.veil.type = 'lowpass';
    this.veil.frequency.value = CLEAR_HZ;
    this.veil.Q.value = 0.4;
    this.veil.connect(this.effectsBus);
    this.worldBus = context.createGain();
    this.worldBus.connect(this.veil);
    this.duck = context.createGain();
    this.duck.connect(this.master);
    this.musicBus = context.createGain();
    this.musicBus.connect(this.duck);

    const convolver = context.createConvolver();
    convolver.buffer = createImpulse(context, 2.6);
    this.reverb = context.createGain();
    this.reverb.gain.value = 0.7;
    this.reverb.connect(convolver);
    convolver.connect(this.worldBus);
    this.setVolumes(volumes);
  }

  /**
   * Loads and decodes the sounds of these themes and forgets those of all others. A sound that
   * is not there yet stays silent.
   */
  async prepare(themes: readonly SoundTheme[] = ['core']): Promise<void> {
    const { buffers, loading } = this;
    const wanted = new Map<SoundName | LoopName, readonly string[]>();
    for (const theme of themes) {
      for (const name of soundsOf(theme)) wanted.set(name, effectUrls(name));
      for (const name of loopsOf(theme)) {
        const url = loopUrl(name);
        wanted.set(name, url === undefined ? [] : [url]);
      }
    }
    for (const name of loading.keys()) {
      if (wanted.has(name)) continue;
      loading.delete(name);
      buffers.delete(name);
    }
    for (const [name, urls] of wanted) {
      if (loading.has(name)) continue;
      const load = Promise.all(urls.map((url) => decode(this.context, url))).then((decoded) => {
        // Meanwhile another mission may have begun that does not need it.
        if (loading.get(name) === load) buffers.set(name, decoded);
      });
      loading.set(name, load);
    }
    await Promise.all(loading.values());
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
    this.master.gain.setTargetAtTime(master ** 2 * MASTER_GAIN, now, 0.03);
    this.effectsBus.gain.setTargetAtTime(effects ** 2, now, 0.03);
    this.musicBus.gain.setTargetAtTime(music ** 2 * MUSIC_GAIN, now, 0.03);
  }

  /** Position and attitude of the camera. */
  listen(position: Vector3, rotation: Quaternion): void {
    this.listenerPosition.copyFrom(position);
    this.listenerRotation = rotation;
  }

  /** Dulls the world outside, from 0 to 1. The instruments of the cockpit stay clear. */
  muffle(amount: number): void {
    const hertz = CLEAR_HZ * (MUFFLED_HZ / CLEAR_HZ) ** clamp(amount, 0, 1);
    this.veil.frequency.setTargetAtTime(hertz, this.context.currentTime, 0.15);
  }

  play(name: SoundName, options: PlayOptions = {}): void {
    const { context } = this;
    const buffers = this.buffers.get(name);
    if (!buffers || context.state !== 'running') return;
    const startsAt = context.currentTime + (options.delay ?? 0);
    const sinceLast = startsAt - (this.lastPlayed.get(name) ?? -Infinity);
    if (sinceLast < (REPEAT_SECONDS[name] ?? MIN_REPEAT_SECONDS)) return;

    let volume = options.volume ?? 1;
    place.set(0, CLEAR_HZ);
    if (options.at) {
      volume *= this.locate(options.at, options.reach);
      if (volume < 0.012) return;
    }
    const alike = this.alike.get(name) ?? 0;
    if (alike >= MAX_ALIKE || (this.voices >= MAX_VOICES && volume < 0.5)) return;
    this.lastPlayed.set(name, startsAt);

    const isInstrument = INSTRUMENTS.has(name);
    const source = context.createBufferSource();
    source.buffer = buffers[this.turn++ % buffers.length] ?? null;
    const variation = isInstrument ? 0 : VARIATION * (((this.turn * 0.618) % 1) - 0.5);
    source.playbackRate.value = (options.rate ?? 1) * (1 + variation);
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = place.cutoff;
    const gain = context.createGain();
    gain.gain.value = volume;
    const panner = context.createStereoPanner();
    panner.pan.value = place.pan;
    const bus = isInstrument ? this.effectsBus : this.worldBus;
    source.connect(filter).connect(gain).connect(panner).connect(bus);
    const wet = options.reverb ?? (options.at ? 0.25 : 0);
    if (wet > 0) {
      const send = context.createGain();
      send.gain.value = wet;
      gain.connect(send).connect(this.reverb);
    }
    this.voices++;
    this.alike.set(name, alike + 1);
    source.onended = () => {
      this.voices--;
      this.alike.set(name, (this.alike.get(name) ?? 1) - 1);
      panner.disconnect();
      gain.disconnect();
    };
    source.start(startsAt);
  }

  /**
   * Keeps a loop going for this frame. Whoever wants to hear it asks again in every frame; of
   * several who ask for the same one the loudest is heard. `rate` is the speed of playback, and
   * with it the pitch. `at` and `reach` are the same as for `play`.
   */
  loop(name: LoopName, volume: number, rate = 1, at?: Vector3, reach = HALF_DISTANCE): void {
    place.set(0, CLEAR_HZ);
    const heard = at ? volume * this.locate(at, reach) : volume;
    if (heard < 0.004) return;
    const loop = this.loops.get(name) ?? this.startLoop(name);
    if (!loop || heard <= loop.volume) return;
    loop.volume = heard;
    loop.rate = rate;
    loop.pan = place.pan;
    loop.cutoff = place.cutoff;
  }

  /** Ends a frame: loops that nobody asked for fade out. */
  settleLoops(): void {
    const now = this.context.currentTime;
    for (const [name, loop] of this.loops) {
      const { gain, source, panner, filter, volume } = loop;
      gain.gain.setTargetAtTime(volume, now, 0.08);
      if (volume > 0) {
        loop.heardAt = now;
        source.playbackRate.setTargetAtTime(loop.rate, now, 0.1);
        panner.pan.setTargetAtTime(loop.pan, now, 0.08);
        filter.frequency.setTargetAtTime(loop.cutoff, now, 0.1);
      } else if (now - loop.heardAt > LOOP_REST_SECONDS) {
        source.stop();
        panner.disconnect();
        this.loops.delete(name);
      }
      loop.volume = 0;
    }
  }

  /** Ends all loops within a moment: the mission is over. */
  stopLoops(): void {
    const now = this.context.currentTime;
    for (const { gain, source, panner } of this.loops.values()) {
      gain.gain.setTargetAtTime(0, now, 0.08);
      source.onended = () => {
        panner.disconnect();
      };
      source.stop(now + 0.6);
    }
    this.loops.clear();
  }

  /** Lowers the music for a moment, so that a big explosion has room. */
  duckMusic(depth: number, seconds: number): void {
    duckGain(this.duck.gain, this.context.currentTime, depth, seconds);
  }

  /** Takes a step back with everything outside, so that a red warning cuts through a storm. */
  makeRoom(): void {
    const { gain, seconds } = WARNING_ROOM;
    duckGain(this.worldBus.gain, this.context.currentTime, 1 - gain, seconds);
  }

  dispose(): void {
    void this.context.close();
  }

  private startLoop(name: LoopName): Loop | null {
    const { context } = this;
    const buffer = this.buffers.get(name)?.[0];
    if (!buffer) return null;
    const source = createRepeating(context, buffer, name);
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = place.cutoff;
    const gain = context.createGain();
    gain.gain.value = 0;
    const panner = context.createStereoPanner();
    panner.pan.value = place.pan;
    source.connect(filter).connect(gain).connect(panner).connect(this.worldBus);
    source.start(0, repeatOf(name).enter);
    const heardAt = context.currentTime;
    const loop = { source, filter, gain, panner, volume: 0, rate: 1, pan: 0, cutoff: 0, heardAt };
    this.loops.set(name, loop);
    return loop;
  }

  /** Where a place is heard from: fills `place` and returns the share of the volume left. */
  private locate(at: Vector3, reach = HALF_DISTANCE): number {
    at.subtractToRef(this.listenerPosition, offset);
    const distance = offset.length();
    if (this.listenerRotation) unrotateToRef(offset, this.listenerRotation, offset);
    // Something huge is all around when it is close, not a point at one side.
    const pan =
      clamp(offset.x / Math.max(distance, 12, (reach - HALF_DISTANCE) * 0.5), -1, 1) * 0.8;
    // Far sounds lose their edge, and those behind the camera a little too.
    const dull = 1 + (distance / 420) * (HALF_DISTANCE / reach);
    const behind = 1 + 0.7 * clamp(-offset.z / Math.max(distance, 12), 0, 1);
    place.set(pan, CLEAR_HZ / dull / behind);
    return 1 / (1 + (distance / reach) ** 1.35);
  }
}

function duckGain(gain: AudioParam, now: number, depth: number, seconds: number): void {
  gain.cancelScheduledValues(now);
  gain.setTargetAtTime(1 - depth, now, 0.02);
  gain.setTargetAtTime(1, now + seconds * 0.35, seconds * 0.4);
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
/** Result of the last `locate`. */
const place = {
  pan: 0,
  cutoff: CLEAR_HZ,
  set(pan: number, cutoff: number): void {
    this.pan = pan;
    this.cutoff = cutoff;
  },
};
