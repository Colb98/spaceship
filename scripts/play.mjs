// Lets the autoplay bot fly a mission in the real game and saves pictures at given times.
//   node scripts/play.mjs <mission> [--at 5,12.5,30] [--on explosion,phaseChanged] [--delay 0.15]
//     --at      seconds of the mission at which to take a picture
//     --on      also take one shortly after the first of each of these simulation events
//     --until   stop after this many seconds (default: the last time of --at, or 120)
//     --settings   more settings of the player as JSON, such as {"flashReduction":true}
//     --port, --out, --size   as in shot.mjs
// Prints the course of the mission and all console errors.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const id = args.shift() ?? '1-1';
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index < 0 ? fallback : args[index + 1];
};
const list = (name) => (option(name, '') || '').split(',').filter(Boolean);
const times = list('at').map(Number);
const events = list('on');
const until = Number(option('until', times.length ? Math.max(...times) : 120));
const out = option('out', '.shots');
const [width, height] = option('size', '1600x900').split('x').map(Number);
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'],
});
const page = await browser.newPage({ viewport: { width, height } });
page.on('console', (message) => {
  if (['error', 'warning'].includes(message.type()))
    console.log(`[${message.type()}]`, message.text());
});
page.on('pageerror', (error) => console.log('[pageerror]', error.stack ?? error.message));
const settings = {
  difficulty: option('difficulty', 'normal'),
  ...JSON.parse(option('settings', '{}')),
};
await page.addInitScript((value) => {
  localStorage.setItem('spaceship.settings', JSON.stringify(value));
}, settings);
await page.goto(`http://localhost:${option('port', '5173')}/?page=game&mission=${id}`);
await page.waitForFunction(() => window.dev?.page.activeMission, null, { timeout: 60_000 });

await page.evaluate(async (names) => {
  const { dev } = window;
  dev.engine.stopRenderLoop();
  const scene = dev.page.activeMission;
  const { Autopilot } = await import('/src/gameplay/bot/Autopilot.ts');
  const bot = new Autopilot(scene.mission);
  scene.pilot = (dt) => bot.read(dt);
  window.log = [];
  window.pending = [];
  const note = (text) => window.log.push(`${scene.world.time.toFixed(1)} ${text}`);
  const seen = new Set();
  for (const name of names) {
    scene.world.events.on(name, () => {
      if (seen.has(name)) return;
      seen.add(name);
      window.pending.push(name);
    });
  }
  scene.world.events.on('phaseChanged', ({ phase }) => note(`phase ${phase}`));
  scene.world.events.on('docked', ({ service }) => note(`docked ${service}`));
  scene.world.events.on('partChanged', ({ entityId, part, state }) => {
    if (entityId === scene.player.id) note(`${part} -> ${state}`);
  });
  // Runs up to `limit` frames without giving the page a chance to paint: faster than real time.
  window.run = (target, limit) => {
    for (let i = 0; i < limit; i++) {
      if (scene.world.time >= target || window.pending.length || scene.mission.status !== 'running')
        break;
      dev.frame(1 / 60);
    }
    return {
      time: scene.world.time,
      pending: window.pending.splice(0),
      status: scene.mission.status,
    };
  };
}, events);

const shoot = async (name) => {
  const path = join(out, `${id}_${name}.png`);
  await page.screenshot({ path });
  console.log(path);
};
const delay = Number(option('delay', '0.15'));
let state = { time: 0, status: 'running', pending: [] };
const goals = [...times, until].sort((a, b) => a - b);
for (const goal of goals) {
  while (state.time < goal - 1e-3 && state.status === 'running') {
    state = await page.evaluate((target) => window.run(target, 240), goal);
    for (const name of state.pending) {
      await page.evaluate((seconds) => {
        for (let i = 0; i < seconds * 60; i++) window.dev.frame(1 / 60);
      }, delay);
      await shoot(name);
    }
  }
  if (times.includes(goal)) await shoot(String(goal));
}
if (state.status !== 'running') {
  await page.evaluate(() => {
    for (let i = 0; i < 40; i++) window.dev.frame(1 / 60);
  });
  await shoot('end');
}
console.log(state.status, `${state.time.toFixed(1)} s`);
console.log((await page.evaluate(() => window.log)).slice(-40).join(' | '));
await browser.close();
