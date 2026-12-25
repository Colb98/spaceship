# Spaceship

H5 game built with [Babylon.js](https://www.babylonjs.com/), TypeScript and Vite.

## Getting started

Requires Node.js 20.19 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:5173. The dev server also listens on the local network, so a phone on
the same Wi-Fi can open `http://<your-ip>:5173`.

`npm install` also turns on the commit message hook in `.githooks/`.

## Commands

| Command                         | Does                                                                            |
| ------------------------------- | ------------------------------------------------------------------------------- |
| `npm run dev`                   | Dev server with hot reload                                                      |
| `npm run check`                 | Type check, ESLint and Prettier check                                           |
| `npm run build`                 | Production build to `dist/index.html`                                           |
| `npm run build:web`             | Folder `dist/web/` for a web server: each mission loads what it needs           |
| `npm run preview`               | Serve the production build at http://localhost:4173                             |
| `npm run report`                | Dated standalone file `dist/spaceship_<YYYY-MM-DD>.html`                        |
| `npm run share`                 | Lets computers on the same network play the newest report                       |
| `npm run campaign`              | The bot flies whole campaigns: difficulty, money, times                         |
| `node scripts/trailer/film.mjs` | Films the trailer in the game, see [scripts/trailer](scripts/trailer/README.md) |
| `npm run format`                | Format the code with Prettier                                                   |

## Daily report

`npm run report` builds the whole game, assets included, into one HTML file in `dist/`
that runs by double-clicking it, with no server. `npm run report -- <label>` adds a label
to the file name. `dist/` is not committed.

## Project layout

```
src/        game source
assets/     runtime assets (models, textures, audio)
art/        Blender sources and scripts
docs/       documentation
scripts/    build and tooling scripts
dist/       build output and standalone reports
```

## Contributing

Read [docs/conventions.md](docs/conventions.md) (commit format, one change per commit, code
style) and [docs/asset-pipeline.md](docs/asset-pipeline.md) before your first commit.
