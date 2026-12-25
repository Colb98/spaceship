// Walks through the real game as a new player does, with an empty browser, and takes pictures:
// title, difficulty, star map, briefing, first flight with its hints, pause, settings, defeat,
// result, workshop, second mission. The autopilot flies where a mission has to be won.
//   node scripts/flow.mjs [--lang en|vi] [--size 1600x900] [--out .shots] [--port 5173]
//     --pad      with a simulated game controller instead of mouse and keyboard
//     --only     names of the steps to stop after, for example `briefing`
// Prints all console errors, and every text that does not fit into its box.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index < 0 ? fallback : args[index + 1];
};
const language = option('lang', 'en');
const size = option('size', '1600x900');
const [width, height] = size.split('x').map(Number);
const isPad = args.includes('--pad');
const stopAfter = option('only', '');
const out = option('out', '.shots');
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'],
});
const page = await browser.newPage({ viewport: { width, height } });
let problems = 0;
const report = (text) => {
  problems++;
  console.log(text);
};
page.on('console', (message) => {
  if (['error', 'warning'].includes(message.type()))
    report(`[${message.type()}] ${message.text()}`);
});
page.on('pageerror', (error) => report(`[pageerror] ${error.stack ?? error.message}`));

await page.addInitScript((lang) => {
  if (!localStorage.getItem('spaceship.settings')) {
    localStorage.setItem('spaceship.settings', JSON.stringify({ language: lang, quality: 'low' }));
  }
}, language);
if (isPad) await page.addInitScript(simulatePad);

/** A controller that scripts can press: `pad.press(0)`, `pad.stick(2, 0.5)`. */
function simulatePad() {
  const state = {
    id: 'Simulated Xbox Controller (STANDARD GAMEPAD Vendor: 045e Product: 02fd)',
    index: 0,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    timestamp: 0,
    vibrationActuator: {
      playEffect: (_, { strongMagnitude, weakMagnitude }) => {
        window.pad.rumbles.push([strongMagnitude, weakMagnitude]);
        return Promise.resolve('complete');
      },
    },
  };
  window.pad = {
    state,
    rumbles: [],
    isPlugged: true,
    set: (button, isDown) => {
      state.buttons[button] = { pressed: isDown, touched: isDown, value: isDown ? 1 : 0 };
    },
    stick: (axis, value) => {
      state.axes[axis] = value;
    },
  };
  navigator.getGamepads = () => (window.pad.isPlugged ? [state, null, null, null] : [null]);
}

const wait = (ms) => page.waitForTimeout(ms);
/** Holds a button for some frames, however long they take. */
const padPress = async (button) => {
  const frames = () =>
    page.evaluate(async () => {
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    });
  await page.evaluate((b) => window.pad.set(b, true), button);
  await frames();
  await page.evaluate((b) => window.pad.set(b, false), button);
  await frames();
};

