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
| `icekit.py`     | Hewn and melting ice, fangs, blades, crystals; steel mail under rime, cords   |
| `forgekit.py`   | Cracked iron over embers, limbs with cast plates, chimneys, molten metal      |
| `prismkit.py`   | Cut crystal with baked refraction, black glass, natural and jeweller's cuts   |
| `stormkit.py`   | Insulators, windings, thick curved plates, horns, fins with rays              |
| `citadelkit.py` | Black slabs with bronze edges, loopholes of light, storeys of lamps, tanks    |
| `wreckkit.py`   | Torn plates over open frames, patches, sinew, violet light, rings of machines |
| `crownkit.py`   | Round bodies in sectors, golden bars along edges, sunbursts, lines of light   |
| `finekit.py`    | What the bosses have for close views: domed scales, veins, eyes, fittings     |

- Scripts work in **game space** (x right, y up, z forward); only `Model.finish` converts.
- A body is a dark core (`skin`, `core`) under separate plates. Never leave the core out: holes
  burnt into a plate show what is behind it.
- The exporter writes 16-bit positions and texture coordinates and 8-bit normals
  (`KHR_mesh_quantization`), about 20 bytes per vertex. Models hold no textures.
- UVs are in metres. The node's `extras.uvScale` says how many metres 1 stands for.
- `Model.copy(name, source, matrix)` makes a part out of the geometry of another one: turned and moved,
  never mirrored. The file holds that geometry once and the game draws all copies in one call. A copy
  is a part like any other. Code poses it from no rotation, whatever way it is turned at rest.

`python3 art/scripts/silhouettes.py` draws all enemies in black at one scale, and as they look at
300 m. Every enemy has to be told apart there; add new ones to `FLEET`. With `--large` it draws the
large machines and the three crystals of chapter 5 (`LARGE`) at their own scale, with
`--large --scale 0.28 court` Eclipse, her wreck and the crown anchor.

Light can also be painted by hand: put the `isle` of a solid into `Geo.painted`, and its wear is
kept as baked light on alien surfaces (codes 9, 10, 14). Ice owes its glowing edges to that, and
cooling slag the heat in its rims.

Add a new model to `MODELS` in `src/view/ModelLibrary.ts`, and look at it on `?page=models`.
With `shapes=1` the page also draws the collision volumes of the simulation over the model.

## Models for close views

Bosses fill the screen in the game and in the trailer. `Model(name, fine=<metres>)` builds them with
more detail; nothing changes for models without it.

- **Faces follow their shading.** `_refine` in `shipkit.py` divides curved faces until no edge strays
  more than `fine` metres from the curve that its normals describe. A ring of nine sides becomes
  round, its rims too; flat faces and hard edges stay. Choose about 1/2000 of the length of the model:
  0.2 for 420 m, 0.01 for 25 m. Only what is smooth can be bent: neighbours within 52 degrees, so a
  round thing needs at least eight sides in the script.
- **The kits build finer shapes** from the same arguments: scales with a dome and a keel, horns with
  rings of growth, veins of light between lips, eyes with an iris, lenses instead of squares, windows
  in frames. They live in `finekit.py`.
- **Bevels**: one of 45 degrees or less is shaded together with the plate it ends, and the plate swells
  like a pillow. Make bevels of large flat plates steeper.
- **Fittings on machines**: `finekit.dress(geo, surface, a, b, wide, long, high, lift)` puts a hatch, a
  vent, ducts, ribs, a second plate or ports on a large plate. Clusters with calm surfaces between
  them look built; an even scatter looks like noise.
- `finekit.DICE` is a random generator of its own, so that added detail does not move what the script
  placed before.
- The shader repeats the textures at a finer scale on machines with a large `detailScale`, as soon as
  the camera is close enough to see it (`hullFineShare`). It costs nothing at a distance.
- The `.blend` keeps the shape before it is divided; `picturekit.py` takes the divided one from the
  `.glb`.
- Work with `DRAFT=1` in the environment: a coarse bake and no `.blend`, a few seconds for each try.
- Budget: up to 500,000 triangles for the largest boss, 150,000 to 350,000 for the others.

Names of parts, points and pivots stay as they are when a model is reworked, and what is added stays
clear of the zones and of the ways a ship flies. A part without a pivot turns about the middle of its
bounds: give it `model.pivot` at the old middle when new pieces change the bounds.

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

## Light that says where to shoot

A player has to see within two seconds what to shoot at. All large enemies share one language, set
by `src/view/rigs/lure.ts` through `ModelPart.setLure`:

- **Open** (shots count now): every light of the part turns gold, a heart beats, and the outline of
  the part catches the same gold. It needs its own object, named after its zone.
- **Covered** (armour, or something else has to go first): the fire is banked. A heart is nearly
  dark and does not beat; shutters, lids and petals are shut.
- **Everything else** steps back. Lines on the hull that would outshine the parts are dimmed by kind
  in `HULL_GLOW`.

For a new model that means: hearts (code 24), balls of light and glowing eggs belong to zones and
never to `hull`. Light around a socket belongs to the part in it, so that it goes out with the part.
Small windows, seams and pores are fine. Gold is for weak spots, red for warnings, violet and pink
for the aliens themselves. Whoever paints a machine in gold light has to dim its hull.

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
| `boss_broodmother`   | 477 x 323 x 192   | 494,804   | `muzzle_laser`, `muzzle_launcher`, `muzzle_emitter`, `bay_exit_1` to `4`, `exhaust_ul/ur/dl/dr`, `tunnel_mouth`, `light_core`, `smoke_bay_1` to `4`, `smoke_core`, `smoke_door`, `smoke_hull_1` to `3` |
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

## Chapter 2, Cryo Veil

Positions are the centres of the collision shapes in game space (x right, y up, z forward), in
metres. A shape given as `a -> b, r` is a capsule. The visible part has to sit where its shape is.

| File                  | Size (length x span x height, m) | Zones besides `hull`                                                             |
| --------------------- | -------------------------------- | -------------------------------------------------------------------------------- |
| `alien_phantom`       | 15 x 18 x 4                      | `wing_l` (-2, 0, 0) -> (-8, 0, -4), r 1.1; `wing_r` mirrored                     |
| `alien_watcher`       | 22 x 10 x 8                      | `lens` (0, -1, 9), r 3                                                           |
| `alien_jammer`        | 76 x 90 x 88                     | `dish_1` (0, 22, 38), `dish_2` (33, 22, -19), `dish_3` (-33, 22, -19), all r 11; |
|                       |                                  | `core` (0, -34, 0), r 10                                                         |
| `boss_leviathan`      | 66 x 36 x 36                     | `core` (0, -3, 25), r 13                                                         |
| `boss_leviathan_body` | 42 x 31 x 31                     | `joint` (0, 0, 0), r 15.5                                                        |
| `boss_leviathan_tail` | 42 x 16 x 26                     | none                                                                             |
| `ice_chunk`           | 18 across                        | none                                                                             |
| `ice_clamp`           | 2 across, scaled by its radius   | none                                                                             |
| `ship_freighter`      | 96 x 36 x 26                     | see below                                                                        |
| `prop_sensor`         | 12 x 12 x 16                     | none                                                                             |

- **`alien_phantom`**: a knife rather than a ship: a flat black body, two swept wings, one long
  slit of light along the belly that opens for the strike. It is seen for three seconds at a
  time, so the outline has to be unmistakable.
- **`alien_watcher`**: a slow lantern fish: a bulbous body with a stubby tail and one huge lens
  under its chin. The searchlight (cone of 1000 m, half angle 0.2) starts at `muzzle_beam`; it is
  white, and turns amber while the watcher grows suspicious (`Watcher.suspicion`).
- **`alien_jammer`**: a mast, hull (0, -26, 0) -> (0, 34, 0), r 8, with three thin arms at a height
  of 22 m, a slowly turning dish at the end of each, and the core hanging in a cage below. The
  core glows only when all three dishes are gone. False images use the same model, flickering and
  half transparent.
- **`boss_leviathan`**: the armoured skull of a machine serpent, hull (0, 0, -24) -> (0, 2, 0),
  r 16. The upper jaw reaches over the maw as two beams (±8, 13, 10) -> (±6, 12, 36), r 5; the
  lower jaw is split and folds away to the sides, so the core in the throat is visible from the
  front, from both sides and from below. Curved plates under melting ice, a slit eye on each side,
  cold light from between the jaws. The mouth opens while `mode` is `breathe` and while it is stunned.
- **`boss_leviathan_body`**: one link, used twelve times (and as the neck): a barrel of ribs under
  three rows of spines, hull (0, 0, -29) -> (0, 0, -9), r 11. **The origin is the joint in front**,
  not the middle: links hang 40 m apart, and the rear end of each reaches into the joint of the
  next. `joint` is a bright ring under iris plates; on plain links the simulation has no such
  zone, there the object shows a dark, closed collar. About 620 m from the nose to the tail in one
  piece.
- **`boss_leviathan_tail`**: a tapering link, hull (0, 0, -33) -> (0, 0, -9), r 7, that ends in a
  vertical blade to slap the ice with. The origin is in front here too.
- **`ship_freighter`**: friendly, honest and worn: a spine (0, 0, -30) -> (0, 0, 36), r 7, a bridge
  with lit windows at (0, 7, 34), three containers across it, `cargo_1` to `cargo_3` at z 16, -2
  and -20, each 30 x 20 x 16 m around y -2, and two engines `engine_l`, `engine_r`
  (±12, 2, -44) -> (±12, 2, -32), r 6. Containers and engines burst one by one, so the spine has
  to look finished without them. Exhausts `exhaust_l/r`, beacons on the bridge and the stern.
- **`ice_clamp`**: a claw of ice of radius 1 that is scaled to 14 to 17 m and grows out of the hull
  (`IceClamp.growth`). Clearer and bluer than the drifting ice, to be told apart from it.

