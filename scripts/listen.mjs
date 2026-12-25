// Records what a player hears: the bot flies a mission in the real game in real time.
//   node scripts/listen.mjs <mission> [--from 20] [--when "boss.mode === 'coil'"] [--seconds 30]
//     --from     seconds of the mission to skip before the recording
//     --when     skips on until this holds, for at most ten minutes. It knows `mission`, `world`,
//                `player`, `boss` (the first of them), `hazard(kind)` and `find(kind)`
//     --sturdy   share of the damage that the ship takes, so that the bot gets there (0.3)
//     --name     name of the files, instead of the mission
//     --port, --out   as in shot.mjs
// A mission is an id like 3-5, or `endless`. Writes <name>.wav with four channels (left, right,
// music alone, effects alone) and <name>.json with the events, the sounds that were played, the
// loops and their volumes, and the time at which all of it happened.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const id = args.shift() ?? '1-1';
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index < 0 ? fallback : args[index + 1];
};
const seconds = Number(option('seconds', '30'));
const out = option('out', '.shots');
const name = option('name', id);
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: [
    '--use-angle=metal',
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--autoplay-policy=no-user-gesture-required',
  ],
});
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
page.on('pageerror', (error) => console.log('[pageerror]', error.stack ?? error.message));
page.on('console', (message) => {
  if (message.type() === 'error') console.log('[error]', message.text());
});
await page.addInitScript(() => {
  const { connect } = AudioNode.prototype;
  AudioNode.prototype.connect = function (target, ...rest) {
    if (target instanceof AudioDestinationNode) window.lastNode = this;
    return connect.call(this, target, ...rest);
  };
});
await page.goto(`http://localhost:${option('port', '5173')}/?page=game&mission=${id}&seed=listen`);
await page.waitForFunction(() => window.dev?.page.activeMission, null, { timeout: 60_000 });

