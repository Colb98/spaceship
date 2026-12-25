// Lets the bot play the campaign without a browser and reports whether it is balanced.
//   node scripts/campaign.mjs run  [--difficulty easy,normal,hard] [--seeds 8] [--taste sensible|collector|thrifty]
//     plays all fifty missions in order from an empty save, buys in the workshop between them and
//     repeats what it lost: attempts, minutes, stars, scrap and cores, level of the ship parts
//   node scripts/campaign.mjs odds [--missions 8-4,9] [--seeds 10] [--ship typical|plain]
//     chance to win each mission with the ship a player brings to it (src/campaign/trial/hangars.ts)
//     or with the plain one of the tests (src/chapters/loadouts.ts)
//     --hangar   changes of the typical ship: '{"primary":"beamLaser","hull":"gunship"}'
//     --threat   instead of the numbers in src/chapters/threat.ts: '{"hardness":1.5,"bite":1.2}'
//     --why      also print why and during which task the losses happened
// Common: --skill 0.7 (hand of the bot, 0 to 1), --last 3 (only chapters up to this one),
//         --workers 10, --json file. Takes a few minutes; `npm run test` does not run it.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

const root = fileURLToPath(new URL('..', import.meta.url));

if (!isMainThread) {
  const { runTrial } = await import(workerData.bundle);
  parentPort.on('message', ({ index, job }) => {
    parentPort.postMessage({ index, result: runTrial(job) });
  });
} else {
  await main();
}

async function main() {
  const [mode = 'run', ...args] = process.argv.slice(2);
  const option = (name, fallback) => {
    const index = args.indexOf(`--${name}`);
    return index < 0 ? fallback : args[index + 1];
  };
  const difficulties = option('difficulty', 'easy,normal,hard').split(',');
  const seeds = Array.from({ length: Number(option('seeds', '8')) }, (_, i) => `s${i + 1}`);
  const skill = option('skill') === undefined ? undefined : Number(option('skill'));
  const last = Number(option('last', '10'));
  const workers = Number(option('workers', String(Math.max(1, availableParallelism() - 3))));

  const bundle = await bundleTrial();
  const { CHAPTERS } = await import(bundle);
  const report = { mode, args, results: {} };
  if (mode === 'odds') {
    const wanted = option('missions', '').split(',').filter(Boolean);
    const missions = Object.values(CHAPTERS)
      .flat()
      .filter(({ chapter }) => chapter <= last)
      .map(({ id }) => id)
      .filter(
        (id) => wanted.length === 0 || wanted.some((w) => id === w || id.startsWith(`${w}-`)),
      );
    const hangar = option('hangar') && JSON.parse(option('hangar'));
    const threat = option('threat') && JSON.parse(option('threat'));
    const ship = option('ship', 'typical');
    const jobs = missions.flatMap((missionId) =>
      difficulties.flatMap((difficulty) =>
        seeds.map((seed) => ({
          kind: 'odds',
          missionId,
          difficulty,
          seed,
          ship,
          hangar,
          threat,
          skill,
        })),
      ),
    );
    const results = await runAll(bundle, jobs, workers);
    report.results = jobs.map((job, i) => ({ ...job, ...results[i] }));
    printOdds(missions, difficulties, report.results, args.includes('--why'));
  } else {
    const taste = option('taste', 'sensible');
    const jobs = difficulties.flatMap((difficulty) =>
      seeds.map((seed) => ({ kind: 'campaign', difficulty, seed, taste, last, skill })),
    );
    const results = await runAll(bundle, jobs, workers);
    report.results = jobs.map((job, i) => ({ ...job, missions: results[i] }));
    for (const difficulty of difficulties) {
      const runs = report.results.filter((entry) => entry.difficulty === difficulty);
      printCampaign(difficulty, runs, args.includes('--why'));
    }
  }
  const json = option('json');
  if (json) writeFileSync(json, JSON.stringify(report, null, 1));
  rmSync(fileURLToPath(bundle));
}

/** One plain module of the simulation, so that every worker starts at once. */
async function bundleTrial() {
  const { build } = await import('vite');
  const outDir = join(root, 'node_modules/.cache/campaign');
  mkdirSync(outDir, { recursive: true });
  const name = `trial-${process.pid}.mjs`;
  await build({
    root,
    configFile: false,
    logLevel: 'error',
    resolve: { tsconfigPaths: true },
    build: {
      ssr: join(root, 'src/campaign/trial/index.ts'),
      outDir,
      emptyOutDir: false,
      minify: false,
      rollupOptions: { output: { entryFileNames: name } },
    },
    ssr: { noExternal: true },
  });
  return pathToFileURL(join(outDir, name)).href;
}

/** Runs the jobs on all workers, the results come back in the order of the jobs. */
function runAll(bundle, jobs, count) {
  const results = new Array(jobs.length);
  let next = 0;
  let done = 0;
  return new Promise((resolve, reject) => {
    if (jobs.length === 0) resolve(results);
    for (let i = 0; i < Math.min(count, jobs.length); i++) {
      const worker = new Worker(new URL(import.meta.url), { workerData: { bundle } });
      const feed = () => {
        if (next >= jobs.length) return void worker.terminate();
        const index = next++;
        worker.postMessage({ index, job: jobs[index] });
      };
      worker.on('error', reject);
      worker.on('message', ({ index, result }) => {
        results[index] = result;
        done++;
        if (process.stderr.isTTY) process.stderr.write(`\r${done}/${jobs.length} `);
        if (done === jobs.length) resolve(results);
        feed();
      });
      feed();
    }
  });
}

// Reports -------------------------------------------------------------------------------------

function mean(values) {
  return values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;
}

