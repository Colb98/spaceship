# Spaceship

H5 game built with Babylon.js, TypeScript and Vite. Shared repository: several people and
their agents commit here. This is a finished product, not a prototype: aim for the best
quality you can reach in code, visuals and feel.

Read before working:

- [docs/PLAN.md](docs/PLAN.md): game design, chapters, milestones and quality gates (Vietnamese)
- [docs/conventions.md](docs/conventions.md): commit rules and code conventions
- [docs/asset-pipeline.md](docs/asset-pipeline.md): modelling, export and loading of assets

## Commands

| Command          | Does                                                            |
| ---------------- | --------------------------------------------------------------- |
| `npm run dev`    | Dev server at http://localhost:5173 (also on the local network) |
| `npm run check`  | Type check, ESLint, Prettier check and tests                    |
| `npm run test`   | Vitest: rules, generation, autoplay bot                         |
| `npm run build`  | Type check, then build `dist/index.html`                        |
| `npm run shot`   | Headless screenshots of a page, see `scripts/shot.mjs`          |
| `npm run report` | Build the dated standalone file `dist/spaceship_<date>.html`    |
| `npm run format` | Format everything with Prettier                                 |

## Layout

```
src/        game source
  core/       engine, loop, input, seeded RNG, events, save
  contracts/  shared types and events between areas
  gameplay/   pure simulation: flight, weapons, damage, AI, bosses, missions
  chapters/   data of the ten chapters
  world/      gen/ pure generation, render/ planets, stars, nebulae, asteroids
  view/       ship views, camera rig, projectiles
  vfx/        sparks, explosions, telegraphs, post processing
  ui/ audio/  HUD and menus; sound
assets/     runtime assets, imported by code: models/ textures/ audio/
art/        asset sources: blender/ (.blend) and scripts/ (Blender Python)
docs/       documentation
scripts/    build and tooling scripts
dist/       build output and end-of-day standalone HTML reports (not committed)
```

## Rules

1. **Commits**: `<type>(<scope>): <summary>`, types `feat fix chore docs refactor perf
style test build ci asset revert`. One feature, one fix or one other change per commit,
   committed as soon as it works. Never mix unrelated changes in a commit. Commit without
   being asked after each finished change; push only when asked.
2. **Before each commit**: `npm run check` and `npm run build` pass, and the change has
   been looked at in the running game (dev server, no console errors).
3. **Codebase navigation**: use the codebase-memory graph (`search_graph`, `trace_path`,
   `get_code_snippet`) before grep for structural questions. Index the repository when it
   is not indexed, and check coverage for the files you rely on.
4. **Assets**: missing art is modelled in Blender (a Blender MCP server when connected,
   otherwise headless `blender --background --python art/scripts/<name>.py`), previewed,
   then exported to `assets/`. No placeholder primitives in committed work.
5. **Babylon.js imports**: module paths only (`@babylonjs/core/Meshes/mesh`), never the
   package root.
6. **Standalone build**: the game must keep working as one HTML file opened from disk.
   Every asset is imported from `@assets/…`; nothing is fetched from a path or a remote URL
   at run time.
7. **Simulation is pure**: `src/gameplay/` and `src/world/gen/` never touch the scene, the
   DOM or `Math.random`. See docs/conventions.md, Structure.
8. **Telegraphs**: every attack that can lower a ship part by a state must emit a red
   telegraph at least 0.8 s before it lands, matching its hit volume. That red is used for
   nothing else.
9. **End of day**: `npm run report` produces the standalone HTML to send as the daily
   report.
