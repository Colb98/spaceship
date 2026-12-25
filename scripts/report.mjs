// Builds the game and writes it as one dated, self-contained HTML file:
//   dist/<package-name>_<YYYY-MM-DD>.html
// Run at the end of the day: `npm run report` (optional suffix: `npm run report -- demo`).
import { execFileSync } from 'node:child_process';
import { readFileSync, renameSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

execFileSync('npm', ['run', 'build'], {
  cwd: root,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

const now = new Date();
const pad = (value) => String(value).padStart(2, '0');
const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const suffix = process.argv[2] ? `_${process.argv[2].replace(/[^\w-]+/g, '-')}` : '';
const output = join(root, 'dist', `${pkg.name}_${date}${suffix}.html`);

renameSync(join(root, 'dist', 'index.html'), output);

const sizeMb = (statSync(output).size / 1024 / 1024).toFixed(2);
console.log(`\nReport written: ${output} (${sizeMb} MB)`);