function table(rows) {
  const widths = rows[0].map((_, column) => Math.max(...rows.map((row) => row[column].length)));
  for (const row of rows) {
    console.log(
      row
        .map((cell, i) => (i === 0 ? cell.padEnd(widths[i]) : cell.padStart(widths[i])))
        .join('  '),
    );
  }
}

function printOdds(missions, difficulties, results, hasReasons) {
  const rows = [
    ['mission', ...difficulties.flatMap((d) => [`${d} won`, 'min', 'stars', 'hull', 'scrap'])],
  ];
  const chapters = new Map();
  for (const id of missions) {
    const row = [id];
    for (const difficulty of difficulties) {
      const own = results.filter((r) => r.missionId === id && r.difficulty === difficulty);
      const won = own.filter((r) => r.isWon);
      const key = `${id.split('-')[0]}/${difficulty}`;
      chapters.set(key, [...(chapters.get(key) ?? []), won.length / own.length]);
      row.push(
        `${Math.round((won.length / own.length) * 100)}%`,
        mean(won.map((r) => r.seconds / 60)).toFixed(1),
        mean(won.map((r) => r.stars)).toFixed(1),
        mean(won.map((r) => r.closeness)).toFixed(2),
        mean(won.map((r) => r.scrap)).toFixed(0),
      );
    }
    rows.push(row);
  }
  table(rows);
  console.log();
  table([
    ['chapter', ...difficulties],
    ...[...new Set(missions.map((id) => id.split('-')[0]))].map((chapter) => [
      chapter,
      ...difficulties.map((d) => `${Math.round(mean(chapters.get(`${chapter}/${d}`)) * 100)}%`),
    ]),
  ]);
  if (!hasReasons) return;
  for (const id of missions) {
    for (const difficulty of difficulties) {
      const lost = results.filter(
        (r) => r.missionId === id && r.difficulty === difficulty && !r.isWon,
      );
      if (lost.length === 0) continue;
      console.log(`\n${id} ${difficulty}`);
      for (const { seed, reason, during, seconds, damage } of lost) {
        const sources = Object.entries(damage)
          .sort(([, a], [, b]) => b - a)
          .map(([kind, amount]) => `${kind} ${Math.round(amount)}`);
        console.log(
          `  ${seed} ${(seconds / 60).toFixed(1)} min  ${reason} (${during})  ${sources.join(', ')}`,
        );
      }
    }
  }
}

function printCampaign(difficulty, runs, hasReasons) {
  console.log(`\n=== ${difficulty}, ${runs.length} campaigns`);
  const head = [
    'mission',
    'level',
    'tries',
    'worst',
    'min',
    'stars',
    'found',
    'reward',
    'spent',
    'left',
    'cores',
  ];
  const rows = [head];
  const count = runs[0].missions.length;
  for (let i = 0; i < count; i++) {
    const own = runs.map(({ missions }) => missions[i]);
    const of = (key) => mean(own.map((record) => record[key]));
    rows.push([
      own[0].id,
      of('level').toFixed(1),
      of('attempts').toFixed(1),
      String(Math.max(...own.map((record) => record.attempts))),
      (of('seconds') / 60).toFixed(1),
      of('stars').toFixed(1),
      of('scrapFound').toFixed(0),
      of('reward').toFixed(0),
      of('spent').toFixed(0),
      of('scrapLeft').toFixed(0),
      of('coresLeft').toFixed(1),
    ]);
  }
  table(rows);

  const chapters = [
    [
      'chapter',
      'tries',
      'hours',
      'stars',
      'earned',
      'spent',
      'cores +',
      'level in',
      'bought (share of the campaigns)',
    ],
  ];
  for (let chapter = 1; chapter <= count / 5; chapter++) {
    const own = runs.map(({ missions }) => missions.slice((chapter - 1) * 5, chapter * 5));
    const total = (key) =>
      mean(own.map((list) => list.reduce((sum, record) => sum + record[key], 0)));
    const bought = new Map();
    for (const list of own) {
      for (const id of list.flatMap((record) => record.bought))
        bought.set(id, (bought.get(id) ?? 0) + 1);
    }
    for (const part of ['engine', 'wings', 'hull', 'cockpit', 'reactor']) bought.delete(part);
    chapters.push([
      String(chapter),
      total('attempts').toFixed(1),
      (total('allSeconds') / 3600).toFixed(2),
      total('stars').toFixed(1),
      (total('scrapFound') + total('reward')).toFixed(0),
      total('spent').toFixed(0),
      total('cores').toFixed(1),
      mean(own.map((list) => list[0].level)).toFixed(1),
      [...bought].map(([id, n]) => `${id} ${Math.round((n / runs.length) * 100)}%`).join(', '),
    ]);
  }
  console.log();
  table(chapters);
  const all = runs.map(({ missions }) => missions);
  const sum = (key) =>
    mean(all.map((list) => list.reduce((total, record) => total + record[key], 0)));
  console.log(
    `\n${difficulty}: ${sum('attempts').toFixed(1)} attempts, ${(sum('allSeconds') / 3600).toFixed(1)} h of flight, ` +
      `${sum('stars').toFixed(0)} of ${count * 3} stars, waved through ${mean(all.map((list) => list.filter((r) => !r.isBeaten).length)).toFixed(1)}`,
  );
  if (!hasReasons) return;
  for (let i = 0; i < count; i++) {
    const losses = all.flatMap((list) => list[i].losses);
    const counted = new Map();
    for (const text of losses) counted.set(text, (counted.get(text) ?? 0) + 1);
    for (const [text, n] of counted) console.log(`  ${all[0][i].id}  ${n}x ${text}`);
  }
}
