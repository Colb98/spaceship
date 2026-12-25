import type { AudioEngine } from './AudioEngine';
import { createRepeating, decode, repeatOf, trackUrl } from './recordings';

/** Recorded tracks of a chapter, one for each level of a fight. */
export interface MusicTheme {
  travel: string;
  fight: string;
  boss: string;
}

/** 0 = travelling, 1 = fighting, 2 = boss. */
export type Intensity = 0 | 1 | 2;

const LEVELS = ['travel', 'fight', 'boss'] as const;

const FADE_IN_SECONDS = 2.6;
/** Fights come in on a hit, so their first beat must be there at full volume. */
const STRIKE_SECONDS = 0.02;
const RETURN_SECONDS = 0.6;
const FADE_OUT_SECONDS = 1.6;
/** A track that was away for longer starts anew instead of going on in the middle. */
const FORGET_SECONDS = 25;

interface Voice {
  name: string;
  source: AudioBufferSourceNode;
  gain: GainNode;
  /** Time of the audio clock at which the first second of the file would have played. */
  origin: number;
}

/** A track that comes in by and by instead of on the beat. */
export interface SlowEntry {
  /** Seconds of silence before it. */
  delay: number;
  /** Seconds in which it rises. */
  seconds: number;
}

/** Plays the music of a chapter and follows the fight from track to track. */
export class Music {
  private theme: MusicTheme | null = null;
  private intensity: Intensity = 0;
  private current: Voice | null = null;
  private slowEntry: SlowEntry | null = null;
  private readonly buffers = new Map<string, Promise<AudioBuffer | null>>();
  /** Where a track was when it faded out, and when. */
  private readonly left = new Map<string, { position: number; at: number }>();

  constructor(private readonly audio: AudioEngine) {}

  /** With a slow entry whatever plays now falls silent first. */
  play(theme: MusicTheme, slowEntry: SlowEntry | null = null): void {
    this.theme = theme;
    this.slowEntry = slowEntry;
    if (slowEntry) this.fadeOut();
    // Decoded music is large: only the tracks of the present chapter stay in memory.
    const needed = new Set<string>([theme.travel, theme.fight, theme.boss]);
    for (const name of this.buffers.keys()) if (!needed.has(name)) this.buffers.delete(name);
    void this.load(theme.fight);
    this.follow();
  }

  stop(): void {
    this.theme = null;
    this.fadeOut();
  }

  setIntensity(intensity: Intensity): void {
    if (intensity === this.intensity) return;
    this.intensity = intensity;
    this.follow();
  }

  private follow(): void {
    const { theme, intensity } = this;
    const name = theme?.[LEVELS[intensity]];
    if (name === undefined || this.current?.name === name) return;
    void this.load(name).then((buffer) => {
      // The fight may have ended or the mission changed while the track was decoded.
      if (!buffer || this.theme?.[LEVELS[this.intensity]] !== name) return;
      if (this.current?.name !== name) this.start(name, buffer);
    });
  }

  private start(name: string, buffer: AudioBuffer): void {
    const { context } = this.audio;
    const now = context.currentTime;
    this.fadeOut();
    const before = this.left.get(name);
    const isReturning = before !== undefined && now - before.at < FORGET_SECONDS;
    const position = isReturning ? before.position : repeatOf(name).enter;
    const source = createRepeating(context, buffer, name);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    const { delay, seconds } = this.slowEntry ?? {
      delay: 0,
      seconds:
        this.intensity === 0 ? FADE_IN_SECONDS : isReturning ? RETURN_SECONDS : STRIKE_SECONDS,
    };
    this.slowEntry = null;
    const start = now + delay;
    gain.gain.setTargetAtTime(1, start, seconds / 3);
    source.connect(gain).connect(this.audio.musicBus);
    source.start(start, position);
    this.current = { name, source, gain, origin: start - position };
  }

  private fadeOut(): void {
    const { current: voice } = this;
    if (!voice) return;
    this.current = null;
    const now = this.audio.context.currentTime;
    this.left.set(voice.name, { position: placeAt(voice.name, now - voice.origin), at: now });
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setTargetAtTime(0, now, FADE_OUT_SECONDS / 3);
    voice.source.stop(now + FADE_OUT_SECONDS * 2);
    voice.source.onended = () => {
      voice.gain.disconnect();
    };
  }

  private load(name: string): Promise<AudioBuffer | null> {
    let buffer = this.buffers.get(name);
    if (!buffer) {
      const url = trackUrl(name);
      buffer = url
        ? decode(this.audio.context, url).catch(() => null)
        : Promise.resolve<AudioBuffer | null>(null);
      this.buffers.set(name, buffer);
    }
    return buffer;
  }
}

/** Place in the file after so many seconds, with all repeats taken off. */
export function placeAt(name: string, elapsed: number): number {
  const { loopAt, seconds } = repeatOf(name);
  if (elapsed < loopAt + seconds) return elapsed;
  return loopAt + ((elapsed - loopAt) % seconds);
}

const theme = (travel: string, fight: string, boss: string): MusicTheme => ({
  travel,
  fight,
  boss,
});

/** Title, star map and workshop. */
export const MENU_THEME = theme('arcanum', 'corrupted', 'eclipse');

/** The endless mode: a calm that never lasts, and the hardest fights of the soundtrack. */
export const ENDLESS_THEME = theme('temple', 'descent', 'final');

/** After Eclipse: nobody fights any more, whatever still flies out there. */
export const ENDING_THEME = theme('ponder', 'ponder', 'ponder');

/** Music of the ten chapters. */
export const THEMES: Readonly<Record<number, MusicTheme>> = {
  1: theme('arrival', 'corrupted', 'eclipse'),
  2: theme('spacelife', 'hunter', 'inevitable'),
  3: theme('ponder', 'outworld', 'final'),
  4: theme('spacearray', 'hunter', 'eclipse'),
  5: theme('void', 'descent', 'inevitable'),
  6: theme('temple', 'corrupted', 'final'),
  7: theme('arrival', 'outworld', 'eclipse'),
  8: theme('void', 'hunter', 'inevitable'),
  9: theme('ponder', 'descent', 'final'),
  10: theme('spacearray', 'outworld', 'eclipse'),
};