## Chapter 3, Ember Forge

| File               | Size (length x span x height, m) | Zones besides `hull`                                                                |
| ------------------ | -------------------------------- | ----------------------------------------------------------------------------------- |
| `alien_bomber`     | 31 x 22 x 13                     | `bay` (0, -4.4, 2), r 3.2; `engine_l`, `engine_r` (±8, 0, -9) -> (±8, 0, -2), r 2.6 |
| `alien_smelter`    | 152 x 152 x 121                  | `furnace` (0, -34, 0), r 15; `cooler_1` (62, 8, 0), `cooler_2` (0, 8, 62),          |
|                    |                                  | `cooler_3` (-62, 8, 0), `cooler_4` (0, 8, -62), all r 14                            |
| `alien_sunshade`   | 6 x 340 x 340                    | `strut_1` (90, 90, -16), `strut_2` (-90, 90, -16), `strut_3` (-90, -90, -16),       |
|                    |                                  | `strut_4` (90, -90, -16), all r 13                                                  |
| `boss_forge_titan` | 145 x 274 x 350                  | see below                                                                           |
| `forge_core`       | 17 across                        | none                                                                                |
| `slag_ball`        | 14 across                        | none                                                                                |
| `prop_escape_pod`  | 9 x 6 x 6                        | none                                                                                |

- **`alien_bomber`**: a heavy beetle with a hanging belly: the torpedo `bay` bulges out below, two
  drum engines sit close to the body, a tail gun looks back over them. Slow, thick, riveted.
- **`alien_smelter`**: a drum, hull (0, -10, 0) -> (0, 46, 0), r 26, with a chimney (`muzzle_slag`
  at (0, 60, 0)) and the furnace hanging open from its belly. Four radiators of thin fins stand
  out on booms at a height of 8 m. They glow dull red in a storm; without them the drum itself
  turns from red to white.
- **`alien_sunshade`**: a square sail of patched metal foil, the nose (+Z) towards the sun, with
  four braced masts on the dark side that hold it open. Glaring in front, almost black behind.
- **`boss_forge_titan`**: a walking war factory. Feet at y -175, chimney tops at y 175. Machinery
  is dark iron, everything that is hot glows from inside, and smoke hangs around the shoulders.
  - Torso box (0, 30, -4), 104 x 112 x 52; hips (0, -42, 0), 72 x 40 x 52; head (0, 104, 8),
    40 x 36 x 40; legs with a knee, (±33, -58, 0) -> (±45, -104, 9), r 15, and on to
    (±53, -160, 6), r 18; arms with an elbow, (±72, 57, 4) -> (±101, 20, 22) and on to the
    wrists (109, -3, 50) and (-109, 6, 48), r 13; chimneys (±28, 84, -24) -> (±28, 166, -30), r 9.
  - `plate_1` (-28, 40, 40) and `plate_2` (28, 40, 40), chest, 50 x 64 x 14; `plate_3`
    (-76, 78, 4) and `plate_4` (76, 78, 4), shoulders, 40 x 30 x 56. Each plate has to be able to
    glow on its own, from dull red to nearly white, and to leave a torn frame when it is gone.
  - `furnace` (0, 34, 34), r 20, behind the chest plates: a round grate over white fire. Its
    shutters open while the titan vents.
  - `hammer` (112, -18, 74), r 25, right hand: a coil of magnets around a blunt head, blue
    lightning when it pulls. `ladle` (-112, -14, 72), r 23, left hand: a bucket of molten metal.
  - It strides on magnetic claws from rock to rock; `ForgeTitan.stride` drives the legs, one step
    per unit. Empties: `muzzle_head` (0, 108, 32), `mouth_l/r` (±20, 8, 62) for the cores.
- **`forge_core`**: a cracked iron ball with white light in the cracks, spinning, that beats faster
  towards the end of its fuse.
- **`prop_escape_pod`**: a fat white capsule with orange bands, a round window with light in it and
  a blinking beacon that can be seen from two kilometres away.

## Chapter 4, Verdant Maw

Nearly everything in this chapter grows, swims or strikes, and a rigid model cannot do that. It is
drawn from curves by code (`src/game/LivingViews.ts` with `LimbView`, `OrganView` and
`SporeCloudView`) in the skin of the living tunnel. **These kinds need no model.** The table gives
the volumes of the simulation for whoever wants to add details to them. Two colours have a
meaning: what glows amber is worth a shot, what glows green is harmless.

| Kind (no file needed) | Size (length x span x height, m) | Zones                                                                                                          |
| --------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `alien_spore_nest`    | 140 x 140 x 140, petals open     | `heart` ball r 19 at (0, 6, 0), open while `openness` rises; hull ball r 24 at (0, -16, 0), root down to y -62 |
| `grazer`              | 330 x 216 x 90, young ones half  | none; body r 36 along z from -165 to 122, fins at x ±62                                                        |
| `spore_blister`       | 7 to 28 across                   | none; stands on a hull along its own y, `radius` grows until it bursts                                         |
| `nerve_knot`          | 17 across                        | none; stands on the wall along its own y, `bareness` 0 to 1                                                    |
| `boss_mycelion`       | 460 x 340 x 340, arms to 640     | `heart` ball r 24 in the middle; `node_1` to `node_6` balls r 16 on the skin; `door`: the slime in the throat  |

- `alien_spore_nest`: seven thick petals closed over an amber heart, like a lotus bud on a root,
  inside a cloud of its own. When the cloud is blown away the petals fall back and show the heart.
- `grazer`: a whale of the gas: long body, two broad fins that beat slowly, a fluke, whiskers at the
  mouth and a crest of soft fins. Rows of small green lights along the flanks, a green eye on each
  side. It has to look like somebody one does not want to hurt.
- `boss_mycelion`: a hollow bulb with an open mouth towards -Z (`generateStomach`). Fourteen feelers
  around the lips bend inwards while it breathes in. Beside each amber node grows a tentacle, limp
  when the node is dead. The heart hangs from the roof of the stomach.
- The spore mines are `alien_mine`. A variant with a stalk and a green shimmer would suit them.

### Mycelion

The body of the boss breathes, so `LivingTunnelView` draws it from `src/world/gen/places/stomach.ts` and
`LimbView` its arms. What is solid on him is the model `mycelion_crown`: hooks and teeth around the
maw, a ruff of gills, claws that hold the nodes, thorns, shelves, roots. Its origin is the middle of
the stomach and the maw looks towards -Z. The script repeats the profile of the stomach: change both.
`LivingViews` puts it in place, lets it breathe light and burns it as the heart loses strength.

## Chapter 5, Prism Expanse

Zones are given as name, shape and place in game space (x right, y up, z forward, metres).
Everything here is grown, not built: clear violet crystal with sharp facets over a dark core,
light that travels inside it, and next to no metal.

| File                  | Size (length x span x height, m) | Zones besides `hull`                                                                                                                              |
| --------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `alien_lancer`        | 25 x 8 x 6                       | `lens` ball r 2.2 at (0, 0, 10.5); hull capsule r 2.4 from z -8 to 7                                                                              |
| `alien_hauler`        | 100 x 42 x 34                    | `pod_1` to `pod_3` balls r 10.5 at (0, 11, 24), (0, 11, 1), (0, 11, -22); `engine_l`, `engine_r` capsules r 6 at x -14 and 14, z -44 to -26       |
| `alien_burning_glass` | 76 x 76 x 164                    | none; hull ball r 38 in the middle, needle r 12 from y -70 to 70                                                                                  |
| `prism_warden_mirror` | 8 x 56 x 56                      | none; plate, faces along z                                                                                                                        |
| `boss_prism_warden`   | 244 x 244 x 278                  | `core` ball r 32 in the middle; `door` ball r 58 around it; `prism_1` to `prism_4` balls r 24 at (98, 0, 0), (0, 0, 98), (-98, 0, 0), (0, 0, -98) |
| `station_lighthouse`  | 118 x 92 x 146                   | none; empty `lens` at (0, 0, 78): the light leaves here along z                                                                                   |
| `prism_mirror`        | 7 x 62 x 62                      | none; plate, faces along z, turns about y                                                                                                         |
| `prism_echo`          | 96 across                        | none                                                                                                                                              |
| `prism_resonant`      | 42 across                        | none                                                                                                                                              |
| `prism_wall`          | 40 x 220 x 220                   | none                                                                                                                                              |
| `prop_probe`          | 14 x 18 x 12                     | none; human probe, badly damaged                                                                                                                  |

- `alien_lancer`: a needle of black shell with one long crystal through it that ends in the
  `lens`. The lens gathers light for as long as its red line stands; without the lens the ship is
  a harmless husk. Fine vanes along the hull open while it aims.
- `alien_hauler`: a heavy, slow beast of burden. A flat armoured belly, two short engines, and
  three cut crystals under tension that ride on its back in claws of shell. The `pod_*` glow
  brighter when they are damaged, and the hull below them has to look finished once they burst.
- `alien_burning_glass`: a great round lens in a thin ring of shell, held by a needle above and
  below like an eye on an axis. It is a tool for burning, and the only thing in it that moves is
  the light.
- `prism_warden_mirror`: a six-sided plate with a rim of dark shell, polished on both sides. It
  lights up from the rim inwards while a beam bends on it (`WardenMirror.lit`).
- `boss_prism_warden`: a cut gem as large as a cathedral, with a spire above and one below (hull
  capsules r 17, y 60 to 122 and -60 to -122). Around its waist float four `prism_*` on thin arms.
  The `door` is a round shell of six petals that fold back when `openness` rises, and show the
  `core`: a warm, uneven, living heart in all that cold geometry. It turns about y all the time,
  so it has to read from every side, and its silhouette must not be symmetrical between left and
  right turns: a sweep in the facets, like the blades of a turbine, shows which way it spins.
- `station_lighthouse`: a human lamp from the first settlers: a tall lattice mast, solar wings, a
  drum with a Fresnel lens three storeys high. Worn, patched and still burning.
