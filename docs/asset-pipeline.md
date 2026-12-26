# Asset pipeline

## Folders

| Folder             | Contents                                                    | In the build |
| ------------------ | ----------------------------------------------------------- | ------------ |
| `art/blender/`     | Blender source files (`.blend`), one per asset or asset set | No           |
| `art/scripts/`     | Python scripts that build or export assets in Blender       | No           |
| `assets/models/`   | Exported `.glb` models                                      | Yes          |
| `assets/textures/` | Textures and environment maps                               | Yes          |
| `assets/audio/`    | Music and sound effects                                     | Yes          |
| `assets/ui/`       | Pictures and icons of the screens                           | Yes          |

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
- Triangle budget (desktop): player ship about 40,000, enemies 5,000 to 15,000, bosses 150,000 to
  500,000 (see [Models for close views](models.md#models-for-close-views)), props 500 to 5,000.
  Spend triangles on the silhouette and on bevels.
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

## Pictures of the missions and the bosses

| File                                  | Size                                                             |
| ------------------------------------- | ---------------------------------------------------------------- |
| `assets/ui/missions/<id>.avif`        | 3200 x 1800, at most 400 KB; one for each mission, and `endless` |
| `assets/ui/missions/thumbs/<id>.avif` | 384 x 216, at most 12 KB; written together with the large one    |
| `assets/ui/bosses/<n>.webp`           | 1200 x 900 with alpha, at most 110 KB                            |

They are rendered in Blender from the models of the game. The picture of a mission fills the screen
of the briefing, so it has to be about as wide as a Retina screen has pixels, or it looks soft
beside the text. Never edit them by hand:

```bash
blender=/Applications/Blender.app/Contents/MacOS/Blender
# Two pictures at full quality
$blender --background --factory-startup --python art/scripts/pictures.py -- 3-4 boss-7
# A quick look at a chapter, in .shots/pictures
$blender --background --factory-startup --python art/scripts/pictures.py -- --chapter 3 --draft
```

`--bosses` and `--all` render more at once, `--out <folder>` writes somewhere else. A mission
takes about a minute on an M5 Pro and a draft 7 seconds. Render in one Blender at a time: at this size
it needs 10 to 12 GB of memory, and two of them share one GPU anyway.

| File in `art/scripts/`                  | Holds                                                                                |
| --------------------------------------- | ------------------------------------------------------------------------------------ |
| `pictures.py`                           | The command line                                                                     |
| `pictures_early.py`, `_late`, `_bosses` | One function for each picture: chapters 1 to 5, 6 to 10 and `endless`, the portraits |
| `picturekit.py`                         | Camera, light, models in the paints of `paints.ts`, rocks, beams, sparks, the finish |
| `skykit.py`                             | Skies, planets, black hole, explosions and clouds, painted by shaders                |
| `growthkit.py`                          | The living things of chapter 4, which have no model                                  |

- The sky comes from the shaders in `src/world/render/glsl` and the colours in
  `src/world/gen/systems.ts`, and the paints from `src/view/materials/paints.ts`. Change those, and the
  pictures show it when they are rendered again. The scripts read these files with simple patterns, so a
  picture that fails after a refactoring needs a look at `skykit.py`.
- **To add a picture**, write a function with `@picture('<id>', fov=..., seed=...)`. Everything is placed
  by where it shows: `pic.at(0.65, 0.5, 40)` is the point at 65 percent of the width and half the height,
  40 m away. A heading of 0 flies into the picture, 90 to the right, 180 towards the eye. The function
  returns the arguments of `Picture.finish`: exposure, bloom, haze. There is no depth of field: beside
  sharp text, a soft background looks like a picture that is too small.
- The text of the briefing covers the left 45 percent and a panel the right 20: put the subject at 55 to 75
  percent of the width, keep the left third calm, and look at the result at 160 x 90 as well. Red beams and
  zones only where the picture shows exactly such an attack.
- The star map draws the bosses as black shapes from their alpha, so nothing in a portrait may glow beyond
  its own surface: no `dot`, `streak` or flames there.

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

| File                              | Holds                                                              |
| --------------------------------- | ------------------------------------------------------------------ |
| `art/audio/effects.py`            | The list of all one-shot sounds, and the recipes of chapter 1      |
| `core_`, `early_`, `late_effects` | Recipes of what came later: every mission, chapters 2-5, 6-10      |
| `art/audio/loops.py`, `music.py`  | Everything that lasts; where each track starts and repeats         |
| `art/audio/studio.py`, `names.py` | The tools: layers, filters, limiter, seams; the folders of sources |
| `art/audio/sources/`              | Originals of the sounds; `fetch.py` downloads those of the music   |

- Build with `art/audio/build.py [name ...]`; its first lines say how to set it up.
- Sounds belong to themes in `src/audio/sounds.ts`. The core is always loaded, the others only in
  the chapters that need them; chapter 10 and the endless mode load all of them.
- `src/audio/SoundDirector.ts` runs one layer per theme (`src/audio/layers/`). A layer listens to
  events, watches the state of the simulation, and may claim an event (a hit, a blast, a beam) so
  that nobody else plays the usual sound for it. Loops are asked for anew in every frame
  (`audio.loop`); one that nobody asks for fades out.
- A new sound needs a recipe, a name in a theme of `sounds.ts` and a place in a layer. The tests
  fail when a recording is missing or never played, when a mission asks for a sound that its
  chapter does not load, or when a loop has the name of a track.
- Rules of the mix: `warning` belongs to red telegraphs alone, and everything outside steps back
  for it. Sounds of the cockpit (`INSTRUMENTS`) are never muffled. What has a place in the world
  is mono and gets a `reach`, the distance at which half of its volume is left. Voices of giants
  need something above 120 Hz, or a laptop plays silence.
- New recordings must be CC0 (read the licence on the page of the author) and go into
  `CREDITS.md`.
- Check the balance with `node scripts/listen.mjs 1-5 --from 60`: it records the real game with
  music and effects as separate channels. `--when "boss.mode === 'coil'"` starts at a moment.
