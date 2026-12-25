# Trailer

About 90 seconds, 4K at 60 frames per second, made from the running game: nothing is painted over.
Everything follows `timeline.json`, whose times are beats of the music. Output goes to `.trailer/`
(not committed) and the finished film to `dist/`.

| Step   | Command                             | Does                                                                      |
| ------ | ----------------------------------- | ------------------------------------------------------------------------- |
| Film   | `node scripts/trailer/film.mjs all` | Stages each shot of `shots.mjs` in the game, with cameras and motion blur |
| Sounds | `node scripts/trailer/events.mjs`   | Lists what blew up when, for the sound                                    |
| Sound  | `python art/audio/trailer.py`       | Cuts the music, adds hits, risers and effects                             |
| Finish | `node scripts/trailer/finish.mjs`   | Titles, transitions, logo, encode                                         |

- A shot takes about a minute in 4K. `--draft` films a small flip book of it in ten seconds.
- `scout:<mission>:<seconds>` and `look:<mission>:<second>:<distance>` instead of the name of a
  shot show a mission as the bot flies it, and a boss from twelve sides.
- `parts:<mission>:<second>` prints the parts that can be torn off, `front:<mission>:<second>:<seconds>`
  watches the face of a boss for a while.
- `stage.mjs` explains what a shot can do: puppets, dooms, torn-off parts, slow
  motion, and the damage hologram of the HUD, whose labels the finishing stage draws.