- `prism_mirror`, `prism_echo`, `prism_resonant`: three crystals that must never be mistaken for
  each other. The mirror is a flat silver plate in a human gimbal, with notches on its ring. The
  echo crystal is round and shows small cube corners all over, like the reflector of a bicycle,
  white and bright. The resonant one is a jagged star, amber, that trembles.
- `prism_wall`: slabs of crystal grown into each other, opaque, a dead end of light.

## Chapter 6, Iron Graveyard

Human things that have been dead for a hundred years: bleached fleet paint, rust at the edges,
torn plates, dark windows. Only what still has power carries a light. The aliens here wear pieces
of them. `GraveyardViews` draws a halo around the lamps of the smallest props, which are thinner
than a pixel where the player starts to look for them.

| File              | Size (length x span x height, m) | Zones besides `hull`                                                                                                                                                                                                      |
| ----------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `boss_revenant`   | 30 x 34 x 13                     | `wing_l`, `wing_r` (±4, 0, -2) -> (±15, 1.5, -7), r 2.2; `engine` (0, 1, -14) -> (0, 1, -10), r 3.4; `claw` (0, -4.5, 2) -> (0, -5, 9), r 2.6; hull (0, 0, -9) -> (0, 0, 12), r 3.4                                       |
| `alien_husk`      | 15 x 15 x 5                      | none; hull (0, 0, -5) -> (0, 0, 6), r 2.4, wings (-6, 0, -2) -> (6, 0, -2), r 1.4                                                                                                                                         |
| `revenant_decoy`  | 8 across                         | none                                                                                                                                                                                                                      |
| `alien_scavenger` | 20 x 14 x 8                      | `engine` ball r 2.6 at (0, 0.5, -7); hull (0, 0, -4) -> (0, 0, 6), r 2.8                                                                                                                                                  |
| `prop_scrap_heap` | 37 x 31 x 12                     | none; hull (0, 0, -13) -> (0, 0, 12), r 6, wings (-12, 1, -3) -> (12, -1, -3), r 3.5                                                                                                                                      |
| `prop_black_box`  | 8 across                         | none                                                                                                                                                                                                                      |
| `prop_clamp`      | 10 to 13 across                  | none                                                                                                                                                                                                                      |
| `prop_recorder`   | 6 across                         | none                                                                                                                                                                                                                      |
| `prop_fuel_cell`  | 14 long, 7 across                | none                                                                                                                                                                                                                      |
| `prop_reactor`    | 32 across                        | none                                                                                                                                                                                                                      |
| `prop_jump_gate`  | 12 x 162 x 162                   | none; ring with a middle line of r 75, thickness r 6, faces along z                                                                                                                                                       |
| `prop_turbine`    | 12 x 136 x 136                   | none; ring with a middle line of r 62, thickness r 6, faces along z; a part `wheel` that turns about z by `Turbine.angle`, no solid blades in the simulation: keep them at the rim, the way through the middle stays free |
| `prop_collector`  | 14 x 52 x 78                     | none; mast r 5 from y -34 to 34, panel 48 x 52 at z 5 that faces the star (+Z); vanes spread with `openness`, cells light up with `charge`                                                                                |
| `prop_sentry`     | 28 x 18 x 36                     | none; gun turns with the whole entity, muzzle at (0, 0, 14), foot down to y -24                                                                                                                                           |

- `boss_revenant`: once the finest interceptor of the human fleet, now mended a hundred times with
  whatever lay around: one wing of another ship, alien sinew where cables used to be, a cracked
  canopy with a violet light behind it. Two long blades in front of the wings for the slash, and
  under the nose a claw that holds pieces of wrecks. The four zones must read as separate things,
  and leave torn sockets. He should look tired and dangerous, never like a monster.
- `alien_husk`: a human fighter without pilot or glass, held together by the same violet light.
  Clearly dead, clearly flying. `prop_scrap_heap` is the same wreck lying still, larger, with more
  hull plates around it: the player has to see at once that one becomes the other.
- `revenant_decoy`: a bent emitter in a cage that throws his picture; a small thing with a big glow.
- `alien_scavenger`: a magpie: a narrow body, a big engine, two folding claws in front that open to
  1.5 times the size of the black box, and a belly full of glittering loot.
- `prop_black_box`: orange once, a steel ball in a cage with an eye bolt and an amber lamp.
  `prop_clamp`: a docking clamp bent shut, also used as wreckage wedged into the collectors.
- `prop_recorder`: a wall box with a small screen, amber lamp. `prop_fuel_cell`: a tank in a frame
  with a cyan level gauge. `prop_reactor`: a ribbed ball with a cracked shield, amber inside; it
  burns white when `isBurning`.
- The Kestrel uses `station_repair`. Its strips go up with `AbandonedStation.power` (0 to 3).

## Chapter 6 as built

Sizes are length x span x height in metres, with cables and aerials. Together 6.5 MiB.

| File              | Size            | Triangles | KB     | Paint          | Script              |
| ----------------- | --------------- | --------- | ------ | -------------- | ------------------- |
| `boss_revenant`   | 36 x 32 x 14    | 348,517   | 10,852 | `revenant`     | `boss_revenant.py`  |
| `revenant_decoy`  | 32 x 31 x 13    | 22,832    | 575    | `revenant`     | `boss_revenant.py`  |
| `alien_husk`      | 18 x 15 x 5.1   | 13,885    | 501    | `revenant`     | `grave_wrecks.py`   |
| `prop_scrap_heap` | 35 x 28 x 15    | 15,642    | 555    | `revenant`     | `grave_wrecks.py`   |
| `alien_scavenger` | 21 x 11 x 5.9   | 13,247    | 425    | `scavenger`    | `grave_wrecks.py`   |
| `prop_black_box`  | 7.4 x 7.8 x 11  | 5,445     | 173    | `fleetSmall`   | `grave_props.py`    |
| `prop_clamp`      | 10 x 8.8 x 4.1  | 3,096     | 103    | `fleetSmall`   | `grave_props.py`    |
| `prop_recorder`   | 3.6 x 6.7 x 7.5 | 2,200     | 81     | `fleetSmall`   | `grave_props.py`    |
| `prop_fuel_cell`  | 14 x 6.9 x 7    | 6,663     | 219    | `fleetSmall`   | `grave_props.py`    |
| `prop_reactor`    | 29 x 29 x 43    | 12,581    | 375    | `fleetReactor` | `grave_props.py`    |
| `prop_jump_gate`  | 14 x 167 x 172  | 24,988    | 891    | `fleetMachine` | `grave_machines.py` |
| `prop_turbine`    | 14 x 149 x 151  | 24,328    | 846    | `fleetMachine` | `grave_machines.py` |
| `prop_collector`  | 14 x 48 x 90    | 15,971    | 596    | `fleetMachine` | `grave_machines.py` |
| `prop_sentry`     | 25 x 18 x 42    | 7,951     | 270    | `fleetMachine` | `grave_machines.py` |

- **How a wreck is made.** `wreckkit.armour` lays plates over a dark core, as everywhere. Where its
  `pick` gives nothing, frames and stringers stand open; `tear` rips an edge of a plate, `curl` bends
  it up. `bed` puts the violet light behind open frames.
- The Revenant is asymmetric on purpose. His right half is his own: white, slim, gold line, number 01,
  a scythe in front of the wing. The left wing comes from a rescue boat (rust red, 05, a cleaver sawn
  from a bulkhead), the engine from a freighter, the claw from a salvage tug. Sinew holds them.
- `alien_husk` and `prop_scrap_heap` are the same fighter (`FIGHTER` in `grave_wrecks.py`). In the
  heap its pieces are thrown apart at 1.85 times the size, between three plates of a larger ship.
- Violet strips are the light that wears the dead. Machines have all of their light on the strips and
  no lamps, so that `setStripGlow(0)` leaves them completely dark.
- `prop_clamp` is modelled for a `boundingRadius` of 7 and scaled by the game. +Z is what it bites.
- Give plates between two ribs inner vertices (`da`): occlusion is baked per vertex, and without
  them the whole plate takes the shade of its corners.

| File              | Attachment points                                                                                          |
| ----------------- | ---------------------------------------------------------------------------------------------------------- |
| `boss_revenant`   | `muzzle_l/r`, `muzzle_nose`, `exhaust_tail`, `light_soul`, `smoke_wing_l/r`, `smoke_engine`, `smoke_claw`, |
|                   | `smoke_hull`                                                                                               |
| `revenant_decoy`  | `light_lens`                                                                                               |
| `alien_husk`      | `muzzle_nose`, `exhaust_tail`, `smoke_hull`                                                                |
| `prop_scrap_heap` | `light_soul`, `smoke_hull`                                                                                 |
| `alien_scavenger` | `muzzle_nose`, `exhaust_tail`, `hook` (cable to the loot), `smoke_engine`, `smoke_hull`                    |
| `prop_black_box`  | `eye` (cable), `beacon_lamp`, `smoke_hull`                                                                 |
| `prop_clamp`      | `smoke_hull`                                                                                               |
| `prop_recorder`   | `beacon_lamp`, `light_screen`, `smoke_hull`                                                                |
| `prop_fuel_cell`  | `light_gauge`, `smoke_hull`                                                                                |
| `prop_reactor`    | `light_core`, `smoke_core`, `smoke_hull`                                                                   |
| `prop_jump_gate`  | `light_gate`, `beacon_top`, `smoke_hull`                                                                   |
| `prop_turbine`    | `light_hub`, `smoke_hull`                                                                                  |
| `prop_collector`  | `light_panel`, `beacon_top`, `smoke_hull`                                                                  |
| `prop_sentry`     | `muzzle_gun`, `light_eye`, `smoke_hull`                                                                    |

### Parts that code moves in chapter 6

