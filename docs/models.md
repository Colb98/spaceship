# Model contract

What code expects from every model. Read [asset-pipeline.md](asset-pipeline.md) for the
general workflow.

## Orientation and scale

- 1 unit is 1 metre. Origin at the centre of mass, transforms applied.
- In Blender the nose points to **-Y**, up is **+Z**, and the ship's own right side is **-X**.
  After the glTF export and the Babylon.js loader this becomes nose +Z, up +Y, right +X,
  which is what the simulation uses.

## Node names

Every part that can be damaged or destroyed on its own is a separate mesh object, parented
to one root empty named after the file. Names use `snake_case`.

Player ships: `hull`, `canopy`, `wing_l`, `wing_r`, `engine_l`, `engine_r`, `weapons`.
Enemies and bosses: `hull` for the vital part, and one object per zone, named as in the tables
below. A part must look finished when a neighbour is gone: close the surface under it. Wings may
be torn off; engines carry the wings, so a broken engine stays on the ship.

Empties mark places the code attaches things to. Local -Y (Blender) is the outward direction.

| Empty       | Place                                                                   |
| ----------- | ----------------------------------------------------------------------- |
| `muzzle_*`  | Gun muzzle                                                              |
| `exhaust_*` | Centre of an engine nozzle; its scale is the radius                     |
| `beacon_*`  | Blinking navigation light                                               |
| `dock`      | Where the origin of a docked ship stands; outward is the way in and out |
| `smoke_*`   | Where smoke comes out when the part is damaged                          |
| `light_*`   | Good place for a point light of the game; its scale is the range        |

Every point whose name starts with `exhaust` gets a flame; `_l` or `_r` at the end is its engine.

A part turns about the middle of its bounds, or about the point its script gives with
`Model.pivot`: turrets and weapons turn about the centre of their base.

## How a model is made

Scripts in `art/scripts/` build every model from the shared kit, bake occlusion and write the
`.blend` and the `.glb`:

```bash
/Applications/Blender.app/Contents/MacOS/Blender --background --python art/scripts/<name>.py
```

| Module          | Holds                                                                         |
| --------------- | ----------------------------------------------------------------------------- |
| `shipkit.py`    | Surfaces, armour plates, vents, ports, neon, lettering, normals, bake, export |
| `alienkit.py`   | Sweeps, shells, armour scales, ribs, light seams, eyes, eggs, living nozzles  |
| `fighterkit.py` | Shared by the player's hulls: wing cores, light bars, nozzles, guns, cockpit  |
| `stationkit.py` | Beams, drums, trusses, tank plating, windows, dishes, robot arms              |

- Scripts work in **game space** (x right, y up, z forward); only `Model.finish` converts.
- A body is a dark core (`skin`, `core`) under separate plates. Never leave the core out: holes
  burnt into a plate show what is behind it.
- The exporter writes 16-bit positions and texture coordinates and 8-bit normals
  (`KHR_mesh_quantization`), about 20 bytes per vertex. Models hold no textures.
- UVs are in metres. The node's `extras.uvScale` says how many metres 1 stands for.

`python3 art/scripts/silhouettes.py` draws all enemies in black at one scale, and as they look at
300 m. Every enemy has to be told apart there; add new ones to `FLEET`.

Add a new model to `MODELS` in `src/view/ModelLibrary.ts`, and look at it on `?page=models`.
With `shapes=1` the page also draws the collision volumes of the simulation over the model.

## Vertex colours

`COLOR_0`, four bytes per vertex, linear. `HullMaterial` reads them; nothing else does.

| Channel | Holds                                                                                |
| ------- | ------------------------------------------------------------------------------------ |
| R       | Ambient occlusion, baked with Cycles                                                 |
| G       | Edge wear: 1 on bevels, 0 on faces. On alien surfaces (codes 9, 10, 14) baked light  |
|         | of the glowing parts around them, as a square root (`spill` of `Model.finish`)       |
| B       | Surface code x 16 + tone. The tone (0 to 15) varies the shade from plate to plate    |
| A       | 0 for surfaces. Above 0 the face is a light, this is its strength, B picks the light |

| Code | Surface                        | Code | Surface                               |
| ---- | ------------------------------ | ---- | ------------------------------------- |
| 0    | Bare metal                     | 7    | Decal, light paint                    |
| 1    | Primary paint                  | 8    | Decal, dark paint                     |
| 2    | Secondary paint                | 9    | Alien shell, colour shifts with angle |
| 3    | Machinery, never burnt through | 10   | Alien sinew                           |
| 4    | Accent paint                   | 11   | Lens, solar cell                      |
| 5    | Rubber, black composite        | 12   | Gold foil                             |
| 6    | Heat-tinted nozzle alloy       | 13   | Decal, accent paint                   |
|      |                                | 14   | Alien horn: ribs, claws, teeth        |

Lights: 0 neon strip, 1 engine, 2 lamp and window, 3 signal (flashes), 4 heart (living plasma that
beats; it dies with damage). `setStripGlow` also dims hearts and baked light.

## Texture set

