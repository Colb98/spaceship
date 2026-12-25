# ARIA log

Images generated with ARIA for the interface. The user approved ARIA for interface art with a
cap of 600 credits for the whole project; this first delivery may use 300 of them.

**Spent in this delivery: 104 credits** (free quote taken before each kind of image; every job
was charged its estimate).

| Date       | Image                                                    | Model                  | Credits | Job                        | Used for                               |
| ---------- | -------------------------------------------------------- | ---------------------- | ------- | -------------------------- | -------------------------------------- |
| 2026-12-25 | Key art concept A: fighter from behind, ringed planet    | gemini-nano-banana-2.1 | 4       | `job_5ff7dee377954248fcaf` | Chosen; source of the final key art    |
| 2026-12-25 | Key art concept B: fighter from the front, asteroids     | gemini-nano-banana-2.1 | 4       | `job_b6acefb4e22e239a446f` | Not used                               |
| 2026-12-25 | Logo "SPACESHIP"                                         | gpt-image-2.5-sunburst | 4       | `job_b74c64ae5e225c27b731` | `art/logo.webp`                        |
| 2026-12-25 | Glyph sheet 1: weapons, ammunition, EMP, shield          | gpt-image-2.5-sunburst | 4       | `job_074d4a764077cb4b8422` | `glyphs/`                              |
| 2026-12-25 | Portrait: commander                                      | gpt-image-2.5-sunburst | 4       | `job_c2d2429fbac1c780d51a` | `portraits/commander.webp`             |
| 2026-12-25 | Glyph sheet 2: abilities, ship parts, resources, colours | gpt-image-2.5-sunburst | 5       | `job_122ab9f344987384b647` | `glyphs/` (sheet 1 as style reference) |
| 2026-12-25 | Glyph sheet 3: mission types                             | gpt-image-2.5-sunburst | 5       | `job_6d96a427db5bcb8e7445` | `glyphs/` (sheet 1 as style reference) |
| 2026-12-25 | Item sheet 1: guns, missiles, mine, torpedo              | gpt-image-2.5-sunburst | 4       | `job_b4cdea216b459523e460` | `items/`                               |
| 2026-12-25 | Item sheet 2: ammunition canisters, abilities            | gpt-image-2.5-sunburst | 4       | `job_c6167ada8d68882d55b4` | `items/`                               |
| 2026-12-25 | Item sheet 3: ship parts, resources, repair kit          | gpt-image-2.5-sunburst | 4       | `job_5633b03c4f6d40de8eff` | `items/`                               |
| 2026-12-25 | Star systems 1 to 6                                      | gpt-image-2.5-sunburst | 4       | `job_426e28c17761e23e308f` | `systems/`                             |
| 2026-12-25 | Star systems 7 to 10, unknown planet, galaxy             | gpt-image-2.5-sunburst | 4       | `job_9e216d520262d5133d56` | `systems/`                             |
| 2026-12-25 | Cracked canopy glass on black                            | gpt-image-2.5-sunburst | 4       | `job_9adc87e60b24fd4f1f97` | `art/cracks.webp`                      |
| 2026-12-25 | Final key art, 2K, from concept A                        | gemini-3-pro-image     | 15      | `job_3d080e912bfd9aec2ad4` | `art/title.webp`                       |
| 2026-12-25 | Galaxy backdrop of the star map, 2K                      | gemini-3-pro-image     | 15      | `job_75223afdac757a008382` | `art/galaxy.webp`                      |
| 2026-12-25 | Portrait: engineer                                       | gpt-image-2.5-sunburst | 4       | `job_272638e3203d8a084c0d` | `portraits/engineer.webp`              |
| 2026-12-25 | Portrait: scout pilot                                    | gpt-image-2.5-sunburst | 4       | `job_d9cb61d7819df79c16f0` | `portraits/scout.webp`                 |
| 2026-12-25 | Portrait: scientist                                      | gpt-image-2.5-sunburst | 4       | `job_2bd46a02c54993a4ae50` | `portraits/scientist.webp`             |
| 2026-12-25 | Portrait: trader                                         | gpt-image-2.5-sunburst | 4       | `job_764fb6e57f04b6a7e524` | `portraits/trader.webp`                |
| 2026-12-25 | Portrait: alien voice                                    | gpt-image-2.5-sunburst | 4       | `job_fd8d88a8a6a2650bff59` | `portraits/alien.webp`                 |

## How the files were made

- Sheets were cut into single pictures by connected shape, so a wing that leans into the next
  cell stays whole, then centred in a square: glyphs 128 px (white with alpha, coloured in the
  page through a CSS mask), items 288 px, star systems 512 px.
- Star systems and the cracked glass were painted on black; their brightness became the alpha
  channel. The dark side of each planet is filled again, so stars do not shine through it.
- Portraits are 400 px, the key art 2560 px and the galaxy 2304 px wide. Everything is WebP.

## Style, for the next pictures

- Portraits: "photoreal character portrait … as if seen on a cockpit video call", head and
  shoulders, three-quarter view to the right, dark blurred workplace behind, cool key light from
  the left, thin warm amber rim light from the right (violet for alien themes).
- Items: "photoreal product render", three-quarter view, muzzle to the upper left, brushed
  gunmetal and satin off-white ceramic plates, small pale-cyan lights, same two lights.
- Glyphs: pure white, 45 degree corners, thin cuts of empty space, readable at 32 px. Give
  sheet 1 as the reference image to stay in the family.
