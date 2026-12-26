// Finishing stage of the trailer: cuts the footage to scripts/trailer/timeline.json, adds titles,
// transitions, grade and letterbox, and encodes the film.
//   node scripts/trailer/finish.mjs --draft            960x540, every 2nd frame -> draft.mp4
//   node scripts/trailer/finish.mjs                    3840x2160 -> 4K master and 1080p file
//   node scripts/trailer/finish.mjs --sheet            contact sheets, a picture each half beat
//   node scripts/trailer/finish.mjs --only 720,721     single frames (add --size 3840x2160)
//   node scripts/trailer/finish.mjs --check            timeline: frames, reading time, footage
//   node scripts/trailer/finish.mjs --verify <mp4>     decodes a film: length, frames, tags, sound
//   node scripts/trailer/finish.mjs --standin          makes stand-in footage from old pictures
//     --footage <dir>    footage folder (default .trailer/shots; <shot>/00000.jpg ...)
//     --audio <file>     sound (default .trailer/audio/mix.wav; silent when missing)
//     --timeline <file>  another timeline
//     --size 1920x1080, --step 2, --workers 3        size, every n-th frame, pages in parallel
//     --range a-b, --beats a-b                       only these frames or beats, then no encoding
//     --keep             leave frames alone that are already drawn (after an interruption)
//     --crf 21,22        quality of the 4K and the 1080p file (x264 CRF, lower is better)
//     --film <name>      name of the finished files (default spaceship_trailer_v3)
//     --no-encode, --encode-only                     frames only, or only the encoder
//     --clean            footage through the pipeline without grade and grain (colour checks)
//     --every 0.25       beats between the pictures of --sheet
// Output: .trailer/frames/<draft|final>/, .trailer/out/, .trailer/sheets/, .trailer/stills/
import { execFile, execFileSync } from 'node:child_process';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
} from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { Cues } from './finish/cues.mjs';
import { moveIndexToFront } from './finish/faststart.mjs';
import { makeStandins } from './finish/standin.mjs';

const HERE = import.meta.dirname;
const ROOT = resolve(HERE, '../..');
const WORK = join(ROOT, '.trailer');
const FONT = 'node_modules/@fontsource-variable/saira/files/saira-latin-wdth-normal.woff2';
const BLENDER = process.env.BLENDER ?? '/Applications/Blender.app/Contents/MacOS/Blender';
/** Frames given to a page at a time: long enough to read footage ahead. */
const BATCH = 24;
/** How often a batch is drawn again after the GPU has failed. */
const RETRIES = 5;
/** Batches after which a page is renewed: Chrome keeps the data of old pictures for too long. */
const PAGE_LIFE = 8;