/** Boxes whose text is cut off or runs over their edge, and boxes outside of the window. */
async function checkLayout(name) {
  const found = await page.evaluate(() => {
    const bad = [];
    const isVisible = (node) => {
      const style = getComputedStyle(node);
      const box = node.getBoundingClientRect();
      if (style.visibility === 'hidden' || style.display === 'none') return false;
      if (Number(style.opacity) === 0 || box.width < 1 || box.height < 1) return false;
      return !node.closest('.is-leaving, .hud.is-off');
    };
    for (const node of document.querySelectorAll('#overlay *')) {
      const hasText = [...node.childNodes].some((c) => c.nodeType === 3 && c.data.trim() !== '');
      if (!hasText || !isVisible(node) || node.closest('svg')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const text = range.getBoundingClientRect();
      const label = `"${node.textContent.trim().slice(0, 50)}" (.${node.className})`;
      const isScrolled = node.closest('[data-scroll], .credits-roll');
      if (node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflowX !== 'visible')
        bad.push(`cut off: ${label}`);
      if (isScrolled) continue;
      if (
        text.left < -1 ||
        text.right > innerWidth + 1 ||
        text.top < -1 ||
        text.bottom > innerHeight + 1
      )
        bad.push(`outside the window: ${label}`);
      const parent = node.closest('button, .screen, .message, .lesson');
      const box = parent?.getBoundingClientRect();
      if (
        box &&
        (text.right > box.right + 1 ||
          text.left < box.left - 1 ||
          text.bottom > box.bottom + innerHeight / 300)
      )
        bad.push(`runs over its box: ${label}`);
    }
    const missing = document
      .querySelector('#overlay')
      .innerText.match(/\b[a-z]+\.[a-zA-Z0-9.-]+\b|\{\w+\}|undefined|NaN/g);
    if (missing) bad.push(`raw key: ${missing.join(' ')}`);
    return [...new Set(bad)];
  });
  for (const text of found) report(`[layout] ${name}: ${text}`);
}

const shoot = async (name, settle = 700) => {
  await wait(settle);
  await checkLayout(name);
  const path = join(out, `flow_${language}_${size}${isPad ? '_pad' : ''}_${name}.png`);
  await page.screenshot({ path });
  console.log(path);
  if (name === stopAfter) {
    await browser.close();
    process.exit(0);
  }
};
const key = (name) => page.locator(`.screen:not(.is-leaving) [data-key="${name}"]`);
const click = async (name) => {
  if (!isPad) {
    await key(name).click();
    return;
  }
  // With the controller the focus has to get there first: checked by walking, not by jumping.
  await page.evaluate((k) => {
    document.querySelector(`.screen:not(.is-leaving) [data-key="${k}"]`)?.focus();
  }, name);
  await padPress(0);
};
const waitForMission = () =>
  page.waitForFunction(
    () => window.dev.page.activeMission && !window.dev.page.activeMission.isPaused,
    null,
    {
      timeout: 90_000,
    },
  );
/** The autopilot flies on to the end of the mission, or until the ship is lost. */
const flyToTheEnd = (isLost = false) =>
  page.evaluate(async (mustLose) => {
    const { dev } = window;
    const scene = dev.page.activeMission;
    const { Autopilot } = await import('/src/gameplay/bot/Autopilot.ts');
    const bot = new Autopilot(scene.mission);
    dev.engine.stopRenderLoop();
    scene.pilot = (dt) => bot.read(dt);
    if (mustLose) scene.world.destroy(scene.player);
    for (let i = 0; i < 60 * 900 && dev.page.activeMission; i++) dev.frame(1 / 60);
    dev.engine.runRenderLoop(() => dev.frame(Math.min(dev.engine.getDeltaTime() / 1000, 0.1)));
    return scene.mission.status;
  }, isLost);

/** Flies until the mission is won, like anybody else would. */
const winFor = async (id) => {
  for (let i = 0; i < 6; i++) {
    const status = await flyToTheEnd();
    console.log(`${id}:`, status);
    if (status === 'won') return;
    await wait(500);
    await click('restart');
    await waitForMission();
  }
};

await page.goto(`http://localhost:${option('port', '5173')}/`);
await page.waitForFunction(() => window.dev !== undefined, null, { timeout: 60_000 });
await shoot('title', 1500);
if (isPad) {
  await padPress(13);
  await padPress(12);
  await shoot('title-walked', 200);
}
await click('newGame');
await shoot('difficulty');
await click('difficulty-normal');
await shoot('map');
await click('mission-1-1');
await shoot('briefing');
await click('launch');
await waitForMission();
await shoot('flight-aim', 2400);
if (isPad) {
  await page.evaluate(() => window.pad.stick(2, 0.6));
  await wait(900);
  await page.evaluate(() => window.pad.stick(2, 0));
} else {
  for (let i = 0; i < 40; i++) {
    await page.mouse.move(width / 2 + i * 14, height / 2 + (i % 5));
    await wait(16);
  }
}
await shoot('flight-throttle', 2600);
if (isPad) {
  await page.evaluate(() => window.pad.stick(1, -1));
  await wait(700);
  await page.evaluate(() => window.pad.stick(1, 0));
} else {
  await page.keyboard.down('w');
  await wait(700);
  await page.keyboard.up('w');
}
await shoot('flight-boost', 2600);
if (isPad) await padPress(9);
else await page.keyboard.press('p');
await shoot('pause');
await click('settings');
for (const name of ['game', 'flight', 'keys', 'pad', 'picture', 'sound', 'save']) {
  await key(`page-${name}`).click();
  await shoot(`settings-${name}`, 250);
}
if (isPad) await padPress(1);
else await page.keyboard.press('Escape');
await wait(400);
await click('resume');
await waitForMission();
const state = await page.evaluate(() => ({
  isCaptured: document.pointerLockElement !== null,
  isPaused: window.dev.page.activeMission.isPaused,
}));
console.log('after resuming', JSON.stringify(state));
console.log('lost on purpose:', await flyToTheEnd(true));
await shoot('defeat');
await click('restart');
await waitForMission();
await winFor('1-1');
await shoot('result', 1500);
await click('workshop');
await shoot('workshop-parts', 1500);
for (const tab of ['hull', 'primary', 'secondary', 'ammo', 'abilities', 'look']) {
  await key(`tab-${tab}`).click();
  await shoot(`workshop-${tab}`, 500);
}
await key('back').click();
await shoot('map-after');
await click('mission-1-2');
await shoot('briefing-2');
await click('launch');
await waitForMission();
await shoot('flight-2', 3500);
await winFor('1-2');
await shoot('result-2', 1500);
if (isPad) console.log('rumbles', await page.evaluate(() => window.pad.rumbles.length));
await browser.close();
console.log(problems === 0 ? 'no problems' : `${problems} problems`);
process.exitCode = problems === 0 ? 0 : 1;
