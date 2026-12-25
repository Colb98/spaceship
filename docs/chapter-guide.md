# How to write a chapter

A chapter is five missions: four with different tasks and a boss. Chapter 1
(`src/chapters/01/missions.ts`) is the example to follow.

## Files

| What               | Where                                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------------------------ |
| Missions and texts | `src/chapters/<nn>/missions.ts`, exports `CHAPTER_<n>`                                                       |
| Boss               | `src/gameplay/enemies/<Name>.ts`, extends `Boss`                                                             |
| Rules of the place | `src/gameplay/hazards/<Name>.ts`, implements `Hazard`                                                        |
| Bot tests          | `src/chapters/<nn>/*.test.ts` with `expectWinnable`, split over files                                        |
| Registration       | one line in `CHAPTERS` of `src/campaign/campaign.ts`, names of new entities and zones in `src/game/names.ts` |

## Rules

- The simulation is pure (docs/conventions.md). Everything random comes from `world.rng`.
- Every attack that can lower a ship part by a state goes through `world.telegraphs` with
  the exact shape it hits (`announceBeam`, `announceBlast`, `world.strike`). Hazards too.
  A test fails when a plain shot does 18 damage or more.
- Mission space: the origin is the centre of the action, the start point lies up to 2.6 km
  behind it on the -Z side, looking along +Z. Stay within 6 km of the origin. Give stations,
  the start and arenas a clearing. `missionWorld.test.ts` checks that no planet is in the way.
- Every mission has its own idea, a turn in the middle, and lasts 3 to 7 minutes for the bot
  (a person needs a little longer). No two missions of the game may play the same.
- Texts are short, in natural Vietnamese and English (`t(vi, en)`). Characters: Commander Hale,
  Engineer Brooks, Scout Riley, Dr Whitmore, Mason the trader, and the unknown alien voice.
- A boss has three phases, parts that break, a skill set shared with no other boss, a weak spot
  the player has to work for, and an answer to each attack. `lane` shows bot and player the way
  to a hidden weak spot. Zone names are the object names of its model (docs/models.md): sizes
  and places of the collision shapes are the contract for the modeller, so think about how the
  creature or machine looks, and write it down in docs/models.md.
- Rewards rise by chapter: about 60 to 320 scrap in chapter 1, 150 to 900 in chapter 10.
- `VITE_BOT_LOG=1 npx vitest run src/chapters/<nn> --silent=false --reporter=verbose` prints how
  the bot did. `node scripts/play.mjs <id> --at 10,40` films it in the real game.

## Gravity, slow time and the burning disc

- `GravityField.of(world)` is the one field of a world; `open(plan)` adds a well. Wells pull ships
  and alien shots, slow down time around them (never for the player) and fling a ship that passes
  close by: `sling`, up to 260 m/s. A full pass also scoops up some fuel, and counts in
  `field.passes` and `well.passes`. Create the field in `terrain`, so that its shaders are ready.
- `World.slowTime` decides how fast time passes for an entity. An entity gets less `dt`, and its
  `velocity` is the one seen from outside, so lead markers stay right. Timers that belong to an
  enemy slow down with it; `world.time`, deadlines and telegraphs do not.
- `AccretionStream` is the wind of the disc: it pushes and burns in the open and spares ships in
  the lee of rocks of 45 metres and more. `leeOf(disc, rock)` is a good place for a marker.
- `WellViews` draws wells, stream, tow lines and echoes from the simulation. Nothing to do for a
  mission.
- `mission.offer(choice, onChosen)` stops the game and lets the pilot take one of several things.

## Endless mode

`src/gameplay/endless/` holds the rules (pure, tested), `src/chapters/endless/` the missions. A run
(`EndlessRun`) is a chain of sectors; `createSector(run)` makes the `MissionDef` of five waves in
one star system, the fifth is a boss. The same seed always gives the same run.

- **New enemy**: a line in `FOES` (cost, first wave, red warnings), at least one in `PAIRINGS`, how it
  arrives in `chapters/endless/foes.ts`, and `HAZARD_BANS` if a hazard makes it unfair.
- **New boss**: a line in `BOSSES` (the easier, the earlier) and an entry in `BOSS_DEFS` with its
  models, a hint and `enter`. `bosses-*.test.ts` then checks that the bot can beat it in every
  variant. Whatever a boss needs around it has to come from `enter`; rocks lie elsewhere in every
  run, so nothing may depend on their places. Mycelion is no boss of the endless mode: its body is a
  place that has to be there before the mission starts.
- **New gift**: an entry in `BOONS`, and its effect in `withBoons` or in `Sector`.
- What a group cannot spend of its budget goes into tougher ships, so every wave presses harder than
  the last. After 100 seconds the last group tires (`wearinessOf`), so every wave ends.
- `/?mission=endless&seed=abc` starts a run directly.