As in the tables below: radians, about the pivot of the part. "Glow" is `setStripGlow` unless it says
engine. All of it is in `src/view/rigs/graveyard.ts`.

| Model             | Part                            | Movement or light                                                                 | Driven by                             |
| ----------------- | ------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------- |
| `boss_revenant`   | `wing_l/r`, `engine`, `claw`    | Tear off when broken; torn spars and the light behind them stay                   | part state                            |
|                   | `patch_*` of these four         | Scrap and lashings over a part that has been lost before. Hidden at first         | part state, remembered by the view    |
|                   | `claw`, `patch_claw`            | Reach: pitch 0.34 with jerks while he mends                                       | `mood`                                |
|                   | `claw_jaw`                      | Lower finger, hangs on `claw` (the code moves it along). Open: pitch 0.7          | `mood`                                |
|                   | `wing_l/r`                      | Glow of the blades 1, rising to 5 while the corridor stands                       | `mood` is `slash`                     |
|                   | `canopy`                        | Damage 0.42 from the start: cracked glass                                         | condition of the hull                 |
|                   | `soul`                          | The pilot of light. The only glow left while he is dead                           | `mood`                                |
|                   | all                             | Dead: glow 0, rolls, `setCloak` to 0.96 after 3.3 s. Back: cloak 0.9 to 0, glow 5 | `isGone`                              |
| `revenant_decoy`  | `ghost`                         | His outline in lines of light: grows from the lens, flickers with `setCloak`      | age                                   |
|                   | `lens`                          | Turns about y                                                                     | time                                  |
| `alien_husk`      | `nose`, `tail`, `wing_r`,       | Float a few centimetres off their place, more with damage; gather from 9 m away   | age, condition of the hull            |
|                   | `tip_l`                         | when it gets up                                                                   |                                       |
|                   | `soul`                          | Light in the breaks                                                               | time                                  |
| `prop_scrap_heap` | `soul`                          | Ember: glow 0.45. 1.6 when he is on his way, up to 5 while he takes parts         | `Revenant.goal`, `mood`               |
| `alien_scavenger` | `claw_r`, `claw_l`              | Ready: yaw 0.62 (`claw_l` -0.62)                                                  | a free box within 170 m               |
| `prop_black_box`  | root                            | +Y looks up the cable                                                             | `carrier`                             |
| `prop_clamp`      | `jaw_r`, `jaw_l`                | Give way: yaw 0.75, `jaw_l` -0.53                                                 | condition of the hull                 |
|                   | `tether`                        | Strut of 17 m to the black box. Hide it everywhere else                           | a held `BlackBox` nearby              |
| `prop_fuel_cell`  | `gauge`                         | Glow 0.75 to 1.45                                                                 | time                                  |
| `prop_reactor`    | `shell_1` to `shell_5`          | Petals. Open: 0.5 to 0.9 about the axis (z, 0, -x) of the position of their node  | `burnLeft`                            |
|                   | `core`                          | Embers: glow 0.5, burning 4                                                       | `isBurning`                           |
|                   | `flare`                         | White fire, engine glow 1.3 to 2.5, grows by a half. Hide it while cold           | `burnLeft`                            |
| `prop_jump_gate`  | `vane_1` to `vane_8`            | Arms, folded in the file. Open: 1.75 about the axis (-y, x, 0) of their position  | distance, fuel and seconds, as in 6-3 |
|                   | `arc_1` to `arc_6`              | Light around the inside: one runs round while it waits, all fill up in turn       | the same                              |
| `prop_turbine`    | `wheel`                         | Roll by `Turbine.angle`; lamps at the tips of its blades: glow 0.1 to 1.25        | `angle`, `spin`                       |
|                   | `stator`                        | Lamps of the housing: glow 0 to 1.1                                               | `spin`                                |
| `prop_collector`  | `vane_l1` to `l4`, `r1` to `r4` | Leaves, open in the file. Folded: yaw 1.28 (`r` -1.28), 0.72 next to wreckage     | `openness`                            |
|                   |                                 | Cells: glow 0 to 0.9, leaf after leaf                                             | `charge`                              |
|                   | `charge`                        | Column of lamps on the mast: glow 0 to 1.2                                        | `charge`                              |
| `prop_sentry`     | `barrels`                       | Spin about z: 1.2 rad/s when awake, 24 while firing                               | `isActive`, its shots                 |
|                   | `lights`                        | Glow 0 or 1, stutters for the first second                                        | `isActive`                            |

- The strips of the Revenant, the husks and the scavenger grow brighter with the distance to the
  player (`carry`): up to 3.4 times at 480 m, where their lines are thinner than a pixel.
- `SEVERED` in `EntityViews` takes `kind/part` for a part that only one kind of entity loses.

## Chapter 7, Tempest Crown

Blackened metal and copper, coils and insulators, and light only where a charge sits.

| File                  | Size (length x span x height, m) | Zones besides `hull`                                                                                                                                                    |
| --------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `alien_stormcaller`   | 19 x 12 x 10                     | `coil` ball r 2.6 at (0, 4.6, -2); hull capsule r 2.6 from z -7 to 7                                                                                                    |
| `alien_lightning_rod` | 48 x 48 x 200                    | `collar` ball r 24 at (0, 22, 0); mast r 15 from y -99 to 1, spike r 5 from y 49 to 101                                                                                 |
| `boss_tempest_gale`   | 180 x 76 x 60                    | `horn` ball r 12 at (0, 5, 80); `coil` ball r 14 at (0, 25, -12); `engine_l`, `engine_r` capsules r 8 at x -23 and 23, z -80 to -52; hull capsule r 15 from z -58 to 62 |
| `boss_tempest_surge`  | 180 x 76 x 60                    | the same places as `boss_tempest_gale`                                                                                                                                  |
| `gas_collector`       | 44 x 124 x 130                   | none; mast r 11 from y -51 to 77, tank r 26 at y 18, scoops 124 wide at y -46                                                                                           |
| `prop_storm_gate`     | 6 x 126 x 126                    | none; ring with a middle line of r 60, faces along z                                                                                                                    |
| `prop_relay`          | 34 across                        | none                                                                                                                                                                    |

- `alien_stormcaller`: a manta of dark shell with a copper `coil` standing on its back like a dorsal
  fin. Two of them belong together, so left and right pieces of the pattern should meet when they
  fly side by side. The coil sparks before an arc.
- `alien_lightning_rod`: a tower that hangs in the storm without a base. A ribbed mast below, a
  bare spike above, and between them the `collar`: a drum of overlapping plates. It opens like an
  iris when `openness` rises, and shows a white-hot coil.
- `boss_tempest_gale` and `boss_tempest_surge`: twins, but mirror images, and never the same
  colour of light. Long and slender like a catfish: a blunt bow with the `horn` that stretches the
  arc, short wings, the `coil` in a hump on the back, two engines under the tail. Gale is copper
  and sweeps its fins back; Surge is black silver and sweeps them forward. Whoever holds the
  shield glows along the seams; a fallen one (`isDown`) goes completely dark.
- `gas_collector`: a human skimmer like a ship's mast with a spherical tank in its middle and two
  long scoops below that trail in the gas. Lamps on the tank climb from bottom to top as it fills.
- `prop_storm_gate`: a course ring with ten segments, a lamp in each. The lamps are blue ahead of
  the ship, and white once `isPassed`.
- `prop_relay`: a drum with a folded dish that unfolds when it is lit.

## Chapters 8 and 9: contract for the models to come

Positions are in game space (x right, y up, z forward), metres, as in the collision shapes. A zone
name is the name of its object. `emplacement` means: the origin is the foot, +Y points away from
the ground it stands on.

| File               | Size (length x span x height, m) | Zones besides `hull`                                                               |
| ------------------ | -------------------------------- | ---------------------------------------------------------------------------------- |
| `alien_anchor`     | 40 x 40 x 60, emplacement        | `core`                                                                             |
| `boss_riftweaver`  | 118 x 210 x 210                  | `loom`, `leg_1` to `leg_6`                                                         |
| `alien_turret`     | 16 x 14 x 18, emplacement        | none                                                                               |
| `alien_siege_gun`  | 65 x 22 x 32, emplacement        | `breech`                                                                           |
| `alien_projector`  | 16 x 16 x 32, emplacement        | none                                                                               |
| `alien_radar`      | 24 x 24 x 39, emplacement        | none                                                                               |
| `alien_plate`      | 260 x 260 x 48                   | none                                                                               |
| `ally_lander`      | 92 x 60 x 26                     | none                                                                               |
| `alien_cruiser`    | 264 x 130 x 80                   | `projector_1` to `4`, `battery_1` to `6`, `engine_l`, `engine_r`, `hangar`, `core` |
| `boss_bastion`     | 900 x 370 x 234                  | `reactor_1` to `3`, `cannon`                                                       |
| `boulder` (a rock) | radius 12 to 17                  | none; one of the rock shapes of the system, scaled to `boundingRadius`             |

### Zones

