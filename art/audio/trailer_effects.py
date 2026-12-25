"""The third stem: what happens in the picture, told with the finished sounds of the game.

The camera script writes `.trailer/events.json`, a list of `{"t": seconds, "kind": name, "gain": 0..1, "pan": -1..1}`.
"""

from __future__ import annotations

import json
from collections import defaultdict
from functools import lru_cache, partial
from pathlib import Path
from typing import Any, Callable, Union

import numpy as np

import studio
import trailer_recipes as recipes
from studio import RATE
from trailer_parts import EFFECTS
from trailer_plan import TIMELINE, Canvas, Plan, hall, unit

# One layer: (effect of the game, dB, seconds of delay, speed).
Layer = tuple[str, float, float, float]
# Either layers of the game's sounds or a recipe of its own.
Variants = tuple[Union[tuple[Layer, ...], Callable[[], np.ndarray]], ...]

# Kind -> (dB, seconds it may last, seconds in which it is not repeated, variants).
KINDS: dict[str, tuple[float, float, float, Variants]] = {
    'explosionSmall': (-15, 1.6, 0.07, (
        (('explosionSmall_1', 0, 0, 1), ('hitMetal_1', -9, 0, 0.8)),
        (('explosionSmall_2', 0, 0, 1), ('crash_2', -10, 0.03, 1.1)),
        (('explosionSmall_3', 0, 0, 0.94), ('blastPlasma_1', -9, 0, 1.2)),
        (('explosionMedium_3', -1, 0, 1.25), ('hitMetal_3', -8, 0, 0.9)),
    )),
    'explosionBig': (-11, 3, 0.1, (
        (('explosionLarge_1', 0, 0, 1), ('crash_1', -8, 0.05, 0.8), ('blastPlasma_2', -7, 0, 0.8)),
        (('explosionLarge_2', 0, 0, 1), ('blastImpact_1', -6, 0, 1), ('crash_3', -9, 0.08, 0.75)),
        (('explosionMedium_1', 0, 0, 0.8), ('blastImpact_2', -4, 0, 0.9), ('splinters_1', -12, 0.1, 0.8)),
        (('explosionMedium_2', 0, 0, 0.78), ('explosionLarge_1', -4, 0.03, 1.15), ('crash_2', -9, 0.1, 0.7)),
    )),
    'explosionHuge': (-8, 5, 0.3, (
        (('explosionBoss_1', 0, 0, 1), ('explosionLarge_2', -4, 0, 0.7), ('blastImpact_1', -5, 0.02, 0.7)),
        (('explosionLarge_1', 0, 0, 0.62), ('explosionBoss_1', -2, 0.03, 1.15), ('thunderNear_1', -8, 0.05, 0.8)),
    )),
    'gunBurst': (-19, 0.9, 0.1, tuple(
        tuple((f'{gun}_{(i + v) % 3 + 1}', -1.2 * (i % 3), i * gap, 1 + 0.03 * ((i * 7 + v) % 3 - 1)) for i in range(n))
        for v, (gun, n, gap) in enumerate((('pulseCannon', 5, 0.082), ('gatlingRail', 8, 0.055), ('pulseCannon', 4, 0.1),
                                           ('gatlingRail', 7, 0.062)))
    )),
    'missileLaunch': (-14, 1.8, 0.06, (
        (('missileLaunch_1', 0, 0, 1),), (('missileLaunch_2', 0, 0, 1.05),), (('missileLaunch_3', 0, 0, 0.95),),
        (('missileLaunch_1', 0, 0, 1.1), ('torpedoLaunch_1', -8, 0, 1.2)),
    )),
    'beam': (-12, 2.4, 0.3, (
        (('beamHeavy_1', 0, 0, 1), ('beam_1', -6, 0, 0.9)),
        (('beam_1', 0, 0, 0.85), ('riftLance_1', -3, 0, 0.8)),
        (('threadBeam_1', 0, 0, 0.9), ('beamHeavy_1', -4, 0, 1.12)),
    )),
    'lightning': (-11, 2.6, 0.12, (
        (('thunderNear_1', 0, 0, 1), ('stormBolt_1', -3, 0, 0.8), ('arc_1', -8, 0.05, 1)),
        (('thunderNear_2', 0, 0, 1.05), ('stormBolt_2', -3, 0, 0.85), ('blastElectric_1', -6, 0, 1)),
        (('blastElectric_2', 0, 0, 0.9), ('stormBolt_3', -2, 0, 0.7), ('thunderNear_1', -5, 0.03, 1.2)),
    )),
    'engineIgnite': (-13, 3, 0.5, (
        (('turbineKick_1', 0, 0, 0.9), ('boost_1', -4, 0.12, 0.8), ('blastPlasma_1', -9, 0.1, 0.6)),
    )),
    'boostPass': (-12, 2.4, 0.3, (
        (('boost_1', 0, 0, 1), ('slash_1', -8, 0, 0.6), ('gust_1', -9, 0, 1.3)),
        (('boost_1', 0, 0, 0.88), ('leviathanRush_1', -7, 0, 1.3)),
    )),
    'flyBy': (-15, 1.6, 0.15, (
        (('dodge_1', 0, 0, 0.7), ('slash_1', -5, 0.05, 0.7)),
        (('dodge_2', 0, 0, 0.75), ('gatePass_1', -5, 0, 0.8)),
        (('slash_2', 0, 0, 0.72), ('dodge_3', -3, 0.04, 0.6)),
    )),
    'wingTear': (-10, 2.6, 0.3, (
        (('partBroken_1', 0, 0, 0.92), ('scrape_1', -5, 0.05, 0.6), ('cableLoose_1', -8, 0.25, 0.7)),
        (('partBroken_1', 0, 0, 1.06), ('scrape_3', -5, 0.03, 0.55), ('crash_1', -5, 0.1, 0.7)),
    )),
    'portal': (-12, 3, 0.4, (
        (('portalPass_1', 0, 0, 0.9), ('warp_1', -6, 0, 1.2), ('blastRift_1', -8, 0, 1)),
        (('portalPass_2', 0, 0, 0.85), ('portalOpen_1', -5, 0, 1.1)),
    )),
    'impactMetal': (-14, 1.6, 0.07, (
        (('crash_1', 0, 0, 0.85), ('hitMetal_1', -4, 0, 0.7)), (('crash_2', 0, 0, 0.8), ('scrape_2', -8, 0.03, 0.8)),
        (('crash_3', 0, 0, 0.82), ('hitMetal_2', -4, 0, 0.65)), (('tentacleHit_1', -2, 0, 1), ('hitMetal_3', 0, 0, 0.6)),
    )),
    'shieldBreak': (-13, 1.8, 0.25, (
        (('shieldDown_1', 0, 0, 0.9), ('crystalBurst_1', -6, 0.02, 1.2), ('arc_2', -9, 0.1, 1)),
        (('shieldBurst_1', 0, 0, 1.05), ('crystalBurst_2', -6, 0.15, 1.2)),
    )),
    'roar': (-11, 3.4, 0.6, (
        (('leviathanBreath_1', 0, 0, 0.85), ('mawOpen_1', -4, 0, 0.9)),
        (('titanVoice_1', 0, 0, 1.1), ('mawOpen_1', -5, 0.1, 0.8)),
        (('broodVoice_1', 0, 0, 0.85), ('leviathanVoice_1', -5, 0, 1.1)),
    )),
    'fireWall': (-11, 3, 0.5, (
        (('explosionLarge_2', 0, 0, 0.55), ('gust_1', -3, 0, 0.6), ('blastPlasma_2', -7, 0.1, 0.5)),
    )),
    'crystalBreak': (-14, 2.2, 0.1, (
        (('crystalBurst_1', 0, 0, 0.9), ('crystalShard_1', -5, 0.12, 1), ('iceBreak_1', -7, 0, 1)),
        (('crystalBurst_2', 0, 0, 0.95), ('crystalShard_3', -4, 0.16, 0.9)),
        (('iceBreak_2', 0, 0, 1.05), ('crystalBurst_1', -4, 0.02, 1.15), ('crystalShard_2', -6, 0.2, 1.1)),
    )),
    'partBreak': (-9.5, 3, 0.12, tuple(partial(recipes.part_break, v) for v in range(6))),
    'shieldDown': (-13, 2, 0.25, (
        (('shieldDown_1', 0, 0, 0.8), ('emp_1', -6, 0, 0.9), ('crystalBurst_2', -8, 0.05, 1.1)),
        (('shieldDown_1', 0, 0, 0.9), ('blastElectric_1', -5, 0.02, 1.1)),
    )),
    'engineCough': (-17.5, 4, 1, (partial(recipes.engine_cough, 0),)),
    'gunCharge': (-7, 3, 1, (partial(recipes.gun_charge, 0), partial(recipes.gun_charge, 1))),
    'scan': (-25, 1, 0.3, tuple(partial(recipes.scan, v) for v in range(3))),
    'emberDrift': (-27, 4.2, 1, (partial(recipes.ember_drift, 0), partial(recipes.ember_drift, 1))),
    'alarm': (-20, 1.4, 0.4, (
        (('warning_1', 0, 0, 1), ('warning_1', -2, 0.45, 1)), (('alarm_1', 0, 0, 0.95), ('alarm_1', -2, 0.5, 0.95)),
    )),
}
# What the shots are planned to show, until the camera has written down what they really show:
# (shot, beats after its start, kind, gain, pan).
PLANNED: list[tuple[str, float, str, float, float]] = [
    ('ignite', 2, 'engineIgnite', 1, 0), ('boost', 0.25, 'explosionHuge', 1, 0), ('boost', 1.5, 'fireWall', 0.8, 0),
    ('boost', 2.2, 'boostPass', 1, -0.9), ('dogfight', 0.2, 'gunBurst', 0.5, -0.5), ('dogfight', 0.9, 'gunBurst', 0.5, 0.4),
    ('dogfight', 1.4, 'explosionSmall', 1, 0.3), ('dogfight', 1.0, 'flyBy', 0.7, 0.8),
    *(('missiles', 0.1 + 0.14 * i, 'missileLaunch', 0.8, 0.7 * (-1) ** i) for i in range(5)),
    ('missiles', 1.2, 'explosionSmall', 0.9, 0.5), ('missiles', 1.5, 'explosionBig', 0.8, -0.3),
    ('crystals', 0.4, 'crystalBreak', 1, -0.3), ('crystals', 1.1, 'crystalBreak', 0.8, 0.5), ('portal', 0.7, 'portal', 1, 0),
    ('firestorm', 0.2, 'gunBurst', 0.5, 0), ('firestorm', 0.6, 'explosionBig', 0.9, 0.5),
    ('firestorm', 1.3, 'explosionBig', 0.9, -0.5), ('lightning', 0.4, 'lightning', 1, 0),
    *(('lightning', 0.8 + 0.2 * i, 'explosionSmall', 0.9, 0.6 * np.sin(i * 2.4)) for i in range(6)),
    ('torn', 0, 'wingTear', 1, -0.3), *(('damage', 1 + 2 * i, 'scan', 1, 0) for i in range(3)),
    ('relight', 0, 'engineCough', 1, 0), ('approach', 0.5, 'flyBy', 0.35, -0.6), ('charge', 0.2, 'gunCharge', 0.8, 0),
    ('trench', 0.2, 'explosionBig', 1, -0.4), ('trench', 1.0, 'boostPass', 0.9, -0.8),
    # The cuts of the second drop: what is torn off, what blows up, what passes.
    *((shot, 0.06, 'partBreak', 1, 0.35 * (-1) ** i) for i, shot in enumerate(
        ('cannon', 'hammer', 'leg', 'joint', 'claw', 'battery', 'dome', 'coil', 'lancer', 'sac', 'heart'))),
    *((shot, 0.06, 'explosionBig', 1, 0.45 * (-1) ** i) for i, shot in enumerate(
        ('ram', 'bomber', 'broadside', 'bay', 'reactor', 'escort', 'generatorA', 'generatorB', 'generatorC', 'generatorD'))),
    ('shatter', 0.05, 'crystalBreak', 1, 0), ('mirror', 0.05, 'crystalBreak', 1, 0.3), ('swarm', 0.1, 'gunBurst', 0.6, -0.3),
    ('swarm', 0.4, 'explosionSmall', 1, 0.4), ('dodge', 0.2, 'flyBy', 1, -0.8), ('cruiser', 0.1, 'explosionHuge', 1, 0),
    ('crown', 0.5, 'beam', 1, 0), ('lastrun', 0.2, 'missileLaunch', 1, -0.5), ('lastrun', 0.7, 'missileLaunch', 1, 0.5),
    ('lastrun', 1.0, 'boostPass', 0.8, 0), ('blast', 0, 'explosionHuge', 1, 0), ('aftermath', 1, 'emberDrift', 1, -0.3),
]
# Kinds that cross the picture: how far they travel to the other side.
PASSING = {'flyBy': 1.7, 'boostPass': 1.8, 'missileLaunch': 0.7, 'portal': 0.4}
# Kinds that come closest at their time: heard this many seconds before it, higher coming than going.
NEARS = {'flyBy': 0.4, 'boostPass': 0.55}
# Kinds whose bass may stay. The others leave it to the music and the drums.
HEAVY = {'partBreak': 55, 'engineCough': 45, 'fireWall': 45, 'explosionHuge': 32, 'explosionBig': 48, 'lightning': 60, 'engineIgnite': 50}


