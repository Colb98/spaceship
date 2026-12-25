"""Renders the pictures of the missions (assets/ui/missions) and of the bosses (assets/ui/bosses).

    /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \\
        --python art/scripts/pictures.py -- [1-1 3-5 endless boss-4 ...] [options]

    --chapter 3     all five pictures of a chapter; may be repeated
    --bosses        the ten bosses
    --all           everything
    --draft         small and coarse, a few seconds each; goes to .shots/pictures
    --out <folder>  writes somewhere else

A picture is a function in `pictures_early.py`, `pictures_late.py` or `pictures_bosses.py`; the tools
are in `picturekit.py`, and the sky comes from the shaders of the game (`skykit.py`).
"""

import os
import sys
import traceback

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True

import gpu  # noqa: E402

gpu.init()

import pictures_early  # noqa: E402, F401, I001
import pictures_late  # noqa: E402, F401
import pictures_bosses  # noqa: E402, F401
from picturekit import PICTURES  # noqa: E402
from skykit import ROOT  # noqa: E402


def folder(name, draft, out):
    if out:
        return out
    if draft:
        return os.path.join(ROOT, ".shots", "pictures")
    return os.path.join(ROOT, "assets", "ui", "bosses" if name.startswith("boss-") else "missions")


def main(args):
    names, draft, out = [], False, None
    while args:
        word = args.pop(0)
        if word == "--draft":
            draft = True
        elif word == "--out":
            out = os.path.abspath(args.pop(0))
        elif word == "--chapter":
            chapter = args.pop(0)
            names += [n for n in PICTURES if n.startswith(chapter + "-")]
        elif word == "--bosses":
            names += [n for n in PICTURES if n.startswith("boss-")]
        elif word == "--all":
            names += list(PICTURES)
        elif word in PICTURES:
            names.append(word)
        else:
            sys.exit(f"No picture or option {word}. Pictures: {' '.join(PICTURES)}")
    failed = []
    for name in dict.fromkeys(names):
        file = name.removeprefix("boss-") if name.startswith("boss-") and not (draft or out) else name
        try:
            PICTURES[name]("draft" if draft else "final", os.path.join(folder(name, draft, out), file + ".webp"))
        except Exception:
            traceback.print_exc()
            failed.append(name)
    if failed:
        sys.exit(f"Failed: {' '.join(failed)}")


main(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
