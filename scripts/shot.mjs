// Drives a page of the running dev server in headless Chrome and saves screenshots.
//   node scripts/shot.mjs <page-or-query> [options]
//     --port 5173        dev server port
//     --out <dir>        output folder (default: .shots, not committed)
//     --size 1600x900    viewport
//     --run "<js>"       evaluated in the page before the shot; `dev` is window.dev.
//                        The render loop is stopped first, so `dev.frame(1/60)` steps time.
//     --name <file>      file name without extension; repeat --run/--name for several shots
//     --windows          pretend to be Chrome on Windows. Babylon.js turns uniform buffers off
//                        on a Mac, so shaders take another path there: check both
//     --fps              also measure real frames per second for two seconds
// Prints console errors and the value of each --run expression.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const query = args[0]?.startsWith('--') || !args[0] ? '' : args.shift();
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index < 0 ? fallback : args[index + 1];
};
const steps = [];
args.forEach((arg, i) => {
  if (arg === '--run') steps.push({ run: args[i + 1] });
  if (arg === '--name') {
    const last = steps.at(-1);
    if (last && !last.name) last.name = args[i + 1];
    else steps.push({ name: args[i + 1] });
  }
});
if (steps.length === 0) steps.push({ name: 'shot' });

const [width, height] = option('size', '1600x900').split('x').map(Number);
const out = option('out', '.shots');
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'],
});
const page = await browser.newPage({
  viewport: { width, height },
  ...(args.includes('--windows') && {
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  }),
});
let failed = false;
page.on('console', (message) => {
  if (!['error', 'warning'].includes(message.type())) return;
  if (message.type() === 'error') failed = true;
  console.log(`[${message.type()}] ${message.text()}`);
});
page.on('pageerror', (error) => {
  failed = true;
  console.log(`[pageerror] ${error.stack ?? error.message}`);
});

const search = query && !query.includes('=') ? `page=${query}` : query;
await page.goto(`http://localhost:${option('port', '5173')}/?${search}`);
await page.waitForFunction(() => window.dev !== undefined, null, { timeout: 60_000 });
await page.waitForFunction(() => window.dev.page.scene.isReady(), null, { timeout: 60_000 });

if (args.includes('--fps')) {
  await page.waitForTimeout(1500);
  const fps = await page.evaluate(async () => {
    let frames = 0;
    const start = performance.now();
    while (performance.now() - start < 2000) {
      await new Promise(requestAnimationFrame);
      frames++;
    }
    const { scene } = window.dev.page;
    return {
      fps: Math.round((frames / (performance.now() - start)) * 1000),
      meshes: scene.getActiveMeshes().length,
      triangles: Math.round(scene.getActiveIndices() / 3),
    };
  });
  console.log('performance', JSON.stringify(fps));
}

await page.evaluate(() => window.dev.engine.stopRenderLoop());
for (const [index, step] of steps.entries()) {
  if (step.run) {
    const value = await page.evaluate(async (code) => {
      const dev = window.dev;
      const run = new Function('dev', `return (async () => { ${code} })()`);
      return JSON.stringify(await run(dev));
    }, step.run);
    if (value !== undefined) console.log(`run ${index + 1}:`, value);
  }
  // Shaders may compile in parallel: draw until the scene is ready, then once more.
  await page.waitForFunction(() => window.dev.page.scene.isReady(), null, { timeout: 60_000 });
  await page.evaluate(() => window.dev.frame(0));
  const path = join(out, `${step.name ?? `shot${index + 1}`}.png`);
  await page.screenshot({ path });
  console.log(path);
}
await browser.close();
process.exitCode = failed ? 1 : 0;
