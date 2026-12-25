# Conventions

Rules for everyone working on this repository, people and AI agents alike.

## Commits

### Format

```
<type>(<optional scope>): <summary>

<optional body: why the change was made, what it affects>
```

- `summary`: imperative, lower case first letter, no trailing period, at most 72 characters
  for the whole subject line.
- `scope`: the area touched, lower-case kebab-case (`player`, `ui`, `audio`, `build`).
- A breaking change adds `!` before the colon: `refactor(input)!: replace keyboard map`.

| Type       | Use for                                                       |
| ---------- | ------------------------------------------------------------- |
| `feat`     | A new feature or gameplay behaviour                           |
| `fix`      | A bug fix                                                     |
| `chore`    | Maintenance with no effect on the game (dependencies, config) |
| `docs`     | Documentation only                                            |
| `refactor` | Code restructuring with no behaviour change                   |
| `perf`     | A performance improvement                                     |
| `style`    | Formatting only (whitespace, Prettier)                        |
| `test`     | Adding or fixing tests                                        |
| `build`    | Build system, bundler, report export                          |
| `ci`       | CI configuration                                              |
| `asset`    | Models, textures, audio and their Blender sources             |
| `revert`   | Reverting an earlier commit                                   |

Examples:

```
feat(player): add double jump
fix(camera): stop jitter when the player lands
asset(props): add rusty barrel model
chore: bump babylonjs to 9.41
```

The `commit-msg` hook in `.githooks/` rejects messages that do not match. `npm install`
activates it (`git config core.hooksPath .githooks`).

### One change, one commit

- Each feature, each fix and each other change gets its own commit, made as soon as that
  change works.
- Never put unrelated changes in one commit. A fix found while building a feature is a
  separate `fix` commit.
- A model and the code that first uses it may share a commit when neither is useful alone;
  otherwise the asset goes in its own `asset` commit.
- Every commit must leave the project working: `npm run check` and `npm run build` pass.
- Do not commit `dist/`, `node_modules/` or local settings.

### Branches

- `main` always runs.
- Work that takes more than a few commits goes on `<type>/<short-name>` (`feat/double-jump`)
  and is merged when it is finished.
- Pull before starting, and rebase your own unpushed commits instead of creating merge
  commits for them. Never force-push `main`.

## Code

### Language and tooling

- TypeScript, `strict` mode. No `any`; no `@ts-ignore` (use `@ts-expect-error` with a
  reason when there is no other way).
- ESLint and Prettier decide formatting and style. Run `npm run check` before committing.
- Two-space indentation, single quotes, semicolons, 100-character lines.

### Babylon.js

- Import from module paths so the build tree-shakes:
  `import { Mesh } from '@babylonjs/core/Meshes/mesh';`
  Never `import { Mesh } from '@babylonjs/core';` (ESLint blocks it).
- Some Babylon features register themselves through side-effect imports (for example
  `import '@babylonjs/core/Loading/loadingScreen';` or the glTF loader). When a feature is
  silently missing at run time, look for its side-effect import first.
- Dispose what you create: meshes, materials, textures, observers, event listeners.
  Whoever creates an object owns its disposal.
- No allocation in per-frame code (`onBeforeRenderObservable`, render loop). Reuse
  `Vector3`, `Quaternion` and `Matrix` instances, and prefer the `...ToRef` and
  `...InPlace` methods.
- Movement and timers use delta time (`engine.getDeltaTime()`), never a per-frame constant.
- Target is desktop browsers: WebGL2, 60 FPS at 1080p on a mid-range laptop at the Medium
  quality level, mouse and keyboard first, gamepad supported. Device pixel ratio is capped
  (see `src/core/createEngine.ts`).

### Naming

| Thing                        | Style              | Example                  |
| ---------------------------- | ------------------ | ------------------------ |
| File exporting a class       | `PascalCase.ts`    | `PlayerController.ts`    |
| File exporting functions     | `camelCase.ts`     | `createMainScene.ts`     |
| Folder                       | `kebab-case`       | `src/game-objects/`      |
| Class, type, interface, enum | `PascalCase`       | `EnemyWave`              |
| Function, variable, member   | `camelCase`        | `spawnEnemy`             |
| Constant                     | `UPPER_SNAKE_CASE` | `MAX_DEVICE_PIXEL_RATIO` |
| Asset file                   | `snake_case`       | `rusty_barrel.glb`       |
| Babylon node name            | `camelCase`        | `mainCamera`             |

- No `I` prefix on interfaces. Booleans read as a question (`isGrounded`, `hasShield`).
- Prefer named exports. One main export per file, and the file is named after it.

### Structure

- `src/core/`: engine and platform code that knows nothing about this game.
- `src/contracts/`: types and events shared between areas. Change them only together with
  every user of the type.
- `src/gameplay/` and `src/world/gen/`: pure simulation. They import `@babylonjs/core/Maths/*`
  and nothing else from Babylon.js, never the DOM, `Math.random` or `Date` (ESLint enforces
  this). The whole game rules must run in Node, so tests and the autoplay bot can play a
  mission without a browser.
- `src/view/`, `src/world/render/`, `src/vfx/`, `src/ui/`, `src/audio/`: presentation. They
  read simulation state and listen to events; they never change the simulation.
- `src/scenes/`: scene construction, including the test pages opened with `?page=<name>`.
- New areas get their own folder (`src/gameplay/`, `src/ui/`, `src/audio/`) when the first
  file for them is written. Do not create empty folders ahead of time.
- Import across folders with the `@/` alias, and assets with `@assets/`.
- Tunable gameplay numbers live in named constants or a config module, never as bare
  numbers inside logic.
- Comments explain why, not what. Exported functions and classes get a one-line doc comment.

### Assets in code

- Every runtime asset is imported, so it ends up inside the standalone HTML:
  `import barrelUrl from '@assets/models/rusty_barrel.glb?url';`
- Never load an asset from a hand-written string path or a remote URL. See
  [asset-pipeline.md](asset-pipeline.md).

## Quality bar

This is a finished product, not a prototype.

- No placeholder art, debug primitives, `TODO` shortcuts or `console.log` in `main`.
- A feature is done when it works with mouse and keyboard at 1280x720 and 1920x1080, has
  no console errors or warnings, and holds the frame rate.
- Check the running game before committing, not only the type checker.
