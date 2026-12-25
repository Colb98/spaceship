"""The trailer's sound design: every hit, riser and whoosh belongs to a cut or a title of the timeline."""

from __future__ import annotations

import numpy as np

import trailer_finale as finale
import trailer_opening as opening
from studio import RATE
from trailer_parts import Hits
from trailer_plan import Canvas, Plan, curve, decibels

# Beats after the explosion at which its front passes the camera.
SHOCK = 3.5


def make(plan: Plan) -> tuple[np.ndarray, Hits]:
    out, hits = Canvas(plan), Hits()
    opening.awe(plan, out)
    opening.action(plan, out, hits)
    opening.bosses(plan, out, hits)
    opening.wound(plan, out, hits)
    opening.drift(plan, out)
    finale.climb(plan, out, hits)
    finale.storm(plan, out, hits)
    finale.collapse(plan, out, hits)
    finale.blast(plan, out, plan.blast + SHOCK)
    finale.words(plan, out, hits)
    return out.x, hits


def gasp(plan: Plan, hits: Hits) -> np.ndarray:
    """Volume of everything: for a moment before each hit all else holds its breath, and the hit stands alone."""
    seconds = np.arange(plan.samples) / RATE
    level = np.zeros(plan.samples)
    for beat, depth, _ in hits:
        t = beat * plan.beat - seconds
        # A quick run of hits has no time for a deep breath.
        level = np.minimum(level, -1.6 * depth * np.interp(t, [0.0015, 0.004, 0.05, 0.085], [0, 1, 1, 0], left=0, right=0))
    return decibels(level)


def quiet(plan: Plan) -> np.ndarray:
    """Volume of all stems in the silences: true silence, so that what stops is felt to stop.

    The first two may breathe out, the last two are cut with a knife. Nothing else is ever closed: above all the
    explosion and the logo ring until they are over.
    """
    second = 1 / plan.beat
    edge = 0.004 * second
    points: list[tuple[float, float]] = [(0, 0)]
    for (start, end), out in zip(plan.silences, (0.42, 0.42, 0.03, 0.05)):
        gone = start + out * second
        half = (start + gone) / 2
        points += [(start - 0.002, 0), (half, -14 if out > 0.1 else -30), (gone, -70), (gone + edge, -150)]
        # The breath before the second drop is all that may be heard.
        wake = end - 0.5 if start == plan.hush else end - 2 * edge
        points += [(wake - edge, -150), (wake, 0)]
    points.append((plan.beats + 99, 0))
    return decibels(curve(plan, *points))