| Zone                          | Volume                                                                                                                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Anchor `core`                 | Ball of radius 9 at (0, 14, 0)                                                                                                                                                              |
| Anchor claws (`hull`)         | Stem of radius 7 from y -28 to -6; three arms from radius 9 at y -6 to radius 17 at y 16                                                                                                    |
| Riftweaver `loom`             | Ball of radius 15 at (0, 0, -52), at her back                                                                                                                                               |
| Riftweaver body               | Capsule of radius 24 from z -26 to 26; face shield 60 x 52 x 14 at z 44; eyes at (±14, 6, 53)                                                                                               |
| Riftweaver `leg_1` to `leg_6` | At 30, 90, 150, 210, 270, 330 degrees from above, clockwise seen from behind. Knee (ball of radius 8.5) 60 out from the axis at z 22, tip 100 out at z -12                                  |
| Turret                        | Base of radius 6.5 up to y 9, gun house of radius 6 at (0, 11, 1); barrels turn about (0, 11, 0)                                                                                            |
| Siege gun `breech`            | Ball of radius 10 at (0, 21, -13); barrel of radius 4.5 from (0, 18, 4) to the muzzle (0, 23, 40)                                                                                           |
| Projector                     | Mast of radius 5 up to y 16, emitter of radius 7.5 at y 24                                                                                                                                  |
| Radar                         | Mast of radius 4.5 up to y 18, dish of radius 12 about (0, 26, 0)                                                                                                                           |
| Plate                         | Slab 260 x 28 x 260 about the origin, keel 92 x 20 x 176 at y -24                                                                                                                           |
| Cruiser `projector_1` to `4`  | Radius 9 at (-56, 10, 78), (56, 10, 78), (-56, 10, -66), (56, 10, -66), on outriggers                                                                                                       |
| Cruiser `battery_1` to `3`    | Radius 10 at (-33, -2, 52), (-33, -2, 6), (-33, -2, -40); `4` to `6` the same at x 33                                                                                                       |
| Cruiser, the rest             | `core` radius 13 at (0, 27, -14); `hangar` radius 15 at (0, -24, 26), ships leave at (0, -62, 40); engines radius 14 at (±19, 0, -120); bridge 20 x 32 x 30 at (0, 32, -58)                 |
| Bastion trench                | Origin in the middle of its floor. 130 wide, 100 deep, 900 long, open above and at both ends                                                                                                |
| Bastion `reactor_1` to `3`    | Radius 19 at (0, 22, -210), (0, 22, 60), (0, 22, 330)                                                                                                                                       |
| Bastion, the rest             | Halves of 120 x 100 x 900 at x ±125, keel 370 x 64 x 900 below y 0; bridges over the trench, 28 long, from y 84 to 100 at z -75 and 195; `cannon` radius 20 at (-125, 150, -250) on a tower |

The Bastion's twelve gun towers are entities of their own (`alien_turret`), at x ±92, y 100 and z -380,
-120, 0, 130, 260, 390: leave flat ground there.

### How they should look

- **Rift anchor**: a stem of dark horn with three claws around an orb of folded space, all of it as
  tall as a house. Closed, the claws lie over the orb and only a thin teal glow leaks out between
  them; open, they spread like a flower (`RiftAnchor.isOpen`). Paint `alienRift`.
- **Riftweaver**: a spider two hundred metres across, more machine than animal. A small armoured body
  behind an engraved face shield with two rows of eyes, signs on its brow and palps under it; six thin, long legs around it like the
  spokes of a wheel, each with a glowing knee, and between them the first strands of a web of light.
  At her back, well hidden from the front, the loom: a bright gland of living plasma in a ring of
  spinnerets. A broken leg tears off at the body. Paint `alienRift`.
- **Gun tower**: a squat drum with an armoured, turning house and two long barrels that visibly stop
  short of the ground. It has to read as "can look up, cannot look down" from a kilometre away.
  Paint for the whole chapter: black and bronze plates with ember-gold light, `alienCitadel`.
- **Siege gun**: the big brother: a cradle, one barrel as long as a small ship, and behind it a loading
  coil under two shutters. The shutters fold away while it loads (`SiegeGun.isLoading`) and the coil
  glows brighter until the shot.
- **Shield projector**: a slender mast with a many-sided crystal emitter in a cage of rings. The rings
  spin while the dome stands and hang still while it is down.
- **Radar dish**: a mast with a ribbed, open dish that follows `RadarDish.gaze`. The cone of light is
  drawn by the view, in pale gold.
- **Plate**: a square slab of the fortress ring. Smooth armour with gun sockets above; pipes, girders,
  lit hatches and a heavy keel below: everybody hides there, so it is seen from close up.
- **Landing ship**: a human transport, broad and blunt, with a ramp in the bow, two stub wings and
  engines at their ends; the look of the stations (white and amber), not of the fighters.
- **Cruiser**: a long, lean blade with a tall bridge near the stern. Four outriggers carry the shield
  projectors away from the hull like the floats of a boat. Its batteries sit in open casemates along
  both flanks; the core lies on the spine under a shutter that opens after four of them are gone
  (`Cruiser.isCoreOpen`).
- **Bastion**: a fortress like a ship's hull cut open lengthwise. Outside sheer, dark walls with rows
  of small lights that give the scale; inside a trench full of pipes, ribs and catwalks that leads the
  eye from reactor to reactor. The reactors are caged suns between two pylons; closed ones wear their
  cage shut. The great cannon stands on a tower over the left edge, its lens shuttered until it loads.

## Chapters 8 and 9 as built

Sizes are length x span x height in metres, with spines and masts. `Drawn` counts every copy of a
part, `File` the geometry that is stored once.

| File              | Size            | Drawn   | File    | Paint             | Script               |
| ----------------- | --------------- | ------- | ------- | ----------------- | -------------------- |
| `alien_anchor`    | 42 x 43 x 65    | 16,469  | 11,181  | `alienRiftAnchor` | `rift_props.py`      |
| `prop_portal`     | radius 1        | 10,602  | 10,602  | `riftGate`        | `rift_props.py`      |
| `boss_riftweaver` | 132 x 209 x 182 | 352,559 | 214,214 | `alienRiftLarge`  | `boss_riftweaver.py` |
| `alien_turret`    | 24 x 16 x 21    | 7,872   | 7,872   | `alienCitadel`    | `citadel_guns.py`    |
| `alien_siege_gun` | 64 x 23 x 33    | 14,894  | 14,894  | `alienCitadel`    | `citadel_guns.py`    |
| `alien_projector` | 18 x 17 x 33    | 5,588   | 5,588   | `alienCitadel`    | `citadel_guns.py`    |
| `alien_radar`     | 18 x 25 x 41    | 8,900   | 8,900   | `alienCitadel`    | `citadel_guns.py`    |
| `alien_plate`     | 262 x 262 x 50  | 22,560  | 7,896   | `alienFortress`   | `citadel_plate.py`   |
| `ally_lander`     | 93 x 65 x 36    | 16,548  | 16,548  | `lander`          | `ally_lander.py`     |
| `alien_cruiser`   | 276 x 131 x 99  | 49,659  | 33,301  | `alienFortress`   | `alien_cruiser.py`   |
| `boss_bastion`    | 907 x 373 x 238 | 630,826 | 143,081 | `alienFortress`   | `boss_bastion.py`    |

- The paint of the contract, `alienRift`, is made for a ship of 18 m. `alienRiftLarge` has larger plates
  and eyes of teal (lamps), `alienRiftAnchor` teal light instead of ultraviolet. In the same way
  `alienFortress` is `alienCitadel` for things of a hundred metres and more.
- `alien_anchor` stands open in the file. Its origin lies between stem and claws, not at the foot.
- `prop_portal` is made for a mouth of radius 1: scale its root by `Portal.radius`. Its axis is z, and
  nothing reaches further in than 1.009. The other mouths, cracks and holes, wear no ring.
- `alien_plate` consists of `quarter_1` to `4` and of `hull` and `hull_b`, the two halves of its keel. The
  deck is flat to within half a metre everywhere, and so is the middle of the keel (y -34, radius 14).
- `ally_lander` has a lit gate behind its ramp.
- `boss_bastion`: `socket_1` to `socket_12` are the flat rings under the gun towers. All modules have
  pivots, so new pieces on one of them do not move its copies.
- `boss_bastion`: the trench is laid out in modules of 45 m, `wall_a` to `wall_g`, `wall_r` beside the
  reactors, and `floor_a`, `floor_b`, `floor_r`; the rest are `side_*`, `deck_*`, `bottom_*`, `facade_*`,
  `corner_*`, `bridge_*`, `mouth_*`. 141 parts share 28 geometries. Nothing stands more than 2.4 m out of
  its walls or its floor, but for the sockets of the reactors (5 m). The slots between the ribs are deeper, but narrower than a ship. The order of
  the modules is in `RIGHT` and `LEFT` of the script.
- The ridges (6 m) and the four corner keeps on the deck of the Bastion have volumes of their own in
  `Bastion.ts`.

| File              | Attachment points                                                                                                                                                                                   |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `alien_anchor`    | `muzzle_orb`, `light_core`, `smoke_core`, `smoke_hull`                                                                                                                                              |
| `prop_portal`     | `beacon_1` to `3`                                                                                                                                                                                   |
| `boss_riftweaver` | `muzzle_eye_l/r`, `muzzle_loom`, `light_loom`, `smoke_loom`, `smoke_leg_1` to `6`, `smoke_hull`                                                                                                     |
| `alien_turret`    | `muzzle_l/r` (they do not follow the barrels), `smoke_hull`                                                                                                                                         |
| `alien_siege_gun` | `muzzle_barrel`, `light_breech`, `smoke_breech`, `smoke_hull`                                                                                                                                       |
| `alien_projector` | `light_crystal`, `smoke_hull`                                                                                                                                                                       |
| `alien_radar`     | `muzzle_beam` (does not follow the dish), `smoke_hull`                                                                                                                                              |
| `alien_plate`     | `light_1` to `4`, all below                                                                                                                                                                         |
| `ally_lander`     | `exhaust_l/r`, `light_bow_l/r`, `beacon_fin_l/r`, `smoke_engine_l/r`, `smoke_hull`                                                                                                                  |
| `alien_cruiser`   | `exhaust_l/r`, `muzzle_battery_1` to `6`, `hangar_exit`, `light_core`, `beacon_bridge`, `smoke_projector_1` to `4`, `smoke_battery_1` to `6`, `smoke_engine_l/r`, `smoke_hangar`, `smoke_core`, ... |
| `boss_bastion`    | `muzzle_cannon`, `light_cannon`, `smoke_cannon`, `light_reactor_1` to `3`, `smoke_reactor_1` to `3`, `beacon_1` to `4`, `mouth_front`, `mouth_rear`                                                 |

### Parts of chapters 8 and 9 that code moves

