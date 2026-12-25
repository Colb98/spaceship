import repeats from '@assets/audio/lengths.json';

import type { LoopName } from './sounds';

const effects = byName(
  import.meta.glob<string>('../../assets/audio/effects/*.mp3', {
    eager: true,
    query: '?url',
    import: 'default',
  }),
);
const loops = byName(
  import.meta.glob<string>('../../assets/audio/loops/*.mp3', {
    eager: true,
    query: '?url',
    import: 'default',
  }),
);
const tracks = byName(
  import.meta.glob<string>('../../assets/audio/music/*.mp3', {
    eager: true,
    query: '?url',
    import: 'default',
  }),
);

/** The variations of an effect: `name_1.mp3`, `name_2.mp3` and so on. */
export function effectUrls(name: string): string[] {
  const urls: string[] = [];
  for (let i = 1; ; i++) {
    const url = effects.get(`${name}_${String(i)}`);
    if (url === undefined) return urls;
    urls.push(url);
  }
}

export const loopUrl = (name: LoopName): string | undefined => loops.get(name);

export const trackUrl = (name: string): string | undefined => tracks.get(name);

/** Names of all effect files, without the number of the variation. */
export const effectNames = (): string[] => [
  ...new Set([...effects.keys()].map((key) => key.replace(/_\d+$/, ''))),
];

export const loopNames = (): string[] => [...loops.keys()];

export const trackNames = (): string[] => [...tracks.keys()];

/** Loads and decodes a recording. In the standalone build the address holds the data itself. */
export async function decode(context: BaseAudioContext, url: string): Promise<AudioBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Cannot load ${url}: ${String(response.status)}`);
  return context.decodeAudioData(await response.arrayBuffer());
}

/** Seconds inside the file of a loop or a track, see `art/audio/build.py`. */
export interface Repeat {
  /** Where it starts playing. */
  enter: number;
  /** Start and length of the part that repeats. */
  loopAt: number;
  seconds: number;
}

/**
 * MP3 adds a little silence at both ends, which some browsers remove and others do not. The part
 * that repeats therefore lies inside the file, and its length is known.
 */
export function repeatOf(name: string): Repeat {
  const whole = { enter: 0, loopAt: 0, seconds: 0 };
  return (repeats as Readonly<Record<string, Repeat>>)[name] ?? whole;
}

/** A source that repeats a loop or a track without a gap. */
export function createRepeating(
  context: BaseAudioContext,
  buffer: AudioBuffer,
  name: string,
): AudioBufferSourceNode {
  const { loopAt, seconds } = repeatOf(name);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.loopStart = loopAt;
  source.loopEnd = loopAt + seconds;
  return source;
}

function byName(files: Record<string, string>): ReadonlyMap<string, string> {
  return new Map(
    Object.entries(files).map(([path, url]) => [
      path.slice(path.lastIndexOf('/') + 1).replace('.mp3', ''),
      url,
    ]),
  );
}