const args = process.argv.slice(2);
const has = (name) => args.includes(`--${name}`);
const option = (name, fallback) => (has(name) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const draft = has('draft');
const sheet = has('sheet');
const [width, height] = option('size', draft || sheet ? '960x540' : '3840x2160')
  .split('x')
  .map(Number);
const step = Number(option('step', draft ? 2 : 1));
const workers = Math.min(4, Number(option('workers', 3)));
const footageDir = resolve(option('footage', join(WORK, 'shots')));
const audio = resolve(option('audio', join(WORK, 'audio/mix.wav')));
const timeline = JSON.parse(
  readFileSync(resolve(option('timeline', join(HERE, 'timeline.json'))), 'utf8'),
);
const cues = new Cues(timeline);
/** Name of the finished files. */
const film = option('film', 'spaceship_trailer_v3');
/** Quality of the two files, lower is better: sparks and grain at 60 fps need a lot of data. */
const [crf4k, crf1080] = option('crf', '21,22').split(',').map(Number);

const pad = (number) => String(number).padStart(5, '0');
const minutes = (start) => `${((performance.now() - start) / 1000).toFixed(1)} s`;

/** Which frames of each shot exist, as ranges: `{dawn: [[0, 119]]}`. */
function listFootage() {
  const found = {};
  for (const shot of new Set(cues.clips.map((clip) => clip.shot))) {
    const folder = join(footageDir, shot);
    if (!existsSync(folder)) continue;
    const numbers = readdirSync(folder)
      .map((file) => /^(\d{5})\.jpg$/.exec(file))
      .filter(Boolean)
      .map((match) => Number(match[1]))
      .sort((a, b) => a - b);
    const ranges = [];
    for (const number of numbers) {
      const last = ranges.at(-1);
      if (last && last[1] === number - 1) last[1] = number;
      else ranges.push([number, number]);
    }
    found[shot] = ranges;
  }
  return found;
}

function checkFootage(footage) {
  const missing = [];
  for (const clip of cues.clips) {
    const first = clip.from;
    const last = clip.from + clip.end - clip.start - 1;
    const ranges = footage[clip.shot] ?? [];
    if (ranges.some(([a, b]) => a <= first && b >= last)) continue;
    const have = ranges.map(([a, b]) => `${a}-${b}`).join(' ') || 'nothing';
    missing.push(`${clip.shot} (needs ${first}-${last}, has ${have.slice(0, 40)})`);
  }
  if (missing.length > 0) console.log(`footage missing: ${missing.join(', ')}`);
}

/** Labels that a shot brings along, see finish/callouts.mjs. */
function readCallouts() {
  const found = {};
  for (const { shot } of cues.clips) {
    const file = join(footageDir, shot, 'callouts.json');
    if (existsSync(file)) found[shot] = JSON.parse(readFileSync(file, 'utf8'));
  }
  return found;
}

/** Serves the page, the font and the footage, and takes the finished pictures. */
function serve(saveFrame, saveSheet) {
  const types = { html: 'text/html', mjs: 'text/javascript', woff2: 'font/woff2' };
  const send = (response, file, type) => {
    response.setHeader('Content-Type', type);
    createReadStream(file)
      .on('error', () => response.writeHead(404).end())
      .pipe(response);
  };
  const server = createServer(async (request, response) => {
    const [, kind, name, index] = request.url.split('/');
    if (request.method === 'POST') {
      const parts = [];
      for await (const part of request) parts.push(part);
      try {
        await (kind === 'frame' ? saveFrame : saveSheet)(Number(name), Buffer.concat(parts));
        response.writeHead(204).end();
      } catch (error) {
        console.error(error.message);
        response.writeHead(500).end();
      }
    } else if (kind === 'footage' && cues.clips.some((clip) => clip.shot === name))
      send(response, join(footageDir, name, `${pad(Number(index))}.jpg`), 'image/jpeg');
    else if (kind === 'font.woff2') send(response, join(ROOT, FONT), types.woff2);
    else if (/^[a-z]+\.(html|mjs)$/.test(kind))
      send(response, join(HERE, 'finish', kind), types[kind.split('.')[1]]);
    else response.writeHead(404).end();
  });
  return new Promise((done) => {
    server.listen(0, '127.0.0.1', () => done(server));
  });
}

async function openPages(server, count, footage) {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [
      '--use-angle=metal',
      '--enable-gpu',
      '--ignore-gpu-blocklist',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
    ],
  });
  const openPage = async () => {
    const page = await browser.newPage();
    page.on('console', (message) => {
      // Footage that vanished since the start is counted by the page itself.
      if (message.text().startsWith('Failed to load resource')) return;
      if (['error', 'warning'].includes(message.type()))
        console.log(`[${message.type()}] ${message.text()}`);
    });
    page.on('pageerror', (error) => console.log(`[pageerror] ${error.stack ?? error.message}`));
    await page.goto(`http://127.0.0.1:${server.address().port}/page.html`);
    await page.waitForFunction(() => window.finish !== undefined);
    await page.evaluate((options) => window.finish.open(options), {
      timeline,
      width,
      height,
      clean: has('clean'),
      footage,
      callouts: readCallouts(),
    });
    return page;
  };
  /** Runs work in a page; starts over in a new one when Chrome lost its graphics contexts. */
  const createWorker = async () => {
    let page = await openPage();
    let used = 0;
    const renew = async () => {
      await page.close().catch(() => undefined);
      page = await openPage();
      used = 0;
    };
    return async (work, data) => {
      if (used++ >= PAGE_LIFE) await renew();
      for (let attempt = 1; ; attempt++) {
        try {
          return await page.evaluate(work, data);
        } catch (error) {
          if (!/CONTEXT_LOST|Failed to fetch|crashed|closed/i.test(error.message)) throw error;
          if (attempt === RETRIES) throw error;
          const reason = error.message.split('\n')[0].slice(0, 80);
          console.log(`drawing a batch again (attempt ${attempt + 1}): ${reason}`);
          await new Promise((done) => setTimeout(done, 2000 * attempt));
          await renew();
        }
      }
    };
  };
  const run = await Promise.all(Array.from({ length: count }, createWorker));
  return { browser, run };
}

