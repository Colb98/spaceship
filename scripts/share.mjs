// Lets other computers on the same network play the newest file of `npm run report`.
//   npm run share [-- --port 8080]
// It serves this one file and nothing else, as it was when the script started: a new build does
// not disturb anybody who is playing. Start the script again to hand out the new one.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const args = process.argv.slice(2);
const port = Number(args[args.indexOf('--port') + 1] || 8080);

const [file] = readdirSync('dist')
  .filter((name) => /^spaceship_.*\.html$/.test(name))
  .map((name) => join('dist', name))
  .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
if (!file) {
  console.error('Nothing to share yet: run `npm run report` first.');
  process.exit(1);
}

/** Addresses of home and office networks. Everybody else, a VPN included, is turned away. */
const isLocal = (address = '') =>
  /^(::ffff:)?(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address);

const page = readFileSync(file);
const packed = gzipSync(page, { level: 6 });
const etag = `"${statSync(file).mtimeMs.toString(36)}"`;

createServer((request, response) => {
  if (!isLocal(request.socket.remoteAddress)) {
    request.socket.destroy();
    return;
  }
  const { pathname } = new URL(request.url ?? '/', 'http://game');
  if (pathname !== '/' || !['GET', 'HEAD'].includes(request.method ?? '')) {
    response.writeHead(404).end();
    return;
  }
  const headers = { ETag: etag, 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding' };
  if (request.headers['if-none-match'] === etag) {
    response.writeHead(304, headers).end();
    return;
  }
  const isPacked = /\bgzip\b/.test(request.headers['accept-encoding'] ?? '');
  const body = isPacked ? packed : page;
  response.writeHead(200, {
    ...headers,
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': body.length,
    ...(isPacked ? { 'Content-Encoding': 'gzip' } : {}),
  });
  response.end(request.method === 'HEAD' ? undefined : body);
  // On all addresses at once: a laptop that changes its network keeps the game open.
}).listen(port, '0.0.0.0', () => {
  console.log(`${file}, ${(packed.length / 1e6).toFixed(0)} MB to load. Open one of these:`);
  const own = Object.values(networkInterfaces()).flat();
  for (const entry of own) {
    if (entry?.family !== 'IPv4' || entry.internal || !isLocal(entry.address)) continue;
    console.log(`  http://${entry.address}:${port}/`);
  }
  if (process.platform !== 'darwin') return;
  // The name stays the same when the address changes.
  const name = execFileSync('scutil', ['--get', 'LocalHostName'], { encoding: 'utf8' }).trim();
  console.log(`  http://${name}.local:${port}/`);
});
