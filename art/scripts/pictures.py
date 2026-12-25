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
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True

import bpy  # noqa: E402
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
    names = list(dict.fromkeys(names))
    if len(names) > 1:
        # Blender gives gigabytes of the GPU back only when it quits: one Blender for each picture.
        options = (["--draft"] if draft else []) + (["--out", out] if out else [])
        blender = [bpy.app.binary_path, "--background", "--factory-startup", "--python-exit-code", "1", "--python", __file__, "--"]
        failed = [name for name in names if subprocess.run([*blender, name, *options]).returncode]
        if failed:
            sys.exit(f"Failed: {' '.join(failed)}")
        return
    for name in names:
        is_boss = name.startswith("boss-")
        file = (name.removeprefix("boss-") if is_boss and not (draft or out) else name) + (".webp" if is_boss else ".avif")
        PICTURES[name]("draft" if draft else "final", os.path.join(folder(name, draft, out), file))


main(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
