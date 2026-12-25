import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { beforeAll, describe, expect, it } from 'vitest';

import { findMission } from '@/campaign/campaign';
import type { Faction } from '@/contracts/surfaces';
import { createSector, isEndless } from '@/chapters/endless/sector';
import { loadoutOfChapter } from '@/chapters/playtest';
import { STEP_SECONDS } from '@/core/FixedLoop';
import { createMissionWorld } from '@/game/missionWorld';
import { Autopilot } from '@/gameplay/bot/Autopilot';
import { EndlessRun } from '@/gameplay/endless/EndlessRun';
import { Boss } from '@/gameplay/enemies/Boss';
import type { MissionDef } from '@/gameplay/Mission';
import { ALIEN_WEAPONS, PLAYER_WEAPONS } from '@/gameplay/weapons';
import { HULK_TIMES } from '@/view/rigs/crown';

import { AudioEngine } from './AudioEngine';
import { Music } from './Music';
import type { Intensity } from './Music';
import { SoundDirector } from './SoundDirector';
import { loopsOf, soundsOf, themesOf } from './sounds';
import type { SoundName } from './sounds';
import { installFakeAudio, nameOf } from './testing/FakeAudioContext';

interface Record {
  /** Names of all recordings that were started. */
  heard: Set<string>;
  /** Asked for although the chapter does not load them. */
  strangers: Set<string>;
  /** Most recordings that ran at once, loops included. */
  most: number;
  intensities: Intensity[];
}

/** Lets the bot fly a mission with the real engine and director on a fake audio context. */
async function listen(def: MissionDef, seconds: number, seed = 'a'): Promise<Record> {
  const context = installFakeAudio();
  const themes = themesOf(def.chapter, isEndless(def.id));
  const loaded = new Set<string>(
    themes.flatMap((theme) => [...soundsOf(theme), ...loopsOf(theme)]),
  );
  const audio = new AudioEngine({ master: 1, effects: 1, music: 1 });
  const record: Record = { heard: new Set(), strangers: new Set(), most: 0, intensities: [] };
  const [play, loop] = [audio.play.bind(audio), audio.loop.bind(audio)];
  audio.play = (name, options) => {
    if (!loaded.has(name)) record.strangers.add(name);
    play(name, options);
  };
  audio.loop = (name, ...options) => {
    if (!loaded.has(name)) record.strangers.add(name);
    loop(name, ...options);
  };
  const music = new Music(audio);
  music.setIntensity = (intensity) => {
    if (record.intensities.at(-1) !== intensity) record.intensities.push(intensity);
  };
  const loadout = loadoutOfChapter(def.chapter);
  const { world, mission, player } = createMissionWorld(def, loadout, 'easy', seed);
  // Without help at aiming the enemies live long enough to be heard.
  player.assistScale = 0;
  const director = new SoundDirector(mission, audio, music);
  await audio.prepare(themes);
  const pilot = new Autopilot(mission);
  while (mission.status === 'running' && world.time < seconds) {
    world.step(pilot.read(STEP_SECONDS));
    mission.step(STEP_SECONDS);
    const [option] = mission.choice?.options ?? [];
    if (option) mission.choose(option.id);
    director.update({ globalPosition: player.position }, player.flight.aim, STEP_SECONDS);
    context.advance(STEP_SECONDS);
    record.most = Math.max(record.most, context.sources.size);
  }
  director.dispose();
  for (const { url } of context.played) record.heard.add(nameOf(url));
  return record;
}

const mission = (id: string): MissionDef => {
  const def = findMission(id);
  if (!def) throw new Error(`No mission ${id}`);
  return def;
};

beforeAll(installFakeAudio);

