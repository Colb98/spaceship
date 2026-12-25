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
below. A part must look finished when a neighbour is gone: close the surface under it.

Empties mark places the code attaches things to. Local -Y (Blender) is the outward direction.

| Empty       | Place                                               |
| ----------- | --------------------------------------------------- |
| `muzzle_*`  | Gun muzzle                                          |
| `exhaust_*` | Centre of an engine nozzle; its scale is the radius |
| `beacon_*`  | Blinking navigation light                           |
| `dock`      | Where a ship stands while docked                    |
| `smoke_*`   | Where smoke comes out when the part is damaged      |

## Sizes of chapter 1

| File                 | Size (length x span x height, m) | Zones besides `hull`                                               |
| -------------------- | -------------------------------- | ------------------------------------------------------------------ |
| `player_interceptor` | 14 x 13 x 3.6                    | see player ships                                                   |
| `alien_drone`        | 5 x 6 x 2                        | none                                                               |
| `alien_interceptor`  | 13 x 15 x 4                      | `wing_l`, `wing_r`, `engine`                                       |
| `alien_frigate`      | 130 x 60 x 34                    | `turret_1` to `turret_6`, `engine_l`, `engine_r`, `core`           |
| `boss_broodmother`   | 420 x 300 x 120                  | `bay_1` to `bay_4`, `laser`, `launcher`, `emitter`, `core`, `door` |
| `station_fuel`       | 160 x 160 x 110                  | none                                                               |
| `station_repair`     | 200 x 180 x 90                   | none                                                               |

Player collision volumes are in `src/gameplay/PlayerShip.ts` (`SHAPES`): the visible wings,
engines and canopy have to sit where those volumes are.