Angles as above: radians, about the pivot of the part. `t` is the time in seconds.

| Model             | Part                         | Movement                                                                                                                             |
| ----------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `alien_anchor`    | `claw_1`, `claw_2`, `claw_3` | Closed (`isOpen` false): pitch -0.35; pitch 0.175, roll 0.3; pitch 0.175, roll -0.3. Open: no rotation                               |
|                   | `core`                       | `setStripGlow` 0.5 while it is closed                                                                                                |
| `prop_portal`     | `rotor`                      | Open: roll `0.15 t`. Shut or opening: still, `setEngineGlow` 0.1, and `setStripGlow` 0.2 on `hull`                                   |
| `boss_riftweaver` | `leg_1` to `leg_6`           | Flex by e, at most 0.05 either way: yaw `-e sin f`, pitch `e cos f`, where f is 30 degrees for `leg_1` and 60 more for each next one |
|                   | `web_1` to `web_6`           | `web_n` hangs between `leg_n` and the next one (`web_6`: 6 and 1). Hide it when either of the two is gone                            |
|                   | `loom`                       | `setStripGlow` 0.8 while it is guarded, 1.6 while it lies bare (`armourOf('loom')` is 0)                                             |
| `alien_turret`    | `house`                      | yaw `atan2(barrels.x, barrels.z)`                                                                                                    |
|                   | `barrels`                    | The same yaw, pitch `-asin(barrels.y)`. They are level in the file, and can rise to the zenith                                       |
| `alien_siege_gun` | `shutter_r`, `shutter_l`     | Open (`isLoading`): roll -1.5 and 1.5. They slide under the coil                                                                     |
|                   | `breech`                     | `setStripGlow` from 0.4 to 3 while it loads                                                                                          |
|                   | `barrel`                     | May be raised with the beam: pitch 0 to -0.25. No yaw, it lies between the cheeks                                                    |
| `alien_projector` | `ring_1`, `ring_2`, `ring_3` | While `dome.isUp`: yaw `0.9 t`; pitch `-1.2 t`; roll `1.6 t`. They hang still while it is down                                       |
|                   | `crystal`                    | `setStripGlow` 0.15 while the dome is down. It may turn slowly: yaw `0.2 t`                                                          |
| `alien_radar`     | `yoke`                       | yaw `atan2(x, z)` of `gaze` in the space of the dish                                                                                 |
|                   | `dish`                       | The same yaw, pitch `-asin(y)`                                                                                                       |
| `ally_lander`     | `ramp`                       | Down: pitch 1.35                                                                                                                     |
| `alien_cruiser`   | `core_lid_r`, `core_lid_l`   | Open (`isCoreOpen`): roll -1.6 and 1.6                                                                                               |
|                   | `ring_1` to `ring_4`         | yaw `1.3 t` while the projector of that number works. Hide it with the projector                                                     |
| `boss_bastion`    | `cage_n_a`, `cage_n_b`       | Lids of `reactor_n`. Open (`armourOf` is 0): pitch -2.09 and 2.09. They slide into the cradle, one inside the other                  |
|                   | `reactor_n`                  | Hide it and its lids when it is broken: the pit under it is finished                                                                 |
|                   | `cannon_mount`               | yaw of the beam, or of the prey. At rest pi: it looks out over the front (-z)                                                        |
|                   | `cannon`                     | The same yaw, pitch `-asin(y)`. `setEngineGlow` 0.3 at rest, up to 2 while it loads                                                  |
|                   | `cannon_iris`                | Yaw and pitch of the cannon. Open (`cannonFiresAt` above 0): roll 0.52 (30 degrees)                                                  |

- The legs of the Riftweaver, and the projectors, batteries, engines and the hangar of the Cruiser leave
  a finished socket behind when they are torn off.

## Chapter 10: contract for the models to come

Positions are in game space (x right, y up, z forward), metres, as in the collision shapes. A zone
name is the name of its object.

| File                 | Size (length x span x height, m) | Zones besides `hull`                                 |
| -------------------- | -------------------------------- | ---------------------------------------------------- |
| `boss_eclipse`       | 560 x 450 x 450                  | `core`, `generator_1` to `6`; also `shell_1` to `6`  |
| `boss_eclipse_hulk`  | 560 x 450 x 450                  | none                                                 |
| `alien_crown_anchor` | 50 x 285 x 285                   | `clamp_1` to `clamp_3`                               |
| `burning_tank`       | 26 across                        | none; sits on the back of `ship_freighter`/`_tanker` |

### Zones

| Zone                                | Volume                                                                                                                                                                                     |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Eclipse `core`                      | Ball of radius 42 at (0, 0, -58), behind the disc                                                                                                                                          |
| Eclipse disc (`hull`)               | About z 70, 24 thick, round, radius 158: the black face she turns to the player. The eye of the main gun at (0, 0, 96)                                                                     |
| Eclipse `generator_1` to `6`        | Balls of radius 19 at (102, 178, 34), (205, 0, 34), (102, -178, 34), (-102, -178, 34), (-205, 0, 34), (-102, 178, 34), each on an arm of radius 8 from the disc                            |
| Eclipse `shell_1` to `6`            | Not a zone of the simulation. One sixth of a barrel around the heart each: radius 120, 50 thick, z -150 to 46, 60 degrees wide, centred on the angle of the generator with the same number |
| Eclipse stern (`hull`)              | Drum of radius 105, 68 long at z -196, spine of radius 36 from z -230 to -430, engines of radius 18 at x ±74, z -420 to -330                                                               |
| Crown anchor ring (`hull`)          | Radius 125 in the XY plane, tube of radius 8. The well sits in the middle, 40 across the core: leave the inside empty                                                                      |
| Crown anchor `clamp_1` to `clamp_3` | Balls of radius 17 on the ring at (0, 125, 0), (108, -62, 0), (-108, -62, 0). Shots leave them at z 22                                                                                     |
| Burning tank                        | Ball of radius 13 about the origin; it is drawn at (0, 21, -4) of the ship                                                                                                                 |

### State for the rigs

| Entity        | Field               | What it shows                                                                         |
| ------------- | ------------------- | ------------------------------------------------------------------------------------- |
| `Eclipse`     | `darkness`, 0 to 1  | The corona around the disc goes out while the main gun drinks. Strip glow, inverted   |
|               | `isSegmentGone(i)`  | Hide `shell_<i+1>`; generator `i+1` is broken at the same moment                      |
|               | `phase` 3           | All shells gone, the heart burns openly                                               |
| `EclipseHulk` | `pace`, 1 down to 0 | Speed of her fires and sparks: they slow down with her and almost stand still         |
| `CrownAnchor` | `isStrained`        | Clamps glow and gape for 18 seconds; otherwise shut and dark                          |
|               | `isAsleep`          | No light at all                                                                       |
| `AdriftShip`  | `fuse`, `tank`      | Fire at the tank; the shorter the fuse, the brighter                                  |
| `Echo`        | `presence`, 0 to 1  | Drawn by `WellViews` with the model of the old boss, dissolved. Needs no model itself |

### How they should look

- **Eclipse**: a sun with a black disc in front of it. From the front one sees nothing but that disc,
  smooth and utterly dark, and around its rim a burning corona. Six slender arms carry the
  generators like the points of a crown. Only from the side does she show what she hides: a barrel of
  six curved shells around a white heart, and behind it a long, thin stern like the handle of a
  mirror. Old, calm and regal, nothing of an insect. Black and gold, light like the edge of an
  eclipse.
- **Her wreck**: the same, with all shells gone, the arms bent or torn off, the disc cracked, and light
  leaking through the cracks.
- **Crown anchor**: a ring as wide as a street around a captured well, thin enough for the well to be
  the star of the picture. Three clamps like clenched fists hold it. Shut, they are blocks of dark
  metal; strained, the fingers open and the inside glows. It has to read as "shut" or "open" from
  600 metres away.
- **Burning tank**: a round pressure tank of a human ship with hazard stripes, a cracked seam and fire
  coming out of it. The thing to shoot, so it must stand out against the hull.

## Chapter 10 as built

Sizes are length x span x height in metres, with spears and buds. `Drawn` counts every copy of a part,
`File` the geometry that is stored once.

| File                 | Size            | Drawn   | File    | KB    | Paint         | Script                  |
| -------------------- | --------------- | ------- | ------- | ----- | ------------- | ----------------------- |
| `boss_eclipse`       | 581 x 496 x 430 | 451,612 | 131,350 | 3,577 | `crown`       | `boss_eclipse.py`       |
| `boss_eclipse_hulk`  | 600 x 362 x 380 | 284,864 | 244,744 | 6,792 | `crown`       | `boss_eclipse_hulk.py`  |
| `alien_crown_anchor` | 40 x 293 x 289  | 26,580  | 7,104   | 241   | `crownSmall`  | `alien_crown_anchor.py` |
| `burning_tank`       | 26 x 30 x 32    | 9,680   | 9,680   | 289   | `burningTank` | `burning_tank.py`       |

- **Everything of hers is a sector of 60 degrees**, built straight up and drawn six times: `face_n`,
  `rays_n`, `back_n`, `arm_n`, `generator_n`, `shell_n`, `stern_n`, `spine_n`. Number n stands at 30 + 60 (n - 1)
  degrees from above, x = sin, y = cos, as in the simulation. Four petals `guard_n_a` to `guard_n_d` for
  each generator, eight blades `iris_1` to `iris_8` in the eye, two engines `pod_1` and `pod_2`.
- **Her windows are strips, not lamps.** `crown` has no lamps at all: `setStripGlow` can put out all of
  her light, and every part goes dark on its own.
- `channel_1` to `channel_4` are the lines of light in the slots of the black face, from the rim to the
  eye. Hide them while they are dark: glass still shines a little, and the face has to be black.
