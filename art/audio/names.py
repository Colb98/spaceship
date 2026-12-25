"""Folders of `sources/` under short names, one for each pack or author. See CREDITS.md."""

from __future__ import annotations

from collections.abc import Callable

import numpy as np

Recipe = Callable[[int], np.ndarray]
# Name of a sound -> (loudness in dB, number of variations, recipe).
Effects = dict[str, tuple[float, int, Recipe]]

K = 'kenney-scifi/'
U = 'kenney-ui/'
S = 'rd-scifi50/'
Z = 'rd-scifi60/'
B = 'rd-break/'
M = 'rd-metal/'
X = 'rd-sfx100/'
X2 = 'rd-sfx100b/'
F = 'rd-bang/'
L = 'rd-loops/'
C = 'untamed150/'
A1 = 'rd-creature1/'
A2 = 'rd-creature2/'
W = 'rd-water/'
R = 'rd-rpg/'
TROLL = 'darsycho/'
RAIN = 'wuxia/'
SIREN = 'aquinn-siren/'
WIND = 'aquinn-wind/'
WHOOSH = 'sketchman/'
TREE = 'antum/'
ICE = 'ignas-ice/'
PORTA = 'ignas-portal/'
COLD = 'bart-ice/'
WINCH = 'bart-winch/'
STEAM = 'bart-steam/'
BOILER = 'bart-boiler/'
FREEZE = 'artisticdude/'
BREATH = 'qubodup-breath/'
SWOSH = 'qubodup-wind/'
HORN = 'stumpy/'
DEEP = 'gmason/'
RUMBLE = 'cinameng/'
PORTAL = 'ecrivain/'
GRAVITY = 'calderan/'
SPLAT = 'splat/'
VOLT = 'faxcorp/'
SPARK = 'macz/'
BELL = 'pwl/'
HORROR = 'techiew/'


def pick(v: int, *names: str) -> str:
    return names[v % len(names)]