describe('SoundDirector', () => {
  /** What one must have heard after a while in each chapter. */
  const SIGNATURES: readonly (readonly [string, number, readonly string[]])[] = [
    ['2-5', 60, ['radarPulse', 'serpent', 'leviathanVoice', 'leviathanRush', 'iceSpine']],
    ['3-5', 110, ['forge', 'magnet', 'titanStep', 'titanVoice', 'blastImpact', 'shelterCall']],
    ['4-5', 60, ['heartbeat', 'mycelionVoice', 'tentacleRise', 'hitFlesh']],
    ['5-5', 60, ['wardenHum', 'wardenVoice', 'crystalShard', 'splinters']],
    ['6-5', 60, ['pulsarPass', 'radiation', 'revenantVoice', 'slash']],
    ['7-5', 60, ['tesla', 'shieldSwap', 'swapNotice', 'twinsVoice', 'stormBolt']],
    ['8-5', 60, ['weaver', 'weaverVoice', 'weaverThread', 'portal', 'threadBeam']],
    ['9-5', 60, ['cannonLoad', 'bastionVoice', 'reactor']],
    ['10-5', 90, ['corona', 'eclipseVoice', 'eclipseDrink', 'eclipseFire', 'eclipseLight']],
  ];

  it.each(SIGNATURES)('gives %s the sounds of its own', async (id, seconds, expected) => {
    const { heard, strangers, most, intensities } = await listen(mission(id), seconds);
    expect([...strangers]).toEqual([]);
    expect(expected.filter((name) => !heard.has(name))).toEqual([]);
    expect(most).toBeLessThan(48);
    // First the way there, then the boss, and nothing in between.
    expect(intensities.slice(0, 2)).toEqual([0, 2]);
  });

  it('plays only what is loaded in every other chapter', async () => {
    for (const id of ['1-2', '2-2', '3-3', '4-4', '5-3', '6-2', '7-2', '8-3', '9-2', '10-3']) {
      const { strangers } = await listen(mission(id), 45);
      expect([...strangers], id).toEqual([]);
    }
  });

  it('tells the waves of the endless mode from its breaks', async () => {
    const { heard, strangers } = await listen(createSector(new EndlessRun('a')), 130);
    expect([...strangers]).toEqual([]);
    expect(heard).toContain('waveStart');
    expect(heard).toContain('waveClear');
  });

  it('ends 10-5 without going back to a fight', () => {
    const audio = new AudioEngine({ master: 1, effects: 1, music: 1 });
    const music = new Music(audio);
    const themes: string[] = [];
    music.play = ({ travel, fight, boss }) => {
      themes.push(`${travel} ${fight} ${boss}`);
    };
    const def = mission('10-5');
    const built = createMissionWorld(def, loadoutOfChapter(10), 'easy', 'a');
    const director = new SoundDirector(built.mission, audio, music);
    const { world, player } = built;
    built.mission.step(STEP_SECONDS);
    const boss = world.entities.find((entity) => entity instanceof Boss);
    expect(boss).toBeDefined();
    if (boss) world.destroy(boss);
    director.update({ globalPosition: Vector3.Zero() }, player.flight.aim, STEP_SECONDS);
    expect(themes).toEqual(['spacearray outworld eclipse', 'ponder ponder ponder']);
  });

  it('lets Eclipse burst when her light has gone out, not before', () => {
    const audio = new AudioEngine({ master: 1, effects: 1, music: 1 });
    const built = createMissionWorld(mission('10-5'), loadoutOfChapter(10), 'easy', 'a');
    const director = new SoundDirector(built.mission, audio, new Music(audio));
    const { world, player } = built;
    built.mission.step(STEP_SECONDS);
    const boss = world.entities.find((entity) => entity instanceof Boss);
    const played: { name: SoundName; at: number }[] = [];
    const start = world.time;
    audio.play = (name) => played.push({ name, at: world.time - start });
    if (boss) world.destroy(boss);
    const pilot = new Autopilot(built.mission);
    for (let i = 0; i < 2.5 / STEP_SECONDS; i++) {
      world.step(pilot.read(STEP_SECONDS));
      director.update({ globalPosition: Vector3.Zero() }, player.flight.aim, STEP_SECONDS);
    }
    const timesOf = (wanted: SoundName): number[] =>
      played.filter(({ name }) => name === wanted).map(({ at }) => at);
    expect(timesOf('eclipseDrink')).toEqual([0]);
    expect(timesOf('explosionBoss')).toHaveLength(1);
    expect(timesOf('explosionBoss')[0]).toBeCloseTo(HULK_TIMES.burst, 1);
  });

  it('has a sound for every weapon', async () => {
    const audio = new AudioEngine({ master: 1, effects: 1, music: 1 });
    const def = mission('10-1');
    const built = createMissionWorld(def, loadoutOfChapter(10), 'easy', 'a');
    const director = new SoundDirector(built.mission, audio, new Music(audio));
    await director.ready;
    const played: SoundName[] = [];
    audio.play = (name) => played.push(name);
    const { world, player } = built;
    const fire = (weapon: string, shooterId: number, faction: Faction): void => {
      const [position, direction] = [Vector3.Zero(), Vector3.Forward()];
      world.events.emit('shotFired', { shooterId, faction, weapon, position, direction });
    };
    const own = Object.keys(PLAYER_WEAPONS).filter((id) => id !== 'beamLaser');
    for (const id of own) fire(id, player.id, 'player');
    expect(played).toHaveLength(own.length);
    for (const id of Object.keys(ALIEN_WEAPONS)) fire(id, 0, 'alien');
    expect(played).toHaveLength(own.length + Object.keys(ALIEN_WEAPONS).length);
    expect(new Set(played).size).toBeGreaterThan(12);
    director.dispose();
  });

  it('keeps the red warning for red telegraphs', () => {
    const audio = new AudioEngine({ master: 1, effects: 1, music: 1 });
    const { world, mission: running } = createMissionWorld(
      mission('5-5'),
      loadoutOfChapter(5),
      'normal',
      'a',
    );
    const director = new SoundDirector(running, audio, new Music(audio));
    let telegraphs = 0;
    let warnings = 0;
    world.events.on('telegraphStarted', () => telegraphs++);
    const play = audio.play.bind(audio);
    audio.play = (name: SoundName, options) => {
      if (name === 'warning') warnings++;
      play(name, options);
    };
    const pilot = new Autopilot(running);
    while (world.time < 40) {
      world.step(pilot.read(STEP_SECONDS));
      running.step(STEP_SECONDS);
    }
    director.dispose();
    expect(telegraphs).toBeGreaterThan(5);
    expect(warnings).toBe(telegraphs);
  });
});
