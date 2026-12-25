"""Measures the finished trailer sound and draws it, for people and machines that cannot listen to it."""

from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.signal import butter, sosfiltfilt

from trailer_master import OUT_RATE, integrated, loudness_over_time, true_peak
from trailer_plan import Plan

BANDS = {'sub <60': (20, 60), 'bass 60-150': (60, 150), 'low mid 150-500': (150, 500), 'mid 0.5-2k': (500, 2000),
         'presence 2-5k': (2000, 5000), 'treble 5-16k': (5000, 16_000)}
COLOURS = np.array([[0, 0, 8], [40, 10, 80], [130, 25, 110], [220, 60, 70], [250, 150, 30], [252, 250, 160]], float)


def level(x: np.ndarray) -> float:
    return float(10 * np.log10((x**2).mean() + 1e-12))


def part(plan: Plan, x: np.ndarray, start: float, end: float) -> np.ndarray:
    return x[round(start * plan.beat * OUT_RATE) : round(end * plan.beat * OUT_RATE)]


def attack(x: np.ndarray, at: float, reach: float = 0.06) -> tuple[float, float]:
    """Milliseconds between a moment and the strongest rise near it, and how large the rise is in dB."""
    n = OUT_RATE // 1000
    middle, side = round(at * OUT_RATE), round((reach + 0.03) * OUT_RATE)
    y = x[max(0, middle - side) : middle + side].mean(axis=1)
    y = np.concatenate([np.zeros(side * 2 - len(y)), y])
    power = np.cumsum(np.concatenate([[0], y**2]))
    best = (0.0, -99.0)
    for i in range(30 * n, len(y) - 30 * n, n // 2):
        after, before = power[i + 10 * n] - power[i], (power[i] - power[i - 30 * n]) / 3
        rise = 10 * np.log10((after + 1e-7) / (before + 1e-7))
        if rise > best[1]:
            best = ((i - side) / n, rise)
    return best


def off_grid(plan: Plan, x: np.ndarray, start: float, end: float) -> tuple[float, float]:
    """Milliseconds by which the drums of a section are late, and how clearly they rise (dB).

    Averages the loudness around every second beat, so that only what repeats with the beat is left.
    """
    best = (0.0, 0.0)
    for low, high in ((40, 120), (3000, 14_000)):
        y = sosfiltfilt(butter(2, (low, high), 'band', fs=OUT_RATE, output='sos'), x.mean(axis=1)) ** 2
        total = np.cumsum(np.concatenate([[0], y]))
        around = np.zeros(101)
        beats = np.arange(start + 2, end - 0.5, 2)
        for beat in beats:
            at = round(beat * plan.beat * OUT_RATE) + np.arange(-50, 51) * OUT_RATE // 1000
            around += 10 * np.log10((total[at + 144] - total[at]) / 144 + 1e-9) / len(beats)
        for i in range(20, 85):
            rise = around[i : i + 12].mean() - around[i - 20 : i].mean()
            if rise > best[1]:
                best = (float(i - 50), float(rise))
    return best


def report(plan: Plan, stems: dict[str, np.ndarray], limit: np.ndarray, folder: Path) -> None:
    mix = stems['mix']
    middle, sides = mix.mean(axis=1), (mix[:, 0] - mix[:, 1]) / 2
    print(f'integrated {integrated(mix):.2f} LUFS, true peak {true_peak(mix):.2f} dBTP, '
          f'mono sum {integrated(np.stack([middle, middle], axis=1)) - integrated(mix):+.2f} LU, '
          f'side to middle {level(sides) - level(middle):.1f} dB')
    print('left to right in dB: ' + ', '.join(
        f'{name} {level(x[:, 0]) - level(x[:, 1]):+.1f}' for name, x in stems.items()))
    _sections(plan, stems, limit, middle)
    _hits(plan, stems)
    _halts(plan, mix)
    _growth(plan, mix)
    _decay(plan, mix)
    steps = np.abs(np.diff(mix, axis=0)).max(axis=1)
    print(f'largest step between two samples {steps.max():.3f} at beat {steps.argmax() / OUT_RATE / plan.beat:.2f}')
    draw(plan, stems, folder / 'check.png')
    last = len(mix) / OUT_RATE / plan.beat
    for number, (start, end) in enumerate(((0, plan.damage), (plan.damage, plan.storm), (plan.hush, plan.embers),
                                           (plan.hollow - 1, last)), 1):
        draw(plan, stems, folder / f'check_{number}.png', start, end)


def _spans(plan: Plan) -> dict[str, tuple[float, float]]:
    return {
        'awe': (0, plan.black), 'drop 1': (plan.drop, plan.boss), 'bosses': (plan.boss, plan.wound),
        'wound': (plan.wound + 0.5, plan.damage), 'damage': (plan.damage, plan.drift), 'drift': (plan.drift, plan.dark),
        'relight': (plan.relight, plan.approach), 'approach': (plan.approach, plan.eye), 'eye': (plan.eye, plan.charge),
        'charge': (plan.charge, plan.race), 'race': (plan.race, plan.hush), 'drop 2': (plan.storm, plan.duel),
        'duel': (plan.duel, plan.collapse), 'collapse': (plan.collapse, plan.hollow), 'blast': (plan.blast, plan.embers),
        'embers': (plan.embers, plan.ash), 'words': (plan.words, plan.logo - 1), 'logo': (plan.logo, plan.beats),
    }


def _sections(plan: Plan, stems: dict[str, np.ndarray], limit: np.ndarray, middle: np.ndarray) -> None:
    mix = stems['mix']
    print('section, LUFS, loudest 0.4 s, deepest limiting | dB rms of ' + ', '.join(stems) + ' | bands: ' + ', '.join(BANDS))
    bands = [sosfiltfilt(butter(3, edge, 'band', fs=OUT_RATE, output='sos'), middle) for edge in BANDS.values()]
    seconds, now = loudness_over_time(mix, 0.4, 0.05)
    for name, (start, end) in _spans(plan).items():
        inside = (seconds > start * plan.beat + 0.1) & (seconds < end * plan.beat)
        volume = 20 * np.log10(part(plan, limit, start, end).min())
        print(f'  {name:9s}{integrated(part(plan, mix, start, end)):7.1f}{now[inside].max():7.1f}{volume:6.1f} |'
              + ''.join(f'{level(part(plan, x, start, end)):7.1f}' for x in stems.values()) + ' |'
              + ''.join(f'{level(part(plan, y, start, end)):7.1f}' for y in bands))


def _hits(plan: Plan, stems: dict[str, np.ndarray]) -> None:
    mix = stems['mix']
    print('cuts: beat, ms off the grid in the mix (rise in dB), rms of the first 0.4 beat')
    marks = sorted({plan.drop, plan.wound, plan.storm, plan.collapse, plan.blast, plan.logo,
                    *plan.cuts(plan.drop, plan.wound), *plan.cuts(plan.race - 1, plan.hush), *plan.cuts(plan.storm, plan.collapse)})
    line = []
    for beat in marks:
        off, rise = attack(mix, beat * plan.beat)
        line.append(f'{beat:g}: {off:+.0f} ({rise:.0f}) {level(part(plan, mix, beat, beat + 0.4)):.1f}')
    print('  ' + ' | '.join(line))
    spans = _spans(plan)
    drums = {name: off_grid(plan, stems['music'], *spans[name]) for name in ('drop 1', 'bosses', 'drop 2', 'duel')}
    print('drums of the music off the grid: '
          + ', '.join(f'{name} {ms:+.0f} ms ({db:.0f} dB)' for name, (ms, db) in drums.items()))


def _halts(plan: Plan, mix: np.ndarray) -> None:
    """How long it is really still: from the moment at which 50 ms are softer than -60 dB."""
    n = OUT_RATE // 100
    power = np.add.reduceat((mix**2).mean(axis=1), np.arange(0, len(mix), n)) / n
    soft = 10 * np.log10(power + 1e-15)
    line = []
    for start, end in [*plan.silences, (plan.ash, plan.words)]:
        first, last = round(start * plan.beat * 100), round(end * plan.beat * 100)
        inside = soft[first:last]
        still = (inside < -60).sum() / 100
        line.append(f'{start:g}-{end:g}: {still:.2f} s of {(last - first) / 100:.2f} s below -60 dB, median {np.median(inside):.0f} dB')
    print('silences: ' + ' | '.join(line))


def _growth(plan: Plan, mix: np.ndarray) -> None:
    beats = np.arange(plan.relight, plan.hush, 2)
    print(f'climb, LUFS of every two beats from {plan.relight:g}: '
          + ' '.join(f'{_short(plan, mix, beat, beat + 2):.1f}' for beat in beats))


def _decay(plan: Plan, mix: np.ndarray) -> None:
    beats = np.arange(plan.blast, plan.words + 1)
    values = [_short(plan, mix, beat, beat + 1) for beat in beats]
    print(f'explosion, LUFS of every beat from {plan.blast:g}: ' + ' '.join(f'{value:.1f}' for value in values)
          + f' (largest step down {max(a - b for a, b in zip(values, values[1:])):.1f} dB)')
    beats = np.arange(plan.logo, plan.beats + plan.tail / plan.beat - 0.9)
    print(f'logo, LUFS of every beat from {plan.logo:g}: '
          + ' '.join(f'{_short(plan, mix, beat, beat + 1):.1f}' for beat in beats))


def _short(plan: Plan, x: np.ndarray, start: float, end: float) -> float:
    piece = part(plan, x, start, end)
    pad = np.zeros((OUT_RATE // 10, 2))
    return float(loudness_over_time(np.concatenate([pad, piece, pad]), len(piece) / OUT_RATE, 0.1)[1].max())


def _spectrogram(x: np.ndarray, width: int, height: int) -> np.ndarray:
    middle = x.mean(axis=1)
    rows = np.geomspace(24, 18_000, height)[::-1]
    out = np.zeros((height, width))
    long, short = 8192, 1536
    padded = np.pad(middle, (long, long))
    for i, at in enumerate(np.linspace(0, len(middle) - 1, width).astype(int) + long):
        parts = []
        for n in (long, short):
            window = np.hanning(n)
            power = np.abs(np.fft.rfft(padded[at - n // 2 : at + n // 2] * window)) / window.sum() * 2
            parts.append(np.interp(rows, np.fft.rfftfreq(n, 1 / OUT_RATE), power))
        out[:, i] = 20 * np.log10(np.where(rows > 500, parts[1], parts[0]) + 1e-9) + 2 * np.log2(rows / 1000)
    value = np.clip((out + 85) / 70, 0, 1) * 5
    index = np.minimum(value.astype(int), 4)
    rest = (value - index)[..., None]
    return (COLOURS[index] * (1 - rest) + COLOURS[index + 1] * rest).astype(np.uint8)


def draw(plan: Plan, stems: dict[str, np.ndarray], path: Path, start: float = 0, end: float | None = None) -> None:
    """Spectrogram, waveforms of all stems and loudness between two beats, over the beats of the timeline."""
    end = end if end is not None else len(stems['mix']) / OUT_RATE / plan.beat
    stems = {name: part(plan, x, start, end) for name, x in stems.items()}
    width, tall, wave = 1900, 380, 92
    image = Image.new('RGB', (width, tall + wave * len(stems) + 190), (12, 12, 16))
    pen = ImageDraw.Draw(image)
    image.paste(Image.fromarray(_spectrogram(stems['mix'], width, tall)), (0, 0))
    tints = {'music': (90, 170, 230), 'design': (240, 150, 70), 'effects': (150, 220, 120), 'mix': (230, 230, 230)}
    edges = np.linspace(0, len(stems['mix']), width + 1).astype(int)
    for row, (name, x) in enumerate(stems.items()):
        zero = tall + wave * row + wave // 2
        for i in range(width):
            piece = x[edges[i] : edges[i + 1]]
            pen.line((i, zero - piece.max() * wave / 2, i, zero - piece.min() * wave / 2), fill=tints.get(name))
        pen.text((4, zero - wave // 2), name, fill=(255, 255, 255))
    base = tall + wave * len(stems)

    def column(beat: float) -> float:
        return (beat - start) / (end - start) * width

    for lufs in range(-50, 0, 10):
        pen.line((0, base - lufs * 3.4, width, base - lufs * 3.4), fill=(50, 50, 60))
        pen.text((4, base - lufs * 3.4), f'{lufs} LUFS', fill=(130, 130, 140))
    for window, tint in ((0.4, (240, 200, 90)), (3, (90, 220, 200))):
        seconds, lufs = loudness_over_time(stems['mix'], window, 0.05)
        points = [(s / plan.beat / (end - start) * width, base + min(180, -v * 3.4)) for s, v in zip(seconds, lufs)]
        pen.line(points, fill=tint, width=2)
    for beat in range(int(np.ceil(start)), int(end) + 1):
        bar = beat % 4 == 0
        pen.line((column(beat), 0 if bar else tall - 10, column(beat), base + 190), fill=(110, 110, 125) if bar else (45, 45, 52))
        if bar:
            pen.text((column(beat) + 2, base + 176), str(beat), fill=(200, 200, 200))
    for name, at in plan.starts.items():
        if start <= at < end:
            pen.line((column(at), 0, column(at), base + 190), fill=(0, 255, 130), width=2)
            pen.text((column(at) + 4, 2 + 12 * (len(name) % 3)), name, fill=(0, 255, 130))
    image.save(path)
