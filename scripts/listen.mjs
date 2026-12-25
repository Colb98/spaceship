// Records what a player hears: the bot flies a mission in the real game in real time.
//   node scripts/listen.mjs <mission> [--from 20] [--seconds 30]
//     --from     seconds of the mission to skip before the recording
//     --port, --out   as in shot.mjs
// Writes <mission>.wav with four channels (left, right, music alone, effects alone) and
// <mission>.json with the events and the time at which they happened.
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
await page.goto(`http://localhost:${option('port', '5173')}/?page=game&mission=${id}`);
await page.waitForFunction(() => window.dev?.page.activeMission, null, { timeout: 60_000 });

const result = await page.evaluate(
  async ({ from, length }) => {
    const { dev } = window;
    const scene = dev.page.activeMission;
    const { audio } = dev.page;
    const { context } = audio;
    const { Autopilot } = await import('/src/gameplay/bot/Autopilot.ts');
    const bot = new Autopilot(scene.mission);
    scene.pilot = (dt) => bot.read(dt);
    while (scene.world.time < from && scene.mission.status === 'running') {
      for (let i = 0; i < 120; i++) dev.frame(1 / 60);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    if (from > 0) await new Promise((resolve) => setTimeout(resolve, 2500));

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
      status: scene.mission.status,
      time: scene.world.time,
      events,
    };
  },
  { from: Number(option('from', '0')), length: seconds },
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
writeFileSync(join(out, `${id}.wav`), Buffer.concat([header, data]));
writeFileSync(join(out, `${id}.json`), JSON.stringify({ ...result, data: undefined }));
console.log(
  join(out, `${id}.wav`),
  `${(data.length / result.rate / 8).toFixed(1)} s, ${result.framesPerSecond.toFixed(0)} fps, ` +
    `mission ${result.status} at ${result.time.toFixed(0)} s, ${result.events.length} events`,
);
