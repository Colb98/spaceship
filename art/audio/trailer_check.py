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


def report(plan: Plan, stems: dict[str, np.ndarray], folder: Path) -> None:
    mix = stems['mix']
    print(f'integrated {integrated(mix):.2f} LUFS, true peak {true_peak(mix):.2f} dBTP')
    middle, sides = mix.mean(axis=1), (mix[:, 0] - mix[:, 1]) / 2
    print(f'mono sum {integrated(np.stack([middle, middle], axis=1)) - integrated(mix):+.2f} LU, '
          f'side to middle {level(sides) - level(middle):.1f} dB')
    sections = {
        'awe': (0, plan.blackout), 'black': (plan.blackout + 0.1, plan.drop - 0.1), 'drop': (plan.drop, plan.boss),
        'bosses': (plan.boss, plan.breakdown), 'breakdown': (plan.breakdown + 1, plan.climax - 0.25),
        'climax': (plan.climax, plan.blast), 'blast': (plan.blast, plan.blast + 0.75),
        'silence': (plan.blast + 1.3, plan.logo - 1), 'logo': (plan.logo, plan.beats),
    }
    print('left to right in dB: ' + ', '.join(f'{name} {level(x[:, 0]) - level(x[:, 1]):+.1f}' for name, x in stems.items()))
    print('dB rms by section'.ljust(20) + ''.join(name.rjust(9) for name in stems) + '   bands of the mix: ' + ', '.join(BANDS))
    bands = {name: sosfiltfilt(butter(3, edge, 'band', fs=OUT_RATE, output='sos'), middle) for name, edge in BANDS.items()}
    for name, (start, end) in sections.items():
        levels = ''.join(f'{level(part(plan, x, start, end)):9.1f}' for x in stems.values())
        print(f'{name:20s}{levels}   ' + ' '.join(f'{level(part(plan, y, start, end)):6.1f}' for y in bands.values()))
    print('hits: beat, ms off the grid in the mix (rise in dB), rms of the first 0.4 beat and step from the half beat before')
    marks = sorted({plan.drop, plan.boss, plan.breakdown, plan.climax, plan.blast, plan.logo, *plan.cuts(plan.drop, plan.logo)})
    line = []
    for beat in marks:
        off, rise = attack(mix, beat * plan.beat)
        after = level(part(plan, mix, beat, beat + 0.4))
        jump = after - level(part(plan, mix, max(0, beat - 0.5), beat - 0.02))
        line.append(f'{beat:g}: {off:+.0f} ms ({rise:.0f}) {after:.1f} dB {jump:+.1f}')
    print('  ' + ' | '.join(line))
    drums = {name: off_grid(plan, stems['music'], *sections[name]) for name in ('drop', 'bosses', 'climax')}
    print('drums of the music off the grid: ' + ', '.join(f'{name} {ms:+.0f} ms ({db:.0f} dB)' for name, (ms, db) in drums.items()))
    steps = np.abs(np.diff(mix, axis=0)).max(axis=1)
    print(f'largest step between two samples {steps.max():.3f} at {steps.argmax() / OUT_RATE:.3f} s')
    draw(plan, stems, folder / 'check.png')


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
    for name in ('blackout', 'drop', 'boss', 'breakdown', 'climax', 'blast', 'logo'):
        at = getattr(plan, name)
        if start <= at < end:
            pen.line((column(at), 0, column(at), base + 190), fill=(0, 255, 130), width=2)
            pen.text((column(at) + 4, 2), name, fill=(0, 255, 130))
    image.save(path)