/** Frames asked for on the command line; all of them without --only, --range or --beats. */
function chooseFrames() {
  if (has('only')) return option('only').split(',').map(Number);
  let from = 0;
  let to = cues.length - 1;
  if (has('range')) [from, to] = option('range').split('-').map(Number);
  if (has('beats'))
    [from, to] = option('beats')
      .split('-')
      .map((beat) => cues.frame(Number(beat)));
  const frames = [];
  for (let frame = 0; frame < cues.length; frame += step)
    if (frame >= from && frame <= to) frames.push(frame);
  return frames;
}

async function draw(frames, folder, format) {
  const footage = listFootage();
  checkFootage(footage);
  mkdirSync(folder, { recursive: true });
  const file = (frame) =>
    join(folder, `${pad(frame)}.${format.type === 'image/png' ? 'png' : 'jpg'}`);
  if (has('keep')) frames = frames.filter((frame) => !existsSync(file(frame)));
  if (frames.length === 0) return;
  const start = performance.now();
  let done = 0;
  const server = await serve(async (frame, data) => {
    await writeFile(file(frame), data);
    done++;
    if (done % 200 === 0) console.log(`${done} of ${frames.length} frames, ${minutes(start)}`);
  });
  const count = Math.min(workers, Math.ceil(frames.length / 4));
  const { browser, run } = await openPages(server, count, footage);
  try {
    let next = 0;
    const lost = new Set();
    await Promise.all(
      run.map(async (evaluate) => {
        while (next < frames.length) {
          const batch = frames.slice(next, next + BATCH);
          next += BATCH;
          const gone = await evaluate(
            ([list, as]) => window.finish.render(list, as),
            [batch, format],
          );
          for (const item of gone) lost.add(item);
        }
      }),
    );
    if (lost.size > 0) console.log(`slates for footage that vanished: ${[...lost].join(', ')}`);
  } finally {
    await browser.close();
    server.close();
  }
  console.log(`${frames.length} frames ${width}x${height} in ${minutes(start)}: ${folder}`);
}

async function drawSheets() {
  const folder = join(WORK, 'sheets');
  mkdirSync(folder, { recursive: true });
  const footage = listFootage();
  checkFootage(footage);
  const every = Number(option('every', 0.5));
  const [from, to] = option('beats', `0-${timeline.beats}`).split('-').map(Number);
  let frames = [];
  for (let beat = from; beat < to; beat += every) frames.push(cues.frame(beat));
  if (has('range')) {
    const [a, b] = option('range').split('-').map(Number);
    frames = Array.from({ length: Math.floor((b - a) / step) + 1 }, (_, i) => a + i * step);
  }
  const server = await serve(undefined, async (number, data) => {
    const path = join(folder, `${option('name', 'sheet')}_${number + 1}.jpg`);
    await writeFile(path, data);
    console.log(path);
  });
  const layout = { columns: Number(option('columns', 4)), cell: Number(option('cell', 480)) };
  const perSheet = layout.columns * Number(option('rows', 6));
  const { browser, run } = await openPages(server, 1, footage);
  for (let i = 0; i * perSheet < frames.length; i++)
    await run[0](
      ([number, list, options]) => window.finish.sheet(number, list, options),
      [i, frames.slice(i * perSheet, (i + 1) * perSheet), layout],
    );
  await browser.close();
  server.close();
}

/** Frames that show footage but whose file is far too small to hold a picture. */
function findEmptyFrames(folder) {
  const least = (width * height) / 90;
  const empty = [];
  for (let frame = 0; frame < cues.length; frame += step) {
    const light = Math.max(0, ...cues.layersAt(frame).map((layer) => layer.light));
    const file = join(folder, `${pad(frame)}.jpg`);
    // The logo fades by itself at the very end.
    if (frame > cues.length - cues.fps / 2) break;
    if (light > 0.3 && existsSync(file) && statSync(file).size < least) empty.push(frame);
  }
  return empty;
}

