// Collects what happens in the filmed shots into one list for the sound of the trailer.
//   node scripts/trailer/events.mjs [--footage .trailer/shots]
// Reads timeline.json, events.json of each shot and the cues in shots.mjs. Writes
// .trailer/events.json: [{ t: seconds of the film, kind, gain: 0..1, pan: -1..1 }]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { shotOf } from './shots.mjs';

const index = process.argv.indexOf('--footage');
const footage = index < 0 ? '.trailer/shots' : process.argv[index + 1];
const timeline = JSON.parse(readFileSync('scripts/trailer/timeline.json', 'utf8'));
const beat = 60 / timeline.bpm;
/** Metres at which a sound has lost half of its strength. */
const NEAR = 160;
/** Sounds of one kind closer together than this are one sound, seconds. */
const APART = { gunBurst: 0.16, explosionSmall: 0.07, impactMetal: 0.12, beam: 0.3 };

/** What an event of the game sounds like, or null when it is not worth a sound. */
function soundOf({ kind, size = 0, of = '', state = 0, weapon = '', severity = 0, metres = 0 }) {
  const far = NEAR / (NEAR + metres);
  if (kind === 'explosion') {
    if (of.startsWith('boss_')) return null;
    if (size > 25) return ['explosionBig', 0.4 + 0.6 * far];
    return ['explosionSmall', 0.35 + 0.65 * far];
  }
  if (kind === 'blast') return size > 15 ? ['explosionSmall', 0.8 * far] : null;
  if (kind === 'shot') {
    if (/missile|rocket|torpedo/i.test(weapon)) return ['missileLaunch', 0.4 + 0.5 * far];
    return ['gunBurst', (of === 'player' ? 0.5 : 0.35) * far];
  }
  if (kind === 'beam') return ['beam', 0.8 * far + 0.2];
  if (kind === 'hit') return severity > 0.5 ? ['impactMetal', 0.6 * far] : null;
  if (kind === 'part') return of === 'player' && state === 3 ? ['impactMetal', 0.9] : null;
  if (kind === 'portal') return of === 'player' ? ['portal', 1] : null;
  if (kind === 'ability') return ['lightning', 1];
  if (kind === 'rock') return ['explosionSmall', 0.5 * far];
  return null;
}

const found = [];
for (const { shot, at, beats, from = 0 } of timeline.clips) {
  const start = at * beat;
  const add = (t, kind, gain, pan) => {
    const inside = t - from / timeline.fps;
    if (inside < -0.02 || inside > beats * beat - 0.02) return;
    found.push({
      t: Number((start + Math.max(0, inside)).toFixed(3)),
      kind,
      gain: Number(gain.toFixed(2)),
      pan: Number(pan.toFixed(2)),
    });
  };
  for (const [t, kind, gain = 1, pan = 0] of shotOf(shot).cues ?? []) add(t, kind, gain, pan);
  const file = join(footage, shot, 'events.json');
  if (!existsSync(file)) {
    console.warn(`${shot} has no events yet`);
    continue;
  }
  for (const event of JSON.parse(readFileSync(file, 'utf8'))) {
    const sound = soundOf(event);
    if (sound) add(event.t, ...sound, event.pan ?? 0);
  }
}
found.sort((a, b) => a.t - b.t);

const last = {};
const kept = found.filter(({ t, kind }) => {
  if (t - (last[kind] ?? -1) < (APART[kind] ?? 0.05)) return false;
  last[kind] = t;
  return true;
});
writeFileSync('.trailer/events.json', `${JSON.stringify(kept, null, 1)}\n`);
const counts = {};
for (const { kind } of kept) counts[kind] = (counts[kind] ?? 0) + 1;
console.log(kept.length, 'sounds', JSON.stringify(counts));
