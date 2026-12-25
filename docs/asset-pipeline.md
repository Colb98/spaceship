# Asset pipeline

## Folders

| Folder             | Contents                                                    | In the build |
| ------------------ | ----------------------------------------------------------- | ------------ |
| `art/blender/`     | Blender source files (`.blend`), one per asset or asset set | No           |
| `art/scripts/`     | Python scripts that build or export assets in Blender       | No           |
| `assets/models/`   | Exported `.glb` models                                      | Yes          |
| `assets/textures/` | Textures and environment maps                               | Yes          |
| `assets/audio/`    | Music and sound effects                                     | Yes          |

`art/` is the editable source. `assets/` holds only what the game loads. Both are committed,
so anyone can re-export a model.

## Modelling

Models are made in Blender (5.2 LTS), by hand or by an AI agent.

- With a Blender MCP server connected, the agent works in the open Blender session.
- Without one, the agent writes a Python script in `art/scripts/` and runs Blender headless:

  ```bash
  blender --background --python art/scripts/build_rusty_barrel.py
  ```

  The script builds (or opens) the model, saves `art/blender/<name>.blend` and exports
  `assets/models/<name>.glb`. Keep the script: it is the reproducible source of the asset.

Whichever way is used, render a preview and look at it from several angles before
exporting. A model is accepted on how it looks in the game, not on the script finishing.

### Model rules

- Ships, stations and bosses follow [models.md](models.md): node names, nose direction, sizes.
- Real-world scale in metres. `+Y` up and `-Z` forward in the exported glTF (the Blender
  exporter's default `+Y Up` setting).
- Origin at the point the game positions the object by: the base centre for props and
  characters.
- Apply scale and rotation before export. No negative scale.
- Clean topology: no loose vertices, no interior faces, consistent normals, bevelled or
  weighted-normal edges where a hard edge would look fake.
- Triangle budget (desktop): player ship about 40,000, enemies 5,000 to 15,000, bosses up to
  80,000, props 500 to 5,000. Spend triangles on the silhouette and on bevels.
- One material per object where possible. PBR metallic-roughness (Principled BSDF) only:
  other shader nodes do not survive the glTF export.
- Name objects, meshes and materials in `snake_case`. Animations are named actions
  (`idle`, `run`, `jump`).

### Export settings (glTF 2.0, `.glb`)

- Format: glTF Binary (`.glb`), selected objects only.
- Apply modifiers: on. `+Y Up`: on.
- Compression: none while the project stays a single HTML file. Draco and Meshopt need a
  separate decoder, which would have to be inlined as well.
- Textures: at most 1024 px for props and 2048 px for hero assets, power-of-two sizes,
  WebP or JPEG for colour, PNG only when alpha is needed.

Everything in `assets/` is inlined into the standalone HTML as base64, which adds about a
third to its size. Keep each file small and delete assets that are no longer used.

## Using an asset in code

```ts
import '@babylonjs/loaders/glTF/2.0';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import barrelUrl from '@assets/models/rusty_barrel.glb?url';

const container = await LoadAssetContainerAsync(barrelUrl, scene, { pluginExtension: '.glb' });
container.addAllToScene();
```

`pluginExtension` is required: in the standalone build the URL is a `data:` URI with no
file extension for Babylon.js to detect. `@babylonjs/loaders` is installed with the first
model (`npm install @babylonjs/loaders`).

The production build packs every model (`src/view/modelPacking.ts`, called from `vite.config.ts`):
about 40 percent of the size, byte for byte the same after loading. Nothing has to be done for a
new model. The dev server loads the plain `.glb` files.

## Commits

An asset commit contains the `.blend`, the script if there is one, and the exported file
together, with type `asset`: `asset(props): add rusty barrel model`.

## Music and sound

All recordings come from CC0 packs; [art/audio/CREDITS.md](../art/audio/CREDITS.md) lists them.
The files in `assets/audio/` are built, never edited by hand:

| File                             | Holds                                                            |
| -------------------------------- | ---------------------------------------------------------------- |
| `art/audio/effects.py`           | One recipe per sound: which recordings, how loud, how shaped     |
| `art/audio/loops.py`, `music.py` | Engine, storm and ambience; where each track starts and repeats  |
| `art/audio/studio.py`            | The tools: layers, filters, limiter, seams of loops              |
| `art/audio/sources/`             | Originals of the sounds; `fetch.py` downloads those of the music |

- Build with `art/audio/build.py [name ...]`; its first lines say how to set it up.
- A new sound needs a recipe, a name in `src/audio/sounds.ts` and a place in `SoundDirector.ts`.
  The tests fail when a recording is missing or never played.
- New recordings must be CC0 (read the licence on the page of the author) and go into
  `CREDITS.md`.
- Check the balance with `node scripts/listen.mjs 1-5 --from 60`: it records the real game with
  music and effects as separate channels.