`assets/textures/hull/`, made by `python3 art/scripts/make_hull_textures.py`. All models share it.
Sizes are for a detail scale of 1; stations use 3 (`detailScale` in `src/view/materials/paints.ts`).

| File                    | Pixels | Covers | Channels                                            |
| ----------------------- | ------ | ------ | --------------------------------------------------- |
| `hull_panels_normal`    | 2048   | 8 m    | normal x, normal y, cavity                          |
| `hull_panels_mask`      | 2048   | 8 m    | shade of the panel, grime, roughness                |
| `hull_machinery_normal` | 1024   | 2.6 m  | normal x, normal y, occlusion                       |
| `hull_alien_normal`     | 1024   | 3.3 m  | normal x, normal y, cavity                          |
| `hull_detail`           | 1024   | 1.3 m  | scratches, brushed grain, noise                     |
| `hull_decals`           | 1024   | sheet  | mask; 4 x 8 cells, names in `DECAL_CELLS` (shipkit) |

## Sizes of chapter 1

| File                 | Size (length x span x height, m) | Zones besides `hull`                                                     |
| -------------------- | -------------------------------- | ------------------------------------------------------------------------ |
| `player_interceptor` | 14 x 13 x 3.6                    | see player ships                                                         |
| `alien_drone`        | 5 x 6 x 2                        | none                                                                     |
| `alien_interceptor`  | 13 x 15 x 4                      | `wing_l`, `wing_r`, `engine`                                             |
| `alien_courier`      | 13 x 6 x 6                       | none                                                                     |
| `alien_frigate`      | 130 x 60 x 34                    | `turret_1` to `turret_6`, `engine_l`, `engine_r`, `core`, `core_shutter` |
| `boss_broodmother`   | 420 x 300 x 132                  | `bay_1` to `bay_4`, `laser`, `launcher`, `emitter`, `core`, `door`       |
| `alien_mine`         | 3.4 radius                       | none                                                                     |
| `station_fuel`       | 160 x 160 x 110                  | none                                                                     |
| `station_repair`     | 200 x 180 x 90                   | none                                                                     |
| `prop_buoy`          | 9 tall                           | none                                                                     |
| `pickup_scrap`       | 2                                | `scrap_a`, `scrap_b`, `scrap_c`: three variants, no `hull`; show one     |
| `pickup_core`        | 2.5                              | none                                                                     |
| `projectile_missile` | 2.2                              | none                                                                     |

`core_shutter` is the closed look of the frigate's core: hide it or move it away when the core opens.
`door` closes the Broodmother's tunnel: hide it in the last phase.

Player collision volumes are in `src/gameplay/PlayerShip.ts` (`SHAPES`): the visible wings,
engines and canopy have to sit where those volumes are.

As built (length x span x height, triangles):

| File                 | Size              | Triangles | Attachment points                                                                                                                                                                                      |
| -------------------- | ----------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `player_interceptor` | 14.5 x 13.0 x 3.6 | 50,676    | `muzzle_l/r`, `muzzle_nose`, `muzzle_missile_l/r`, `exhaust_l/r`, `beacon_wing_l/r`, `beacon_fin_l/r`, `beacon_tail`, `smoke_wing_l/r`, `smoke_engine_l/r`, `smoke_hull`                               |
| `alien_drone`        | 4.9 x 5.9 x 2.0   | 5,769     | `muzzle_claw`, `muzzle_eye`, `exhaust_tail`, `smoke_hull`                                                                                                                                              |
| `alien_interceptor`  | 12.5 x 15.1 x 3.9 | 14,855    | `muzzle_lance` (right wing), `muzzle_jaw`, `exhaust_1` to `exhaust_3`, `smoke_hull`, `smoke_engine`, `smoke_wing_l/r`                                                                                  |
| `alien_courier`      | 14.9 x 6.5 x 6.0  | 5,688     | `exhaust_tail`, `smoke_hull`                                                                                                                                                                           |
| `alien_frigate`      | 134 x 66 x 37     | 51,209    | `muzzle_lance`, `muzzle_1_l/r` to `muzzle_6_l/r`, `exhaust_l/r`, `smoke_engine_l/r`, `smoke_turret_1` to `6`, `smoke_core`, `smoke_hull_1/2`                                                           |
| `boss_broodmother`   | 437 x 323 x 192   | 91,667    | `muzzle_laser`, `muzzle_launcher`, `muzzle_emitter`, `bay_exit_1` to `4`, `exhaust_ul/ur/dl/dr`, `tunnel_mouth`, `light_core`, `smoke_bay_1` to `4`, `smoke_core`, `smoke_door`, `smoke_hull_1` to `3` |
| `alien_mine`         | 3.4 radius        | 5,658     | none                                                                                                                                                                                                   |
| `prop_buoy`          | 2.1 x 7.8 x 9.0   | 4,674     | `beacon_top`, `smoke_hull`                                                                                                                                                                             |
| `pickup_scrap`       | 2.2 x 1.5 x 1.4   | 3,494     | none (1,402, 1,164 and 928 for the variants)                                                                                                                                                           |
| `pickup_core`        | 2.1 x 2.1 x 2.6   | 2,287     | none                                                                                                                                                                                                   |
| `projectile_missile` | 2.2 x 0.4 x 0.4   | 798       | `exhaust_tail`                                                                                                                                                                                         |
| `station_fuel`       | 160 x 146 x 109   | 57,818    | `dock`, `beacon_ring_l/r`, `beacon_top`, `beacon_bottom`                                                                                                                                               |
| `station_repair`     | 193 x 179 x 94    | 57,420    | `dock`, `beacon_pad_l/r`, `beacon_side_l/r`, `beacon_top`                                                                                                                                              |

