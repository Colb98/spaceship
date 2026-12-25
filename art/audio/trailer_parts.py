"""What both halves of the trailer's sound design share: names, voices, drum rolls."""

from __future__ import annotations

import numpy as np

import studio
import trailer_sounds as sounds
from studio import RATE
from trailer_music import FS
from trailer_plan import Canvas, Plan, unit

# A hit in the music's way: (beat, dB by which the music steps back, seconds until it is back).
Hits = list[tuple[float, float, float]]

EFFECTS = studio.SOURCES.parents[2] / 'assets' / 'audio' / 'effects'
# The voice that each boss has in the game, under its name in the roll.
VOICES = {
    'BROODMOTHER': 'broodVoice_1', 'LEVIATHAN': 'leviathanVoice_1', 'FORGE TITAN': 'titanVoice_1',
    'MYCELION': 'mycelionVoice_1', 'PRISM WARDEN': 'wardenVoice_1', 'REVENANT': 'revenantVoice_1',
    'TEMPEST TWINS': 'twinsVoice_1', 'RIFTWEAVER': 'weaverVoice_1', 'BASTION': 'bastionVoice_1', 'ECLIPSE': 'eclipseVoice_1',
}


def voice(name: str, seconds: float) -> np.ndarray:
    x = studio.stereo(str(EFFECTS / f'{VOICES[name]}.mp3'))[: int((seconds + 0.5) * RATE)]
    return sounds.fade(unit(x), (0, 0), (0.04, 1), (seconds * 0.8, 0.8), (seconds + 0.5, 0))


def boss(plan: Plan, out: Canvas, at: float, name: str, note: float, seconds: float, level: float) -> None:
    """One name: a braam in its own colour and the voice that it has in the game."""
    colours = list(sounds.COLOURS.values())
    colour = sounds.COLOURS.get(name, colours[round(at) % len(colours)])
    out.add(at, colour(note, max(0.7, seconds * 1.05)), level)
    if name in VOICES:
        out.add(at + 0.12, voice(name, seconds), level - 8)


def roll(out: Canvas, start: float, end: float, soft: float, loud: float, strokes: int = 4) -> None:
    """Drum roll with `strokes` for each beat that grows from `soft` to `loud`."""
    steps = round((end - start) * strokes)
    for step in range(steps):
        level = soft + (loud - soft) * (step / max(1, steps - 1)) ** 1.3 - (0 if step % strokes == 0 else 2)
        out.add(start + step / strokes, sounds.taiko(step, FS), level, pan=0.5 * np.sin(step * 1.7))