@lru_cache(maxsize=None)
def _sound(name: str) -> np.ndarray:
    x = studio.stereo(str(EFFECTS / f'{name}.mp3')).mean(axis=1)
    start = np.nonzero(np.abs(x) > np.abs(x).max() * 0.03)[0][0]
    return unit(x[max(0, start - 60) :])


@lru_cache(maxsize=None)
def _variant(kind: str, v: int) -> np.ndarray:
    _, seconds, _, variants = KINDS[kind]
    recipe = variants[v]
    x = recipe() if callable(recipe) else studio.mix(
        *((at, studio.speed(_sound(name), rate) * 10 ** (level / 20)) for name, level, at, rate in recipe))
    x = studio.filtered(x[: int(seconds * RATE)], 13_000, HEAVY.get(kind, 110))
    if kind in NEARS:
        x = _passing(x, NEARS[kind])
    return studio.edges(unit(x), 0.0008, seconds * 0.25)


def _passing(x: np.ndarray, near: float) -> np.ndarray:
    """Turns a sound into something that rushes past, closest after `near` seconds."""
    n = int(0.05 * RATE)
    peak = int(np.argmax(np.convolve(x**2, np.ones(n) / n, 'same')))
    before = np.resize(x[peak : peak + int(near * RATE)][::-1], int(near * RATE)) * np.linspace(0, 1, int(near * RATE)) ** 2.2
    after = studio.bend(x[peak:], 1.1, 0.72)
    return np.concatenate([before, after])