Both docks open towards +Z: ships come in along -Z. The repair dock is a tunnel of four arches,
at least 44 m wide and 38 m high inside, from z = 6 to z = 78. The fuel platform is open above and
on both sides between z = 30 and z = 74, with a pump column at x = 17.5 on each side.

The Broodmother's spires and claws reach beyond her nominal size. Her tunnel is free over 90 x 56 m
with rounded corners, from z = -190 to the heart at z = 30.

## Hulls of the player and enemies of the later chapters

| File                | Size (length x span x height, m) | Zones besides `hull`          | Told apart by                                                   | Paint          |
| ------------------- | -------------------------------- | ----------------------------- | --------------------------------------------------------------- | -------------- |
| `player_gunship`    | 12.9 x 13.5 x 3.7                | see player ships              | Four nozzles in a row under a tail beam, rocket drums, guns     | `player`       |
| `player_vanguard`   | 13.5 x 13.1 x 3.2                | see player ships              | Two humps, flat nozzles, ring emitters, end plates, a ram       | `player`       |
| `alien_phantom`     | 17.5 x 17.9 x 2.3                | `wing_l`, `wing_r`            | A manta: a thin line from the front, sickle wings from above    | `alienPhantom` |
| `alien_bomber`      | 31.3 x 23.1 x 13.7               | `bay`, `engine_l`, `engine_r` | Three circles and a burning belly in a cage of ribs             | `alienHeavy`   |
| `alien_lancer`      | 23.5 x 5.5 x 12.5                | `lens` (with glass)           | A drawn bow, upright, with a gem in front                       | `alienCrystal` |
| `alien_stormcaller` | 22.4 x 7.3 x 9.2                 | `coil`                        | A crowned tower on a low, broad shell                           | `alienStorm`   |
| `alien_minelayer`   | 28.6 x 11.8 x 8.5                | `sac` (with glass)            | A big, clear, green ball behind a small body in a ruff of gills | `alienFlesh`   |
| `alien_leech`       | 5.3 x 3.9 x 4.1                  | none                          | Six hooks around a mouth, a curled tail                         | `alien`        |
| `alien_blinker`     | 17.6 x 9.0 x 4.5                 | none                          | An arrowhead in slices around a cross of light                  | `alienRift`    |
| `alien_ace`         | 17.0 x 16.8 x 5.6                | `wing_l`, `wing_r`, `engine`  | A trident on a crescent, a gold halo around the engine          | `alienAce`     |

| File                | Triangles | Attachment points                                                                                |
| ------------------- | --------- | ------------------------------------------------------------------------------------------------ |
| `player_gunship`    | 51,876    | as `player_interceptor`, but `exhaust_inner_l/r` and `exhaust_outer_l/r`; also `muzzle_long_l/r` |
| `player_vanguard`   | 41,411    | as `player_interceptor`                                                                          |
| `alien_phantom`     | 11,298    | `muzzle_slash`, `exhaust_1/2`, `smoke_hull`, `smoke_wing_l/r`                                    |
| `alien_bomber`      | 15,653    | `muzzle_bay`, `muzzle_tail`, `exhaust_l/r`, `smoke_engine_l/r`, `smoke_bay`, `smoke_hull`        |
| `alien_lancer`      | 8,466     | `muzzle_lens`, `exhaust_tail`, `smoke_lens`, `smoke_hull`                                        |
| `alien_stormcaller` | 14,346    | `muzzle_coil`, `exhaust_1/2`, `smoke_coil`, `smoke_hull`                                         |
| `alien_minelayer`   | 15,279    | `muzzle_sac`, `exhaust_1/2`, `smoke_sac`, `smoke_hull`                                           |
| `alien_leech`       | 3,993     | `muzzle_mouth`, `exhaust_tail`, `smoke_hull`                                                     |
| `alien_blinker`     | 5,704     | `muzzle_nose`, `exhaust_tail`, `smoke_hull`                                                      |
| `alien_ace`         | 15,564    | `muzzle_l/r`, `muzzle_nose`, `exhaust_tail`, `smoke_engine`, `smoke_wing_l/r`, `smoke_hull`      |

- The phantom's lights are embers in its paint. A `setStripGlow` of about 4 lights it up for a
  strike.
- `alienFlesh` uses the engine colour for its rose light organs and the strips for the green ones.
- Both hulls wear every livery of the interceptor. The gunship's long guns, rocket drums and second
  barrels are for show until the simulation fires from them.
- Parts that `EntityViews` tears off (`lens`, `coil`, `sac`, wings) leave a finished socket behind.