/** Encodes the frames with Blender; `outputs` are `{file, scale, crf | megabytes}`. */
async function encode(folder, outputs) {
  const start = performance.now();
  for (let frame = 0; frame < cues.length; frame += step)
    if (!existsSync(join(folder, `${pad(frame)}.jpg`)))
      throw new Error(`Frame ${frame} is missing in ${folder}: draw it first`);
  const empty = findEmptyFrames(folder);
  if (empty.length > 0) console.log(`CHECK these frames, they look empty: ${empty.join(', ')}`);
  const out = join(WORK, 'out');
  mkdirSync(out, { recursive: true });
  const sound = existsSync(audio) ? audio : '';
  if (!sound) console.log(`no sound: ${audio} does not exist`);
  await Promise.all(
    outputs.map(async ({ file, megabytes, ...settings }) => {
      const path = join(out, file);
      const job = {
        folder,
        frames: Math.ceil(cues.length / step),
        step,
        fps: cues.fps / step,
        width,
        height,
        audio: sound,
        output: path,
        // What the sound needs of it is taken off.
        kilobits: megabytes && Math.round((megabytes * 8000 * cues.fps) / cues.length - 320),
        ...settings,
      };
      await new Promise((done, fail) => {
        execFile(
          BLENDER,
          [
            '--background',
            '--factory-startup',
            '--python-exit-code',
            '1',
            '--python',
            join(HERE, 'finish/encode.py'),
            '--',
            JSON.stringify(job),
          ],
          { maxBuffer: 1 << 28 },
          (error, stdout, stderr) => {
            if (error)
              fail(new Error(`Blender: ${error.message}\n${stdout.slice(-2000)}\n${stderr}`));
            else done();
          },
        );
      });
      const size = await moveIndexToFront(path);
      console.log(`${path}  ${(size / 1e6).toFixed(1)} MB, ${minutes(start)}`);
    }),
  );
}

/** Decodes a film with the player of macOS and prints what is in it. */
function verify(file) {
  const probe = join(WORK, 'probe');
  const run = (command, list) => execFileSync(command, list, { encoding: 'utf8' });
  run('xcrun', ['swiftc', '-O', join(HERE, 'finish/probe.swift'), '-o', probe]);
  console.log(`expected ${cues.length} frames, ${(cues.length / cues.fps).toFixed(3)} s`);
  console.log(run(probe, [resolve(file)]));
}

if (has('verify')) verify(option('verify'));
else if (has('check')) {
  console.log(`${cues.length} frames, ${(cues.length / cues.fps).toFixed(2)} s`);
  for (const clip of cues.clips)
    console.log(
      `${pad(clip.start)}-${pad(clip.end - 1)}  ${clip.shot.padEnd(12)} in: ${clip.in.padEnd(6)}` +
        ` footage ${clip.from}-${clip.from + clip.end - clip.start - 1}`,
    );
  for (const note of cues.review()) console.log(note);
  checkFootage(listFootage());
} else if (has('standin')) await makeStandins({ root: ROOT, work: WORK, cues });
else if (sheet) await drawSheets();
else {
  const partial = has('only') || has('range') || has('beats');
  const folder = has('only')
    ? join(WORK, 'stills')
    : join(WORK, 'frames', option('name', draft ? 'draft' : 'final'));
  if (!has('encode-only'))
    await draw(
      chooseFrames(),
      folder,
      has('only') ? { type: 'image/png' } : { type: 'image/jpeg', quality: draft ? 0.95 : 1 },
    );
  if (!partial && !has('no-encode'))
    await encode(
      folder,
      draft
        ? [{ file: 'draft.mp4', scale: 1, crf: 20 }]
        : [
            { file: `${film}_4k.mp4`, scale: 1, crf: crf4k },
            { file: `${film}_1080p.mp4`, scale: 1080 / height, crf: crf1080 },
            // For chats: a fixed bit rate gives about the same size for every version.
            { file: `${film}_1080p_small.mp4`, scale: 1080 / height, megabytes: 45 },
          ],
    );
}
