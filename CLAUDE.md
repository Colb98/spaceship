# Spaceship

H5 game built with Babylon.js, TypeScript and Vite. Shared repository: several people and
their agents commit here. This is a finished product, not a prototype: aim for the best
quality you can reach in code, visuals and feel.

Read before working:

- [docs/conventions.md](docs/conventions.md): commit rules and code conventions
- [docs/asset-pipeline.md](docs/asset-pipeline.md): modelling, export and loading of assets

## Commands

| Command          | Does                                                            |
| ---------------- | --------------------------------------------------------------- |
| `npm run dev`    | Dev server at http://localhost:5173 (also on the local network) |
| `npm run check`  | Type check, ESLint and Prettier check                           |
| `npm run build`  | Type check, then build `dist/index.html`                        |
| `npm run report` | Build the dated standalone file `dist/spaceship_<date>.html`    |
| `npm run format` | Format everything with Prettier                                 |

## Layout

```
src/        game source (core/ engine and platform, scenes/ scene construction)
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
7. **End of day**: `npm run report` produces the standalone HTML to send as the daily
   report.
