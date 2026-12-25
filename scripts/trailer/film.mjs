// Films shots of the trailer in the real game: the bot or a script flies, a free camera looks on.
//   node scripts/trailer/film.mjs <shot,shot,...|all> [options]
//     --size 3840x2160   size of the pictures (default). The game draws in this size, too.
//     --sub 8            pictures of the game that make one frame of the film: motion blur.
//                        Fast shots ask for more on their own.
//     --every 1          films only each n-th frame, for a look at the course of a shot
//     --draft            short for --size 960x540 --sub 1 --every 6
//     --jobs 2           shots that are filmed at the same time
//     --out .trailer/shots
// The shots are in shots.mjs. Writes <out>/<shot>/00000.jpg ... and events.json with everything
// that happened, for the sound. Starts a server of its own, so nothing reloads while it films.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

import { shotOf, SHOTS } from './shots.mjs';

const args = process.argv.slice(2);
const wanted = args.shift() ?? 'all';
const has = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index < 0 ? fallback : args[index + 1];
};
const isDraft = has('draft');
const [width, height] = option('size', isDraft ? '960x540' : '3840x2160')
  .split('x')
  .map(Number);
const sub = Number(option('sub', isDraft ? '1' : '8'));
const every = Number(option('every', isDraft ? '6' : '1'));
const jobs = Number(option('jobs', '2'));
const out = option('out', isDraft ? '.trailer/drafts' : '.trailer/shots');
const names = wanted === 'all' ? Object.keys(SHOTS) : wanted.split(',');

/** Everything unlocked, so that any ship can be flown. */
const SAVE = {
  version: 2,
  difficulty: 'normal',
  hangar: {
    ...{ scrap: 0, cores: 0, hull: 'interceptor', primary: 'pulseCannon' },
    ...{ secondary: 'homingMissile', ammo: 'standard', abilities: ['emp', 'shieldBurst'] },
    upgrades: { engine: 4, wings: 4, hull: 4, cockpit: 4, reactor: 4 },
    owned: ['interceptor', 'gunship', 'vanguard'],
    paint: 'ceramic',
    neon: 'ice',
  },
  stars: {},
  times: {},
  endless: { bestScore: 0, bestWave: 0, runs: 0, lastScore: 0, lastWave: 0 },
};

/** Names of the parts of the ship, for the labels at the hologram. */
const CALLOUTS = {
  wingL: { label: 'LEFT WING' },
  wingR: { label: 'RIGHT WING' },
  engineL: { label: 'LEFT ENGINE' },
  engineR: { label: 'RIGHT ENGINE' },
  canopy: { label: 'CANOPY' },
  weapons: { label: 'WEAPONS' },
  hull: { label: 'HULL' },
};

const vite = await createServer({
  logLevel: 'error',
  server: { port: 5290, strictPort: false, host: 'localhost', hmr: false, watch: null },
});
await vite.listen();
const address = vite.resolvedUrls.local[0];

// Pictures come out of the page as plain requests: much faster than through the debugger.
const saving = new Set();
const store = createHttpServer((request, response) => {
  const chunks = [];
  request.on('data', (chunk) => chunks.push(chunk));
  request.on('end', () => {
    const file = join(out, decodeURIComponent(request.url.slice(1)));
    if (request.method === 'POST') {
      const job = writeFile(file, Buffer.concat(chunks)).finally(() => saving.delete(job));
      saving.add(job);
    }
    response.writeHead(200, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
    });
    response.end();
  });
});
await new Promise((resolve) => store.listen(0, '127.0.0.1', resolve));
const storeUrl = `http://127.0.0.1:${store.address().port}`;

async function film(name, attempt = 1) {
  const started = performance.now();
  let hasFailed = false;
  const shot = shotOf(name);
  const folder = join(out, name);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'],
  });
  try {
    // Two pixels of the picture for each one of the page, as on a fine screen.
    const scale = width > 1920 ? 2 : 1;
    const page = await browser.newPage({
      viewport: { width: width / scale, height: height / scale },
      deviceScaleFactor: scale,
    });
    page.on('console', (message) => {
      if (['error', 'warning'].includes(message.type())) {
        console.log(`${name} [${message.type()}]`, message.text().slice(0, 300));
      } else if (message.text().startsWith('stage:')) console.log(name, message.text());
    });
    page.on('pageerror', (error) => console.log(name, '[pageerror]', error.stack));
    const save = { ...SAVE, hangar: { ...SAVE.hangar, ...shot.hangar } };
    const settings = { quality: 'high', difficulty: 'normal', shake: 1, ...shot.settings };
    await page.addInitScript(
      ([saved, chosen]) => {
        localStorage.setItem('spaceship.save', JSON.stringify(saved));
        localStorage.setItem('spaceship.settings', JSON.stringify(chosen));
        // The same dice for each take.
        let state = 0x2f6e2b1;
        Math.random = () => {
          state = (state + 0x6d2b79f5) | 0;
          let t = Math.imul(state ^ (state >>> 15), 1 | state);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      },
      [save, settings],
    );
    await page.goto(`${address}?page=game&mission=${shot.mission}&seed=trailer`);
    await page.waitForFunction(() => window.dev?.page.activeMission, null, { timeout: 120_000 });
    await page.evaluate(
      async (plan) => {
        const { Stage } = await import('/scripts/trailer/stage.mjs');
        const { shotOf: find } = await import('/scripts/trailer/shots.mjs');
        window.stage = new Stage(window.dev, find(plan.name), plan);
        await window.stage.prepare();
      },
      { name, width, height, sub: isDraft ? sub : (shot.sub ?? sub), storeUrl },
    );
    const count = Math.round(shot.seconds * 60);
    for (let first = 0; first < count; first += every * 4) {
      await page.evaluate(
        ([from, to, step]) => window.stage.film(from, to, step),
        [first, Math.min(count, first + every * 4), every],
      );
    }
    const { events, callouts } = await page.evaluate(() => window.stage.finish());
    await Promise.all(saving);
    if (callouts) {
      const data = JSON.stringify({ parts: CALLOUTS, frames: callouts });
      writeFileSync(join(folder, 'callouts.json'), data);
    }
    writeFileSync(join(folder, 'events.json'), JSON.stringify(events));
    console.log(`${name}: ${count} frames, ${((performance.now() - started) / 1000).toFixed(0)} s`);
  } catch (error) {
    console.log(`${name} FAILED in take ${attempt}`, error.stack);
    if (attempt < 3) hasFailed = true;
    else process.exitCode = 1;
  } finally {
    await browser.close();
  }
  if (hasFailed) await film(name, attempt + 1);
}

const queue = [...names];
await Promise.all(
  Array.from({ length: Math.min(jobs, queue.length) }, async () => {
    for (let name = queue.shift(); name; name = queue.shift()) await film(name);
  }),
);
store.close();
await vite.close();
process.exit();