def planned(plan: Plan) -> list[dict[str, Any]]:
    starts = {clip['shot']: clip['at'] for clip in plan.clips}
    return [{'t': (starts[shot] + beats) * plan.beat, 'kind': kind, 'gain': gain, 'pan': pan}
            for shot, beats, kind, gain, pan in PLANNED if shot in starts]


def make(plan: Plan, path: Path) -> tuple[np.ndarray, int]:
    """Returns the stem and the number of sounds in it. Without a list of events it follows the plan."""
    if path.exists() and path.stat().st_mtime < TIMELINE.stat().st_mtime:
        print(f'{path.name} is older than the timeline: run scripts/trailer/events.mjs, or its sounds may be misplaced')
    out = Canvas(plan)
    # The explosion of the last boss is one long piece of `trailer_tones`: nothing else may blow up in it.
    own = (plan.blast - 0.5) * plan.beat, plan.words * plan.beat
    events = sorted(json.loads(path.read_text()) if path.exists() else planned(plan), key=lambda event: event['t'])
    unknown = {event['kind'] for event in events} - KINDS.keys()
    if unknown:
        print(f'left out, unknown kinds of events: {sorted(unknown)}. Known: {sorted(KINDS)}')
        events = [event for event in events if event['kind'] in KINDS]
    events = [event for event in events
              if not (own[0] < event['t'] < own[1] and event['kind'].startswith(('explosion', 'partBreak', 'fireWall')))]
    random = np.random.default_rng(5)
    count: dict[str, int] = defaultdict(int)
    last: dict[str, float] = {}
    times = np.array([event['t'] for event in events])
    placed = 0
    for event in events:
        kind, t = event['kind'], float(event['t'])
        level, _, pause, variants = KINDS[kind]
        if t - last.get(kind, -9) < pause:
            continue
        last[kind] = t
        x = _variant(kind, count[kind] % len(variants))
        count[kind] += 1
        # Never twice the same: a little higher or lower each time.
        x = studio.speed(x, random.uniform(0.95, 1.05))
        # In a crowd each voice is softer.
        crowd = int((np.abs(times - t) < 0.12).sum())
        volume = float(np.clip(event.get('gain', 1), 0, 1))
        if volume <= 0:
            continue
        level += 20 * np.log10(volume) - 2.2 * np.log2(max(1, crowd))
        out.add(t / plan.beat, _panned(x, float(event.get('pan', 0)), PASSING.get(kind, 0)), level, lead=NEARS.get(kind, 0))
        placed += 1
    return hall(out.x, 1.6, 0.16, 2600, 'effects')[: plan.samples] if placed else out.x, placed


def _panned(x: np.ndarray, pan: float, travel: float) -> np.ndarray:
    """Stereo sound that starts at `pan` and moves towards the other side."""
    way = -np.sign(pan) if pan else 1
    path = np.clip(pan + way * travel * np.linspace(0, 1, len(x)), -1, 1) * 0.85
    angle = (path + 1) * np.pi / 4
    return np.stack([x * np.cos(angle), x * np.sin(angle)], axis=1) * np.sqrt(2)


def following(x: np.ndarray, depth: float) -> np.ndarray:
    """dB by which the music steps back while effects are loud, at most `depth`."""
    n = int(0.01 * RATE)
    power = np.add.reduceat((x**2).mean(axis=1), np.arange(0, len(x), n)) / n
    level = 10 * np.log10(power + 1e-12)
    dip = np.clip((level + 30) / 14, 0, 1) * depth
    # Quickly down, slowly up.
    for i in range(1, len(dip)):
        dip[i] = max(dip[i], dip[i - 1] - depth * 0.01 / 0.3)
    return -np.interp(np.arange(len(x)), np.arange(len(dip)) * n, dip)