const result = await page.evaluate(
  async ({ from, when, length, sturdy }) => {
    const { dev } = window;
    const scene = dev.page.activeMission;
    const { audio } = dev.page;
    const { context } = audio;
    const { Autopilot } = await import('/src/gameplay/bot/Autopilot.ts');
    const bot = new Autopilot(scene.mission);
    scene.pilot = (dt) => bot.read(dt);
    const { mission, world, player } = scene;
    const hazard = (kind) => world.hazards.find((entry) => entry.kind === kind);
    const find = (kind) => world.entities.find((entry) => entry.kind === kind);
    const isNow = new Function(
      ...['mission', 'world', 'player', 'boss', 'hazard', 'find', 'audio'],
      `return Boolean(${when})`,
    );
    const isThere = () => {
      if (world.time < from) return false;
      const boss = world.entities.find((entry) => entry.phases && entry.kind.startsWith('boss'));
      try {
        return isNow(mission, world, player, boss, hazard, find, audio);
      } catch {
        // Whatever it asks about is not there yet.
        return false;
      }
    };
    const { damageScale } = player.parts;
    player.parts.damageScale = damageScale * sturdy;
    const isSkipping = !isThere();
    // Nothing is heard on the way, or all of it would sound at once.
    if (isSkipping) await context.suspend();
    const latest = from + 600;
    while (!isThere() && world.time < latest && mission.status === 'running') {
      for (let i = 0; i < 30 && !isThere(); i++) {
        dev.frame(1 / 60);
        if (mission.choice) mission.choose(mission.choice.options[0].id);
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    const reachedAt = world.time;
    if (isSkipping) await context.resume();

    const code = `registerProcessor('tape', class extends AudioWorkletProcessor {
      process([input]) { this.port.postMessage(input.map((c) => c.slice())); return true; }
    })`;
    await context.audioWorklet.addModule(
      URL.createObjectURL(new Blob([code], { type: 'text/javascript' })),
    );
    const tape = new AudioWorkletNode(context, 'tape', {
      channelCount: 4,
      channelCountMode: 'explicit',
      channelInterpretation: 'discrete',
    });
    const merger = context.createChannelMerger(4);
    const sides = context.createChannelSplitter(2);
    window.lastNode.connect(sides);
    sides.connect(merger, 0, 0);
    sides.connect(merger, 1, 1);
    const mono = () => {
      const node = context.createGain();
      node.channelCount = 1;
      node.channelCountMode = 'explicit';
      return node;
    };
    // The stems pass the volume of the player's settings, but not the limiter.
    const [music, effects] = [mono(), mono()];
    for (const stem of [music, effects]) stem.gain.value = audio.master.gain.value;
    audio.duck.connect(music).connect(merger, 0, 2);
    audio.effectsBus.connect(effects).connect(merger, 0, 3);
    const blocks = [];
    tape.port.onmessage = ({ data }) => blocks.push(data);
    const start = context.currentTime;
    const events = [];
    const sounds = [];
    const loops = [];
    const play = audio.play.bind(audio);
    audio.play = (sound, options = {}) => {
      const before = audio.voices;
      play(sound, options);
      const isHeard = audio.voices > before;
      const { volume = 1, rate = 1, delay = 0 } = options;
      const gap = options.at ? options.at.subtract(player.position).length() : 0;
      const at = context.currentTime - start;
      sounds.push({ at, sound, volume, rate, delay, gap, isHeard, voices: audio.voices });
    };
    const loop = audio.loop.bind(audio);
    let lastLoops = 0;
    audio.loop = (sound, ...options) => {
      loop(sound, ...options);
      const at = context.currentTime - start;
      if (at - lastLoops > 0.25) {
        lastLoops = at;
        loops.push({ at });
      }
      const heard = audio.loops.get(sound)?.volume ?? 0;
      if (loops.length > 0) loops.at(-1)[sound] ??= Math.round(heard * 1000) / 1000;
    };
    for (const name of [
      'shotFired',
      'hit',
      'explosion',
      'telegraphStarted',
      'collision',
      'partChanged',
      'boostChanged',
    ]) {
      scene.world.events.on(name, (data) => {
        const own = [data.shooterId, data.targetId, data.entityId].includes(scene.player.id);
        events.push({ at: context.currentTime - start, name, own, size: data.size });
      });
    }
    let frames = 0;
    let isRecording = true;
    const count = () => {
      frames++;
      if (isRecording) requestAnimationFrame(count);
    };
    count();
    merger.connect(tape).connect(context.destination);
    await new Promise((resolve) => setTimeout(resolve, length * 1000));
    isRecording = false;
    merger.disconnect();
    const total = blocks.length * 128;
    const samples = new Int16Array(total * 4);
    blocks.forEach((block, b) => {
      for (let c = 0; c < 4; c++) {
        const channel = block[c];
        if (!channel) continue;
        for (let i = 0; i < 128; i++) {
          const value = Math.max(-1, Math.min(1, channel[i]));
          samples[(b * 128 + i) * 4 + c] = value * 32767;
        }
      }
    });
    const bytes = new Uint8Array(samples.buffer);
    let text = '';
    for (let i = 0; i < bytes.length; i += 32768) {
      text += String.fromCharCode(...bytes.subarray(i, i + 32768));
    }
    return {
      data: btoa(text),
      rate: context.sampleRate,
      framesPerSecond: frames / length,
      status: mission.status,
      reachedAt,
      time: world.time,
      events,
      sounds,
      loops,
    };
  },
  {
    from: Number(option('from', '0')),
    when: option('when', 'true'),
    length: seconds,
    sturdy: Number(option('sturdy', '0.3')),
  },
);
await browser.close();

const data = Buffer.from(result.data, 'base64');
const header = Buffer.alloc(44);
header.write('RIFF', 0);
header.writeUInt32LE(36 + data.length, 4);
header.write('WAVEfmt ', 8);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20);
header.writeUInt16LE(4, 22);
header.writeUInt32LE(result.rate, 24);
header.writeUInt32LE(result.rate * 8, 28);
header.writeUInt16LE(8, 32);
header.writeUInt16LE(16, 34);
header.write('data', 36);
header.writeUInt32LE(data.length, 40);
writeFileSync(join(out, `${name}.wav`), Buffer.concat([header, data]));
writeFileSync(join(out, `${name}.json`), JSON.stringify({ ...result, data: undefined }));
console.log(
  join(out, `${name}.wav`),
  `${(data.length / result.rate / 8).toFixed(1)} s, ${result.framesPerSecond.toFixed(0)} fps, ` +
    `from ${result.reachedAt.toFixed(0)} s, mission ${result.status} at ${result.time.toFixed(0)} s, ` +
    `${result.events.length} events, ${result.sounds.length} sounds`,
);