- The statues at the stern, the six spears between the arms (50 m) and the smaller rays have no volume, like the corona around them.
- Her nozzles are called `nozzle_*`, not `exhaust_*`, so that they do not get the violet flames of the other
  aliens. The flames belong to the corona.
- The heart (`core`) is dim on purpose. Its face, with cells and storms at the scale of a star, is drawn by
  the corona right in front of it.
- **The wreck** is made by the same functions. `shard_a` to `shard_c` are thirds of the disc with their rim,
  back and arms, `cracks_a` to `cracks_c` the glow under their splinters: move each pair together. `tail` hangs
  on cables behind the break, `pod` is a lost engine, `core` a burnt crust with embers in its cracks. The rig
  burns the hull with `setDamage` 0.62, so its holes are not modelled.
- **The anchor** has nine spans and three hands that reach in for the well. Closed nothing reaches further in
  than 96 m from the axis. `hull` holds the wrists, which stay as finished sockets when a hand is gone.
- **The tank** stands on feet that end at y -14, on the racks of the freighter and the tanker alike.
- The wingmen fly `player_vanguard` and `player_gunship`, the Aces `alien_ace`: no model of their own.

| File                 | Attachment points                                                                                                    |
| -------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `boss_eclipse`       | `muzzle_main`, `light_core`, `nozzle_main`, `nozzle_l/r`, `smoke_generator_1` to `6`, `smoke_core`, `smoke_hull_1/2` |
| `boss_eclipse_hulk`  | `light_core`, `smoke_hull`                                                                                           |
| `alien_crown_anchor` | `muzzle_1` to `3`, `light_well`, `smoke_clamp_1` to `3`                                                              |
| `burning_tank`       | `fire_1` to `4` (the torn seams; repeated in `src/view/hazards/CrownMachines.ts`), `smoke_hull`                      |

### Parts that code moves in chapter 10

As above: radians, about the pivot of the part, the pose in the file is the one at rest. "Glow" is
`setStripGlow` unless it says engine. All of it is in `src/view/rigs/crown.ts`, which also tells the effects
in `src/view/hazards/EclipseViews.ts` how far each movement has come (`moodOf`, `gripOf`, `decayOf`).

| Model                | Part                         | Movement or light                                                                                | Driven by                            |
| -------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------ |
| `boss_eclipse`       | all with windows             | Glow 1 to 0, one after the other: pods, spine, hull, stern, shells, back, arms, `corona` last    | `darkness`                           |
|                      | `corona`                     | The groove in the rim. Glow 1.7, 0 in the dark                                                   | `darkness`                           |
|                      | `channel_1` to `4`           | Light up from the outside to the inside while the gun loads, all at once with the shot           | telegraphs from her eye, `isBare`    |
|                      | `iris_1` to `iris_8`         | Open: roll -0.84. They close a little right before the shot                                      | the same                             |
|                      | `eye`                        | Engine glow 0.12, up to 4 loaded, 3 more at the shot                                             | the same                             |
|                      | `guard_n_a` to `d`           | Petals. Open: 1.32 about (stem x direction of the petal), stem = (0.958 sin, 0.958 cos, -0.287)  | `isBare`                             |
|                      | `generator_n`                | Glow 1.1 shut, 5.5 open, and it shivers when hurt. Torn off when broken; hide its petals         | `isBare`, part state                 |
|                      | `shell_n`                    | Swings open about its front edge, tears off, tumbles away and dissolves after 11.5 s             | `isSegmentGone(n - 1)`               |
|                      | `orbit_1` to `3`             | Rings around the heart, turn at different rates. Slow in the dark, fast in the last phase        | `darkness`, `phase`                  |
|                      | `core`                       | Glow 0.22, 0.3 in the last phase, less in the dark                                               | `darkness`, `phase`                  |
| `boss_eclipse_hulk`  | `cracks_a` to `c`            | Glow 9 as light bursts through her, then embers that fade within a minute of her own time        | time of her own (`pace` added up)    |
|                      | `shard_a` to `c`, with these | Drift apart and turn, slower and slower                                                          | the same                             |
|                      | `tail`, `pod`                | Drift away behind her                                                                            | the same                             |
| `alien_crown_anchor` | `finger_n_a` to `d`          | Open: 1.62 about (inwards x direction of the finger), on the diagonals. Hide them with the clamp | `isStrained`                         |
|                      | `clamp_n`                    | Glow 0.12 shut, 4.3 open, 0 asleep. Torn off when broken                                         | `isStrained`, `isAsleep`, part state |
|                      | `hull`, `span_1` to `9`      | Glow 0.5, 1.7 strained, about 3 and trembling while it caves in                                  | the same, `isCollapsing`             |
| `burning_tank`       | `hull`                       | Glow of the seams 0.8 to 4.2, beating faster and faster                                          | `AdriftShip.fuse`                    |

## Chapters 2 and 3 as built

Sizes are length x span x height in metres, with spines, claws and icicles. Paints are in
`src/view/materials/paints.ts`.

| File                  | Size            | Triangles | Paint             | Script                |
| --------------------- | --------------- | --------- | ----------------- | --------------------- |
| `boss_leviathan`      | 92 x 58 x 55    | 343,212   | `alienFrost`      | `boss_leviathan.py`   |
| `boss_leviathan_body` | 59 x 44 x 49    | 43,622    | `alienFrost`      | `boss_leviathan.py`   |
| `boss_leviathan_tail` | 79 x 34 x 44    | 57,929    | `alienFrost`      | `boss_leviathan.py`   |
| `alien_jammer`        | 79 x 89 x 101   | 22,474    | `alienFrost`      | `alien_cold.py`       |
| `alien_watcher`       | 29 x 15 x 12    | 6,561     | `alienFrostSmall` | `alien_cold.py`       |
| `ice_chunk`           | 18 x 20 x 15    | 2,184     | `ice`             | `ice_props.py`        |
| `ice_clamp`           | radius 1        | 2,581     | `iceClear`        | `ice_props.py`        |
| `prop_sensor`         | 11 x 11 x 16    | 6,062     | `sensor`          | `rescue_props.py`     |
| `ship_freighter`      | 95 x 38 x 32    | 28,962    | `freighter`       | `ship_freighter.py`   |
| `ship_tanker`         | 95 x 38 x 32    | 38,168    | `freighter`       | `ship_freighter.py`   |
| `boss_forge_titan`    | 157 x 278 x 351 | 425,363   | `alienForge`      | `boss_forge_titan.py` |
| `alien_smelter`       | 151 x 151 x 125 | 39,509    | `alienForge`      | `alien_forge.py`      |
| `alien_sunshade`      | 54 x 355 x 355  | 28,216    | `alienForge`      | `alien_forge.py`      |
| `forge_core`          | 17.5 across     | 4,453     | `alienForgeSmall` | `forge_props.py`      |
| `slag_ball`           | 15 across       | 3,973     | `alienForgeSmall` | `forge_props.py`      |
| `prop_escape_pod`     | 8.8 x 5.9 x 7.8 | 6,684     | `rescue`          | `rescue_props.py`     |
| `prop_relay`          | 21 x 30 x 20    | 6,406     | `sensor`          | `rescue_props.py`     |

- `ship_tanker` has the parts, points and volumes of `ship_freighter`, with six pressure tanks for a
  load. Spawn it with `new Freighter({ kind: 'ship_tanker' })`.
- `freighterFrost` is a second paint for the freighter: rime all over, the neon nearly out. It is
  meant for the Halcyon in the ice.
- `prop_relay` is the measuring station on the way to the sun. Its shield (+Z) faces the sun.
- `ice_clamp` has a radius of 1: scale its root by `boundingRadius * growth`.

| File                  | Attachment points                                                                                                                  |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `boss_leviathan`      | `muzzle_mouth`, `light_core`, `smoke_core`, `smoke_hull`                                                                           |
| `boss_leviathan_body` | `light_joint`, `smoke_joint`                                                                                                       |
| `boss_leviathan_tail` | `smoke_hull`                                                                                                                       |
| `alien_jammer`        | `muzzle_top`, `light_core`, `smoke_dish_1` to `3`, `smoke_core`, `smoke_hull`                                                      |
| `alien_watcher`       | `muzzle_beam`, `exhaust_tail`, `smoke_lens`, `smoke_hull`                                                                          |
| `prop_sensor`         | `beacon_top`, `light_sweep`, `smoke_hull`                                                                                          |
| `ship_freighter`      | `exhaust_l/r`, `beacon_bridge`, `beacon_stern`, `beacon_rack_l/r`, `light_bridge`, `smoke_engine_l/r`, `smoke_cargo_1` to `3`,     |
|                       | `smoke_hull`                                                                                                                       |
| `boss_forge_titan`    | `muzzle_head`, `mouth_l/r`, `muzzle_hammer`, `muzzle_ladle`, `light_furnace`, `light_ladle`, `smoke_chimney_l/r`, `smoke_furnace`, |
|                       | `smoke_plate_1` to `4`, `smoke_hammer`, `smoke_ladle`, `smoke_hull_1/2`                                                            |
| `alien_smelter`       | `muzzle_slag`, `light_furnace`, `smoke_chimney`, `smoke_furnace`, `smoke_cooler_1` to `4`, `smoke_hull`                            |
| `alien_sunshade`      | `smoke_strut_1` to `4`, `smoke_hull`                                                                                               |
| `prop_escape_pod`     | `beacon_top`, `light_window`, `smoke_hull`                                                                                         |
| `prop_relay`          | `beacon_top`, `beacon_side`, `smoke_hull`                                                                                          |

### Parts that code moves

Parts besides the zones of the simulation. Each turns about its own pivot; angles are in radians,
`yaw` about y, `pitch` about x and `roll` about z, as `Quaternion.RotationYawPitchRoll` takes them.
The pose in the file is the one at rest.

| Model                 | Part              | Movement                                                                               |
| --------------------- | ----------------- | -------------------------------------------------------------------------------------- |
| `boss_leviathan`      | `jaw_r`, `jaw_l`  | Open: yaw 0.55 (`jaw_l` -0.55), pitch 0.3                                              |
|                       | `jaw_upper`       | Open: pitch -0.2                                                                       |
| `boss_leviathan_body` | `iris`            | Twelve shutters over the light of the joint. Open: roll 0.26 (15 degrees)              |
| and `_tail`           | `joint`, `iris`   | Hide both on links without a joint: a dark, closed collar stays                        |
| `alien_jammer`        | `dish_1` to `3`   | Turn about the axis from the mast through the dish                                     |
|                       | `core_shutter`    | Hide it when all dishes are gone                                                       |
| `alien_watcher`       | `lens`            | Turns with the beam. Its light is an engine face: `setEngineGlow`                      |
| `boss_forge_titan`    | `leg_l`, `leg_r`  | Stride: pitch up to 0.2 either way, about the hips                                     |
|                       | `arm_r`,          | Raise the hammer: pitch -0.9. Both share the shoulder as their pivot, so give them the |
|                       | `hammer`          | same rotation                                                                          |
|                       | `ladle`           | Pour: pitch 0.7, about its trunnions                                                   |
|                       | `head`            | Looks at its prey: yaw up to 0.5                                                       |
|                       | `shutter_r`,      | Doors of the furnace. Open while it vents: yaw 1.75 (`shutter_l` -1.75)                |
|                       | `shutter_l`       |                                                                                        |
| `alien_smelter`       | `furnace_shutter` | Hide it when all coolers are gone                                                      |

- `setStripGlow` heats one plate of the titan: 0.4 is dull, 1 the state at rest, 5 nearly white. The
  coolers of the smelter react in the same way.
- The links of the Leviathan are ball joints. The skirt at the end of a link and the ball at the
  origin of the next one share their centre, so up to 35 degrees between two links nothing
  opens; on the outer side of a bend more of the glowing ball comes out.

## Chapters 5 and 7 as built

Sizes are length x span x height in metres, with spikes, barbels and aerials. Together 9.3 MiB.

| File                  | Size            | Triangles | Paint           | Script                 |
| --------------------- | --------------- | --------- | --------------- | ---------------------- |
| `alien_hauler`        | 117 x 44 x 38   | 26,397    | `prismHauler`   | `alien_prism.py`       |
| `alien_burning_glass` | 80 x 77 x 162   | 17,713    | `prismWarden`   | `alien_prism.py`       |
| `prism_warden_mirror` | 8 x 63 x 59     | 61,622    | `prismWarden`   | `prism_props.py`       |
| `boss_prism_warden`   | 223 x 226 x 273 | 264,455   | `prismWarden`   | `boss_prism_warden.py` |
| `station_lighthouse`  | 131 x 93 x 148  | 22,120    | `lighthouse`    | `settlers.py`          |
| `prism_mirror`        | 6.9 x 61 x 63   | 5,616     | `prismMirror`   | `prism_props.py`       |
| `prism_echo`          | 94 across       | 5,472     | `prismEcho`     | `prism_props.py`       |
| `prism_resonant`      | 38 x 44 x 42    | 7,333     | `prismResonant` | `prism_props.py`       |
| `prism_wall`          | 72 x 224 x 223  | 7,794     | `prismWall`     | `prism_props.py`       |
| `prop_probe`          | 11 x 18 x 12    | 6,179     | `probe`         | `settlers.py`          |
| `alien_lightning_rod` | 51 x 51 x 212   | 23,804    | `stormRod`      | `alien_rod.py`         |
| `boss_tempest_gale`   | 194 x 77 x 68   | 350,860   | `tempestGale`   | `boss_tempest.py`      |
| `boss_tempest_surge`  | 197 x 75 x 68   | 350,338   | `tempestSurge`  | `boss_tempest.py`      |
| `gas_collector`       | 55 x 124 x 132  | 21,180    | `collector`     | `settlers.py`          |
| `prop_storm_gate`     | 6 x 132 x 126   | 7,976     | `stormGate`     | `settlers.py`          |

- **How crystal is made.** The shader does not refract, so `prismkit.gem` bakes it: it looks through
  every facet of a convex stone, cuts the facet along the outlines of the far side that are seen
  through it, and follows a ray from each corner to find its light. `Cut` holds the look: spread of
  dark and bright, share of the second colour, fractures, ground edges. Cells that are too dark are
  black glass. `OBSIDIAN` is the same with hardly any light: the dark shell of this fleet.
- Close views need more than one skin: `prismkit.jewel` leaves the front of a large stone open, so that
  its far facets glitter through, and puts canopy glass over some of it. `inset`, `rail` and `obsidian`
  build the settings, `crust` the small growth where crystal meets shell.
- Crystal takes its body colour from the **engine** channel, because that runs from its own colour to
  white, and the split light from the **lamps**. `setEngineGlow` therefore brightens or dims a
  crystal. The strips stay free for hearts, charges and signals.
- Gold is the colour of the Warden's strips: its heart, the light that leaks from its shell, its lit
  mirrors and the pupil of the burning glass. Gold means that something can be hurt now.
- The crystals with a rule of the game share neither shape nor colour: a flat silver disc with yellow
  paddles, a white ball of cube corners, an amber star.
- The twins hold no lamps and no signals: strips and engines at 0 leave them completely dark.

| File                  | Attachment points                                                                                                        |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `alien_hauler`        | `muzzle_flak`, `exhaust_l/r`, `smoke_pod_1` to `3`, `smoke_engine_l/r`, `smoke_hull`                                     |
| `alien_burning_glass` | `muzzle_lens`, `light_focus`, `smoke_hull`                                                                               |
| `boss_prism_warden`   | `muzzle_prism_1` to `4`, `light_core`, `smoke_core`, `smoke_prism_1` to `4`, `smoke_hull_1/2`                            |
| `station_lighthouse`  | `lens`, `light_lens`, `beacon_top`, `beacon_wing_l/r`, `smoke_hull_1/2`                                                  |
| `prop_probe`          | `beacon_top`, `smoke_hull`                                                                                               |
| `alien_lightning_rod` | `muzzle_collar`, `muzzle_tip`, `light_collar`, `smoke_collar`, `smoke_hull`                                              |
| `boss_tempest_*`      | `muzzle_horn`, `muzzle_bolt`, `light_horn`, `light_coil`, `exhaust_l/r`, `smoke_engine_l/r`, `smoke_horn`, `smoke_coil`, |
|                       | `smoke_hull_1/2`                                                                                                         |
| `gas_collector`       | `beacon_top`, `beacon_scoop_l/r`, `light_tank`, `smoke_hull_1/2`                                                         |

### Parts that code moves in chapters 5 and 7

As above: radians, about the pivot of the part, the pose in the file is the one at rest. "Glow" is
`setStripGlow` unless it says engine.

| Model                 | Part                         | Movement or light                                                                       | Driven by                             |
| --------------------- | ---------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------- |
| `boss_prism_warden`   | `door_1` to `door_6`         | Petals of the shell, all alike. Open: yaw 1.15 (66 degrees) about upright hinges        | `openness`; a `Mirage` is always open |
|                       | `core`                       | Glow 0.6 behind the closed shell, 1.4 in the open                                       | `openness`                            |
|                       | `prism_1` to `prism_4`       | Hide when broken: the claws of black glass stay. Engine glow 1.8 while it fires         | part state, `fireShards`              |
| `prism_warden_mirror` | `glow_1`, `glow_2`, `glow_3` | Rings of light, embers at glow 1. Lit: 9, one after the other from the rim inwards      | `WardenMirror.lit`                    |
| `alien_burning_glass` | `focus`                      | Pupil: glow 0.3 at rest, rising to 4 while the red line stands                          | its telegraph, `BurningGlass.reload`  |
| `alien_hauler`        | `pod_1` to `pod_3`           | Engine glow 1 + damage. Hide when broken: claws and a cradle with stumps stay           | condition of the part                 |
| `station_lighthouse`  | `fresnel`                    | The lens. Engine glow 1 at rest, 1.8 during a pulse                                     | `LightBeam`                           |
| `prism_resonant`      | `hull` (the root)            | Trembles: a few centimetres and 0.02 rad, faster with damage; engine glow 1 to 2        | condition of the hull                 |
| `alien_lightning_rod` | `leaf_1` to `leaf_8`         | Petals over the coil. Open: 0.84 (48 degrees) about the axis (z, 0, -x) of the position | `LightningRod.openness`               |
|                       |                              | of their node, normalised, with `Quaternion.RotationAxis`                               |                                       |
|                       | `hull`                       | Rings of the mast: glow 0.5 at rest, 2 with the charge                                  | `LightningRod.isCharged`              |
| `boss_tempest_*`      | `seams`                      | Lines between the plates: glow 1 without, 3.2 with the shield                           | `TempestTwin.isShielded`              |
|                       | `horn`                       | Glow 1; 2.5 while the shield is about to change sides, and before an arc                | `TempestPair.isSwapping`              |
|                       | all                          | Fallen: glow 0 and engine glow 0                                                        | `TempestTwin.isDown`                  |
| `gas_collector`       | `level_1` to `level_8`       | Lamps of the tank from below to the top: glow 1 or 0                                    | how full the tank is                  |
| `prop_storm_gate`     | `lamps_blue`                 | Hide it once passed: `lamps_white` lies right below it                                  | `StormGate.isPassed`                  |

- The Warden's zone `door` is the six parts `door_1` to `door_6`; there is no part named `door`.
- Which way the Warden turns: its seams, buttresses and pinnacles trail behind positive yaw, so the
  upper end of every seam lags. On its images, which turn the other way, the upper end leads.
- The rod is wider than its shape while it is open: the tips of the petals stand 48 m from the axis.
- The coil of the twins leans with the ship, and their horns have a longer tine on one side, so the
  two are mirror images; `boss_tempest_surge` is reflected as a whole.
